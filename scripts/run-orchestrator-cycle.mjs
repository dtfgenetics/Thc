#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { executeJob, repositoryFromRemote, runCommand, parseOptions } from './run-orchestrator-codex.mjs'
import { selectDispatchClaims } from './orchestrator/dispatch-selection.mjs'
import { assertSetupOnly, setupIssueDigest, setupAssignmentDigest, assertEmptySetupCheckout } from './orchestrator/setup-recovery.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MARKER = /<!-- worker-orchestrator:(\{.*?\}) -->/s
const PLAN = /<!-- worker-plan:(\{.*?\}) -->/s
const directoryIdentity = directory => process.platform === 'win32' ? path.resolve(directory).toLowerCase() : path.resolve(directory)

export function parseCycleOptions(argv) {
  const values = {}, flags = new Set(['execute', 'resume', 'help'])
  const names = new Set([...flags, 'issue', 'repo', 'work-root', 'timeout-minutes', 'setup-checkout', 'provider', 'model'])
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) throw new Error(`Unexpected argument: ${argv[i]}`)
    const [name, ...parts] = argv[i].slice(2).split('=')
    if (!names.has(name) || name in values) throw new Error(`Unknown or repeated option: --${name}`)
    values[name] = flags.has(name) ? (parts.length ? parts.join('=') === 'true' : true) : parts.length ? parts.join('=') : argv[++i]
    if (values[name] === undefined || String(values[name]).startsWith('--')) throw new Error(`Missing value for --${name}`)
  }
  if (values.help) return { help: true }
  const issue = Number(values.issue), repository = values.repo || 'dtfgenetics/Thc', timeoutMinutes = Number(values['timeout-minutes'] || 60)
  if (!Number.isSafeInteger(issue) || issue < 1) throw new Error('--issue must be a positive integer; automatic global dispatch is not supported')
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('--repo must be owner/name')
  if (!Number.isFinite(timeoutMinutes) || timeoutMinutes < 3 || timeoutMinutes > 180) throw new Error('--timeout-minutes must be between 3 and 180 so execution and publication both have a budget')
  if (values['setup-checkout'] && !values.resume) throw new Error('--setup-checkout requires explicit --resume and an inspected isolated checkout')
  const { provider, model } = parseOptions([`--issue=${issue}`, ...(values.provider ? [`--provider=${values.provider}`] : []), ...(values.model ? [`--model=${values.model}`] : [])])
  return { provider, model, issue, repository, timeoutMinutes, execute: Boolean(values.execute), resume: Boolean(values.resume), setupCheckout: values['setup-checkout'] ? path.resolve(values['setup-checkout']) : null, workRoot: path.resolve(values['work-root'] || path.join(os.homedir(), '.codex', 'orchestrator-worktrees')) }
}

function marker(body, expression) {
  const match = String(body || '').match(expression)
  if (!match) return null
  try { return JSON.parse(match[1]) } catch { throw new Error('Malformed durable issue marker; repair the existing issue instead of replacing its work') }
}

export function inspectCycleIssue(issue, config, resume = false, now = Date.now()) {
  if (issue.pull_request || issue.state !== 'open') throw new Error('Cycle requires an existing open control issue, not a pull request')
  const job = marker(issue.body, MARKER), plan = marker(issue.body, PLAN)
  const labels = new Set((issue.labels || []).map(label => typeof label === 'string' ? label : label.name))
  if (job && ((job.state === 'READY' && job.branch) || (job.state === 'LEASED' && job.lease && Date.parse(job.lease.expiresAt) <= now))) {
    if (job.state === 'LEASED' && !resume) throw new Error('Expired setup requires explicit --resume; preserve the assigned branch')
    if (!plan?.acceptanceCriteria?.length || !plan?.resourceSet?.length || !plan?.verificationProfile) throw new Error('Setup recovery needs its original accepted plan')
    if (job.state === 'READY' && !labels.has(config.labels.ready)) throw new Error('READY setup is missing its ready lifecycle label')
    assertSetupOnly(job, { now: new Date(now), limit: Math.min(job.maxAttempts || 3, config.lease?.maxAttempts || 3) })
    return { disposition: 'recover-setup', job, plan }
  }
  if (!job || job.state === 'READY') {
    if (job?.branch || job?.lease) throw new Error('READY job already owns branch/lease state; reconcile it before dispatch')
    if (!plan || !labels.has(config.labels.ready)) throw new Error('Issue needs an accepted worker-plan and explicit ready label before execution')
    if (!plan.acceptanceCriteria?.length || !plan.resourceSet?.length || !plan.verificationProfile) throw new Error('Accepted plan requires concrete acceptance criteria, resources and verification profile')
    return { disposition: 'dispatch-one', job, plan }
  }
  if (job.schemaVersion !== 2) throw new Error('Only V2 durable jobs can be resumed')
  if (!job.lease?.leaseId || !Number.isFinite(Date.parse(job.lease.expiresAt)) || Date.parse(job.lease.expiresAt) <= now) throw new Error('Existing job lease is missing or expired; reconcile and preserve its branch before execution')
  if (!resume) throw new Error(`Existing ${job.state} job requires explicit --resume; no replacement branch will be created`)
  if (job.state === 'LEASED') return { disposition: 'attach-existing', job, plan }
  if ((job.state === 'RUNNING' && job.executor?.status === 'HANDED_OFF') || job.state === 'VERIFYING') {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(job.executor?.executorId || '')) throw new Error('Existing candidate lacks a safe executor identity; reconcile before publication')
    return { disposition: 'publish-existing', job, plan }
  }
  throw new Error(`Existing job state ${job.state} is not safely executable. Resume/repair it through the existing reconciler; unique work is preserved`)
}

export function checkoutLocation(workRoot, repository, branch, issue) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '') || !branch || /[\r\n\0]/.test(branch)) throw new Error('Assigned repository or branch is invalid')
  const key = createHash('sha256').update(`${repository.toLowerCase()}\n${branch}`).digest('hex').slice(0, 12)
  const folder = `${repository.split('/')[1]}-i${issue}-${key}`
  const target = path.resolve(workRoot, folder)
  if (path.relative(path.resolve(workRoot), target).startsWith('..')) throw new Error('Checkout path escaped work root')
  return target
}

function dispatchAssignment(claim) {
  return { issueNumber: Number(claim.issueNumber), repository: claim.repository, project: claim.project, branch: claim.branch, base: claim.base, resourceSet: claim.resourceSet, allowedPaths: claim.allowedPaths, verificationProfile: claim.verificationProfile, acceptanceCriteria: claim.acceptanceCriteria, productionImpact: claim.productionImpact, productionTargets: claim.productionTargets }
}

async function defaultPublisher(options) {
  const { publishCandidate } = await import('./publish-orchestrator-candidate.mjs')
  return publishCandidate(options)
}

export async function runCycle(options, { controlRoot = root, run = runCommand, execute = executeJob, publish = defaultPublisher, now = () => Date.now(), exists = fs.existsSync, mkdir = directory => fs.mkdirSync(directory, { recursive: true }), loadConfig = () => JSON.parse(fs.readFileSync(path.join(controlRoot, 'data/worker-orchestrator.json'), 'utf8')), onPhase = () => {}, readSetupEvidence = file => JSON.parse(fs.readFileSync(file, 'utf8')), writeSetupEvidence = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n') }, listCheckout = directory => fs.readdirSync(directory) } = {}) {
  onPhase('planning')
  const config = loadConfig()
  if (options.repository.toLowerCase() !== String(config.controlRepository).toLowerCase()) throw new Error('Cycle only dispatches issues in the configured control repository')
  const deadline = now() + options.timeoutMinutes * 60_000
  const env = { ...process.env, GITHUB_REPOSITORY: options.repository }
  const remainingMs = () => {
    const remaining = deadline - now()
    if (remaining <= 0) throw new Error('One-shot cycle time budget exhausted; preserve existing checkout/job and resume it')
    return remaining
  }
  async function checked(file, args, extra = {}) {
    const result = await run(file, args, { cwd: controlRoot, env, timeoutMs: Math.min(remainingMs(), 600_000), ...extra })
    if (result.code !== 0 || result.stopReason) throw new Error(`${path.basename(file)} exited ${result.code}: ${result.stderr || result.stopReason || 'inspect process evidence'}`)
    return result.stdout.trim()
  }
  const ghJson = async args => JSON.parse(await checked('gh', args))
  const protocol = async (script, command, args = []) => JSON.parse(await checked(process.execPath, [path.join(controlRoot, 'scripts', script), command, ...args]))
  const getIssue = () => ghJson(['api', `repos/${options.repository}/issues/${options.issue}`])
  const issue = await getIssue()
  if (Number(issue.number) !== options.issue) throw new Error('GitHub returned a different issue')
  const inspection = inspectCycleIssue(issue, config, options.resume, now())
  let assignment, packet = null
  if (inspection.disposition === 'dispatch-one') {
    const scheduler = await protocol('orchestrator.mjs', 'plan')
    assignment = selectDispatchClaims(scheduler.plannedClaims || [], options.issue)[0]
    if (scheduler.expiredClaims) throw new Error('Expired worker leases require reconciliation before dispatch')
  } else {
    packet = (await protocol('orchestrator-executor.mjs', 'packet', [`--issue=${options.issue}`])).packet
    assignment = { issueNumber: options.issue, repository: packet.repository, project: packet.project, branch: packet.branch.name, base: packet.branch.base, resourceSet: packet.scope.resources, allowedPaths: packet.scope.allowedPaths, verificationProfile: packet.verification.profile, acceptanceCriteria: packet.scope.acceptanceCriteria, productionImpact: packet.production.impact, productionTargets: packet.production.targets }
  }
  const recovering = inspection.disposition === 'recover-setup'
  let recoveryJob = inspection.job
  if (options.setupCheckout && (!options.resume || !recovering)) throw new Error('Supervised --setup-checkout is only valid for setup recovery with --resume')
  const checkout = options.setupCheckout || checkoutLocation(options.workRoot, assignment.repository, assignment.branch, options.issue)
  if (directoryIdentity(checkout) === directoryIdentity(controlRoot)) throw new Error('Setup checkout must be isolated from the control checkout')
  const setupFile = path.join(options.workRoot, '.orchestrator-setup', createHash('sha256').update(checkout).digest('hex') + '.json')
  const summary = { mode: options.execute ? 'execute' : 'dry-run', issue: options.issue, repository: options.repository, disposition: inspection.disposition, assignment, checkout, timeoutMinutes: options.timeoutMinutes, verified: false, merged: false, deployed: false }
  if (!options.execute) return summary
  onPhase('preflight')
  // Credentials and runner binaries must exist before a ready job acquires a lease.
  await checked('git', ['--version'])
  await checked('gh', ['auth', 'status'])
  const { provider, model } = parseOptions([`--issue=${options.issue}`, ...(options.provider ? [`--provider=${options.provider}`] : []), ...(options.model ? [`--model=${options.model}`] : [])])
  if (inspection.disposition !== 'publish-existing') {
    if (provider === 'ollama') {
      await checked('codex', ['--version'])
      await checked('ollama', ['show', model], { env: { ...env, OLLAMA_HOST: 'http://127.0.0.1:11434' } })
    } else await checked('codex', ['login', 'status'])
  }
  for (const repository of new Set([options.repository, assignment.repository])) {
    const permissions = await ghJson(['api', `repos/${repository}`, '--jq', '.permissions'])
    if (!permissions?.push) throw new Error(`Authenticated runner lacks write permission for ${repository}; no dispatch performed`)
  }
  const git = args => checked('git', args, { cwd: checkout })
  async function inspectCheckout(allowCandidate = false) {
    if (!exists(checkout)) return false
    const remote = await git(['remote', 'get-url', 'origin'])
    if (repositoryFromRemote(remote) !== assignment.repository.toLowerCase()) throw new Error('Existing cycle checkout belongs to another repository; preserve and inspect it')
    if (recovering && directoryIdentity(await git(['rev-parse', '--show-toplevel'])) !== directoryIdentity(checkout)) throw new Error('Recovery requires the exact isolated Git checkout root')
    if (recovering) for (const name of ['orchestrator-runs', 'orchestrator-publication']) if (exists(path.resolve(checkout, await git(['rev-parse', '--git-path', name])))) throw new Error('Prior local executor/candidate evidence requires supervised recovery')
    const branch = await git(['branch', '--show-current'])
    if (branch !== assignment.branch) {
      if (!recovering || options.setupCheckout) throw new Error('Existing cycle checkout is on another branch; preserve it without switching')
      let evidence
      try { evidence = readSetupEvidence(setupFile) } catch { throw new Error('Partial checkout lacks runner setup evidence; supervised selection required') }
      assertEmptySetupCheckout(evidence, { job: recoveryJob, checkout, names: listCheckout(checkout), index: await git(['ls-files', '--stage', '-z']), head: await git(['rev-parse', 'HEAD']), branch })
      return 'empty-setup'
    }
    const status = await git(['status', '--porcelain'])
    if (status && !allowCandidate) throw new Error('Existing checkout contains uncommitted candidate work; use its durable handoff/recovery path rather than dispatching or overwriting')
    if (recovering) {
      if (recoveryJob.branchProvisioned === false || await git(['rev-parse', 'HEAD']) !== recoveryJob.baseSha) throw new Error('Existing setup checkout has unknown base or unique commits; preserve it')
    }
    return true
  }
  let checkoutExists = await inspectCheckout(inspection.disposition === 'publish-existing')
  if (inspection.disposition === 'dispatch-one' && checkoutExists) throw new Error('A checkout for the unleased planned branch already exists; reconcile partial dispatch before creating a lease')
  if (inspection.disposition === 'publish-existing' && !checkoutExists) throw new Error('Candidate checkout is missing; recover the preserved branch/evidence before publication')
  mkdir(options.workRoot)
  if (recovering) {
    onPhase('dispatch')
    const recovered = await protocol('orchestrator.mjs', 'recover-setup', [`--issue=${options.issue}`, `--expected-setup=${setupIssueDigest(issue)}`, '--apply=true', `--worker=cycle-recovery-${randomUUID()}`])
    if (!recovered.ok || setupAssignmentDigest(recovered.job) !== setupAssignmentDigest(inspection.job)) throw new Error('Recovered assignment changed; preserve the branch and lease for reconciliation')
  }
  if (inspection.disposition === 'dispatch-one') {
    onPhase('dispatch')
    // Re-read immediately before dispatch; unrelated ready issues are never claimed.
    const fresh = await getIssue()
    if (fresh.updated_at !== issue.updated_at || fresh.body !== issue.body || !isDeepStrictEqual(fresh.labels, issue.labels)) throw new Error('Issue changed during runner preflight; inspect the updated plan before dispatch')
    const dispatched = await protocol('orchestrator.mjs', 'dispatch', [`--issue=${options.issue}`, '--apply=true', `--worker=cycle-${randomUUID()}`])
    if (!dispatched.ok || dispatched.claimed?.length !== 1 || dispatched.claimed[0].issueId !== options.issue) throw new Error('Target dispatch did not confirm exactly this issue; reconcile its partial state before resuming')
    const current = dispatched.claimed[0]
    const actual = { issueNumber: current.issueId, repository: current.repository, project: current.project, branch: current.branch, base: current.baseBranch, resourceSet: current.resourceSet, allowedPaths: current.allowedPaths, verificationProfile: current.verificationProfile, acceptanceCriteria: current.acceptanceCriteria, productionImpact: current.productionImpact, productionTargets: current.productionTargets }
    if (!isDeepStrictEqual(dispatchAssignment(assignment), dispatchAssignment(actual))) throw new Error('Dispatcher assignment changed after preflight; leave its branch/lease intact and reconcile before running')
  }
  if (inspection.disposition !== 'publish-existing') {
    packet = (await protocol('orchestrator-executor.mjs', 'packet', [`--issue=${options.issue}`])).packet
    if (packet.repository !== assignment.repository || packet.branch.name !== assignment.branch) throw new Error('Current job assignment differs from the prepared checkout; reconcile before execution')
    if (packet.branchProvisioned === false) {
      onPhase('provision')
      await protocol('orchestrator-executor.mjs', 'provision', [`--issue=${options.issue}`])
      packet = (await protocol('orchestrator-executor.mjs', 'packet', [`--issue=${options.issue}`])).packet
    }
    if (packet.repository !== assignment.repository || packet.branch.name !== assignment.branch) throw new Error('Provisioned assignment changed; preserve its branch and reconcile before preparing a checkout')
    if (recovering) recoveryJob = { ...recoveryJob, branchProvisioned: packet.branchProvisioned, baseSha: packet.branch.baseSha }
    if (!checkoutExists || checkoutExists === 'empty-setup') {
      const setupJob = { ...inspection.job, jobId: packet.jobId, issueId: options.issue, title: assignment.title || inspection.job?.title || issue.title, project: packet.project, repository: packet.repository, canonicalDomain: packet.canonicalDomain, dispatchMode: packet.dispatchMode, workerKind: packet.worker?.kind || inspection.job?.workerKind, branch: packet.branch.name, baseBranch: packet.branch.base, baseSha: packet.branch.baseSha, branchProvisioned: packet.branchProvisioned, resourceSet: packet.scope.resources, allowedPaths: packet.scope.allowedPaths, verificationProfile: packet.verification.profile, acceptanceCriteria: packet.scope.acceptanceCriteria, dependencies: packet.scope.dependencies || [], productionImpact: packet.production.impact, productionTargets: packet.production.targets }
      let evidence = { schemaVersion: 1, runner: 'dtf-orchestrator-cycle', controlRepository: options.repository, issue: options.issue, targetRepository: packet.repository, branch: packet.branch.name, baseSha: packet.branch.baseSha, checkout, assignment: setupAssignmentDigest(setupJob), phase: 'cloning', lastSafePhase: null }
      if (checkoutExists === 'empty-setup') evidence = readSetupEvidence(setupFile)
      const saveSetup = () => writeSetupEvidence(setupFile, { ...evidence, updatedAt: new Date(now()).toISOString() })
      try {
        if (!checkoutExists) {
          onPhase('clone'); saveSetup()
          await checked('gh', ['repo', 'clone', packet.repository, checkout, '--', '--no-checkout', '--filter=blob:none', '--single-branch', '--branch', packet.branch.base])
          evidence.phase = evidence.lastSafePhase = 'cloned-no-checkout'; saveSetup()
        }
        onPhase('checkout')
        await git(['fetch', '--no-tags', 'origin', `refs/heads/${packet.branch.name}`])
        evidence.phase = evidence.lastSafePhase = 'fetched'; saveSetup()
        await git(['checkout', '-b', packet.branch.name, 'FETCH_HEAD'])
        evidence.phase = evidence.lastSafePhase = 'prepared'; saveSetup()
        checkoutExists = true
      } catch (error) { evidence.phase = 'interrupted'; evidence.failure = 'Setup interrupted; preserve checkout and inspect its private phase evidence'; saveSetup(); throw error }
    }
    await inspectCheckout(false)
  }
  let candidate
  if (inspection.disposition === 'publish-existing') {
    const current = marker((await getIssue()).body, MARKER)
    if (!current || current.branch !== assignment.branch || current.repository !== assignment.repository || current.lease?.leaseId !== inspection.job.lease.leaseId || current.executor?.executorId !== inspection.job.executor.executorId) throw new Error('Candidate ownership changed before publication; reconcile instead of reusing stale identity')
    const metadata = await git(['rev-parse', '--git-path', 'orchestrator-runs'])
    candidate = { packet, executorId: current.executor.executorId, leaseId: current.lease.leaseId, evidenceDir: path.resolve(checkout, metadata, current.executor.executorId) }
    if (!exists(candidate.evidenceDir)) throw new Error('Candidate evidence directory is missing; recover it before publication')
  } else {
    const reserve = Math.min(15, Math.max(1, Math.floor(options.timeoutMinutes / 4)))
    const minutes = Math.floor(remainingMs() / 60_000) - reserve
    if (minutes < 1) throw new Error('Insufficient cycle budget to attach a worker; preserve the leased job for explicit --resume')
    onPhase('executor')
    candidate = await execute({ provider, model, issue: options.issue, repository: options.repository, checkout, execute: true, provision: false, timeoutMinutes: minutes, heartbeatSeconds: 60, executorId: `codex-${randomUUID()}` }, { controlRoot })
  }
  const publicationBudget = remainingMs() / 60_000
  onPhase('publication')
  const publication = await publish({ controlRoot, repository: options.repository, issue: options.issue, checkout, packet: candidate.packet, executorId: candidate.executorId, leaseId: candidate.leaseId, evidenceDir: candidate.evidenceDir, timeoutMinutes: publicationBudget })
  return { ...summary, executed: inspection.disposition !== 'publish-existing', state: publication.state, candidate, publication, verified: Boolean(publication.head && publication.checks?.length), next: 'Follow exact-head CI/review through existing orchestrator integration. Merge, deployment and live verification remain separate.' }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const options = parseCycleOptions(process.argv.slice(2))
    if (options.help) console.log('node scripts/run-orchestrator-cycle.mjs --issue N [--repo owner/repo] [--execute] [--resume] [--work-root /isolated/root] [--timeout-minutes 60] [--provider codex-cli|ollama] [--model MODEL]')
    else console.log(JSON.stringify(await runCycle(options), null, 2))
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
