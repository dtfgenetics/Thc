import fs from 'node:fs'
import path from 'node:path'
import { runCommand } from './run-orchestrator-codex.mjs'

const marker = /<!-- worker-orchestrator:(\{.*?\}) -->/s
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export function assertPublicationOwner(job, packet, options, now = Date.now()) {
  if (!['RUNNING', 'REPAIRING', 'VERIFYING'].includes(job.state)) throw new Error(`Cannot publish job in ${job.state}`)
  if (job.executor?.executorId !== options.executorId || job.lease?.leaseId !== options.leaseId || job.lease?.workerId !== options.executorId) throw new Error('Publication lease ownership changed; reconcile before resuming')
  if (!Number.isFinite(Date.parse(job.lease.expiresAt)) || Date.parse(job.lease.expiresAt) <= now) throw new Error('Publication lease expired')
  const actual = [job.jobId, job.repository, job.branch, job.baseBranch, job.baseSha, job.allowedPaths, job.verificationProfile, Boolean(job.productionImpact), job.project || null, job.resourceSet || [], job.acceptanceCriteria || [], job.productionTargets || [], job.canonicalDomain || null, job.dispatchMode || 'local', job.workerKind || null, job.agentContract || null]
  const expected = [packet.jobId, packet.repository, packet.branch.name, packet.branch.base, packet.branch.baseSha, packet.scope.allowedPaths, packet.verification.profile, Boolean(packet.production.impact), packet.project || null, packet.scope.resources || [], packet.scope.acceptanceCriteria || [], packet.production.targets || [], packet.canonicalDomain || null, packet.dispatchMode || 'local', packet.worker?.kind || null, packet.agentContract || null]
  if (!same(actual, expected)) throw new Error('Publication assignment changed; candidate preserved for reconciliation')
  if (packet.worker?.productionAccess) throw new Error('Implementation publication cannot run a production worker')
}

export function assertPublicationScope(files, rules) {
  if (!Array.isArray(rules) || !rules.length) throw new Error('Explicit allowed paths are required for automatic publication')
  const matches = (file, rule) => {
    if (typeof rule !== 'string' || rule.startsWith('/') || rule.includes('\\') || rule.split('/').includes('..')) return false
    if (rule.endsWith('/')) rule += '**'
    const pattern = rule.split('**').map(part => part.split('*').map(piece => piece.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*')
    return new RegExp(`^${pattern}$`).test(file)
  }
  for (const file of files) {
    if (!file || file.startsWith('/') || file.includes('\\') || file.includes('\0') || file.split('/').includes('..') || file.split('/').includes('.git') || !rules.some(rule => matches(file, rule))) throw new Error(`Candidate path is outside the declared scope: ${file}`)
  }
}

// Publishes one assigned candidate. The existing job remains VERIFYING until independent gates pass.
export async function publishCandidate(options, {
  run = runCommand,
  read = file => fs.readFileSync(file, 'utf8'),
  write = (file, value) => fs.writeFileSync(file, value),
  mkdir = directory => fs.mkdirSync(directory, { recursive: true }),
  now = () => Date.now(),
  timers = { setInterval, clearInterval },
} = {}) {
  const { controlRoot, repository, issue, checkout, executorId, leaseId } = options
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !Number.isSafeInteger(issue) || issue < 1 || !checkout || !executorId || !leaseId) throw new Error('Publication requires the control issue, isolated checkout and executor lease identity')
  const minutes = options.timeoutMinutes ?? 45
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) throw new Error('Publication timeout must be between 1 and 180 minutes')
  const deadline = now() + minutes * 60000
  let evidenceDir = options.evidenceDir
  const receipt = { state: 'preflight', issue, repository, verified: false, pushed: false, prNumber: null, checks: [] }
  const save = () => write(path.join(evidenceDir, 'publication.json'), JSON.stringify(receipt, null, 2) + '\n')
  const env = { ...process.env, GITHUB_REPOSITORY: repository }
  const abort = new AbortController()
  let timer, heartbeatPending = Promise.resolve(), heartbeatBusy = false, heartbeatError = null
  async function checked(file, args, extra = {}) {
    const remaining = deadline - now()
    if (remaining <= 0) throw new Error('Publication time budget exhausted; candidate preserved')
    const result = await run(file, args, { cwd: controlRoot, env, timeoutMs: Math.min(60000, remaining), ...extra })
    if (result.code !== 0 || result.stopReason) throw new Error(`${path.basename(file)} failed (${result.code}): ${result.stderr || result.stopReason || 'inspect private evidence'}`)
    return result.stdout.trim()
  }
  const git = args => checked('git', args, { cwd: checkout })
  if (!evidenceDir) evidenceDir = path.resolve(checkout, await git(['rev-parse', '--git-path', 'orchestrator-publication']))
  mkdir(evidenceDir)
  const protocol = async (command, args = []) => JSON.parse(await checked(process.execPath, [path.join(controlRoot, 'scripts/orchestrator-executor.mjs'), command, `--issue=${issue}`, `--executor-id=${executorId}`, `--lease-id=${leaseId}`, ...args]))
  const loadJob = async () => {
    const value = JSON.parse(await checked('gh', ['api', `repos/${repository}/issues/${issue}`]))
    if (value.state !== 'open' || value.pull_request) throw new Error('The control issue is no longer open work')
    const found = String(value.body || '').match(marker)
    if (!found) throw new Error('Control issue has no durable job record')
    return JSON.parse(found[1])
  }
  let packet = options.packet
  const refreshOwner = async () => {
    await heartbeatPending
    if (heartbeatError) throw heartbeatError
    const job = await loadJob()
    assertPublicationOwner(job, packet, options, now())
    return job
  }
  const heartbeat = () => {
    if (heartbeatBusy || heartbeatError) return heartbeatPending
    heartbeatBusy = true
    heartbeatPending = protocol('heartbeat', ['--progress=verifying-and-publishing-candidate']).catch(error => { heartbeatError = error; abort.abort() }).finally(() => { heartbeatBusy = false })
    return heartbeatPending
  }
  const stopHeartbeat = async () => { if (timer) timers.clearInterval(timer); timer = null; await heartbeatPending }
  try {
    if (!packet) packet = (await protocol('packet')).packet
    const job = await refreshOwner()
    const branch = packet.branch.name
    if (!/^[\w][\w./-]+$/.test(branch) || branch.includes('..') || ['main', 'master', packet.branch.base].includes(branch)) throw new Error('Refusing an unsafe/default publication branch')
    if (await git(['branch', '--show-current']) !== branch) throw new Error('Checkout branch does not match the assigned job')
    const remote = await git(['remote', 'get-url', 'origin'])
    const expectedRemote = packet.repository.toLowerCase()
    const remoteMatch = remote.replace(/\.git\/?$/, '').replace(/\/$/, '').match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+)$/)
    if (remoteMatch?.[1]?.toLowerCase() !== expectedRemote) throw new Error('Checkout remote does not match the assigned repository')
    if (!/^[a-f\d]{40}$/i.test(packet.branch.baseSha || '')) throw new Error('An immutable base SHA is required for scope verification')
    const candidates = async () => [...new Set([
      ...(await git(['diff', '--no-renames', '--name-only', '-z', packet.branch.baseSha, '--'])).split('\0'),
      ...(await git(['diff', '--cached', '--no-renames', '--name-only', '-z', packet.branch.baseSha, '--'])).split('\0'),
      ...(await git(['ls-files', '--others', '--exclude-standard', '-z'])).split('\0'),
    ].filter(Boolean))]
    assertPublicationScope(await candidates(), packet.scope.allowedPaths)
    const headBefore = await git(['rev-parse', 'HEAD'])
    if (job.state === 'VERIFYING') {
      if (!job.prNumber || job.expectedHeadSha !== headBefore || await git(['status', '--porcelain'])) throw new Error('Previously published candidate changed; reconcile verification state')
      const pr = JSON.parse(await checked('gh', ['api', `repos/${packet.repository}/pulls/${job.prNumber}`]))
      if (pr.head?.sha !== headBefore || pr.base?.ref !== packet.branch.base || pr.head?.ref !== branch || pr.state !== 'open') throw new Error('Previously published PR does not match the candidate')
      return { state: 'already-verifying', head: headBefore, prNumber: pr.number, prUrl: pr.html_url, checks: job.executor.verificationEvidence || [] }
    }
    const config = job.dispatchMode === 'external-executor'
      ? job.agentContract?.verificationProfile
      : JSON.parse(read(path.join(controlRoot, 'configuration/orchestrator/verification-profiles.json'))).profiles?.[job.verificationProfile]
    if (!Array.isArray(config?.commands) || !config.commands.length || config.commands.some(command => typeof command !== 'string' || !command.trim())) throw new Error('The assigned verification profile has no executable commands')
    await heartbeat()
    if (heartbeatError) throw heartbeatError
    timer = timers.setInterval(heartbeat, 60000)
    const files = await candidates()
    if (!files.length) throw new Error('No candidate changes exist; do not manufacture a PR')
    if (await git(['status', '--porcelain'])) {
      await git(['add', '--', ...files])
      await refreshOwner()
      await git(['commit', '-m', `Implement orchestrator job #${issue}`])
    }
    const head = await git(['rev-parse', 'HEAD'])
    receipt.head = head
    receipt.state = 'verifying'
    save()
    for (let index = 0; index < config.commands.length; index++) {
      await refreshOwner()
      const command = config.commands[index]
      const shell = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : '/bin/sh'
      const args = process.platform === 'win32' ? ['/d', '/s', '/c', `"${command}"`] : ['-c', command]
      await checked(shell, args, { cwd: checkout, signal: abort.signal, windowsVerbatimArguments: process.platform === 'win32', timeoutMs: deadline - now(), stdoutPath: path.join(evidenceDir, `verification-${index}.stdout.log`), stderrPath: path.join(evidenceDir, `verification-${index}.stderr.log`) })
      if (await git(['rev-parse', 'HEAD']) !== head || await git(['status', '--porcelain'])) throw new Error('Verification changed the candidate head or working tree; preserve and review generated changes')
      receipt.checks.push({ command, head, status: 'pass' })
      save()
    }
    await refreshOwner()
    assertPublicationScope(await candidates(), packet.scope.allowedPaths)
    if (await git(['rev-parse', 'HEAD']) !== head || await git(['status', '--porcelain'])) throw new Error('Candidate changed after verification')
    await git(['push', 'origin', `HEAD:refs/heads/${branch}`])
    receipt.pushed = true
    save()
    const remoteHead = await checked('gh', ['api', `repos/${packet.repository}/git/ref/heads/${branch}`, '--jq', '.object.sha'])
    if (remoteHead !== head) throw new Error('Remote candidate head changed after push')
    const prs = JSON.parse(await checked('gh', ['pr', 'list', '--repo', packet.repository, '--head', branch, '--base', packet.branch.base, '--state', 'open', '--json', 'number,url,headRefOid']))
    if (prs.length > 1) throw new Error('Multiple active PRs exist for the job branch; reconcile them')
    let pr = prs[0]
    if (pr && pr.headRefOid !== head) throw new Error('Existing PR head does not match the tested candidate; refresh before resuming')
    if (!pr) {
      await refreshOwner()
      pr = JSON.parse(await checked('gh', ['api', '--method', 'POST', `repos/${packet.repository}/pulls`, '--input', '-'], { input: JSON.stringify({ head: branch, base: packet.branch.base, title: packet.title, body: `Implements the bounded job https://github.com/${repository}/issues/${issue}.\n\nVerification profile: ${packet.verification.profile}. Exact tested head: ${head}.\n\n${receipt.checks.map(check => `- Passed: ${check.command}`).join('\n')}\n\nIndependent review and CI remain required. No merge, deployment or live-production completion is claimed.` }) }))
      pr = { number: pr.number, url: pr.html_url }
    }
    receipt.prNumber = pr.number
    receipt.prUrl = pr.url
    receipt.verified = true
    save()
    await stopHeartbeat()
    await refreshOwner()
    const evidence = [`head:${head}`, `profile:${packet.verification.profile}`, ...receipt.checks.map((_, index) => `check:${index}:pass`)].join('|')
    await protocol('handoff', [`--head-sha=${head}`, '--completed=Candidate committed and required verification passed on the exact head|Assigned branch pushed and pull request published', '--remaining=Independent exact-head CI and semantic review|Integrate through the existing orchestrator after required gates pass', '--blockers='])
    await refreshOwner()
    await protocol('result', ['--outcome=ready-for-verification', `--head-sha=${head}`, `--pr=${pr.number}`, `--evidence=${evidence}`])
    receipt.state = 'ready-for-verification'
    save()
    return { ...receipt, prUrl: pr.url }
  } catch (error) {
    receipt.state = 'publication-incomplete'
    receipt.error = error.message
    save()
    await stopHeartbeat()
    if (!heartbeatError && packet) {
      try {
        const job = await refreshOwner()
        if (['RUNNING', 'REPAIRING'].includes(job.state)) await protocol('handoff', ['--remaining=Resume publication on the same assigned branch after reviewing the preserved candidate and verification evidence', '--blockers=Publication did not complete; inspect private publication.json and verification logs before resuming'])
      } catch { /* Never overwrite an expired/replaced owner while recording a failure. */ }
    }
    throw error
  } finally { await stopHeartbeat() }
}
