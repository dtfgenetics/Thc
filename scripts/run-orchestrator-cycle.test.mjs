import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { parseCycleOptions, inspectCycleIssue, checkoutLocation, runCycle } from './run-orchestrator-cycle.mjs'
import { selectDispatchClaims } from './orchestrator/dispatch-selection.mjs'
import { setupAssignmentDigest } from './orchestrator/setup-recovery.mjs'

const config = { controlRepository: 'dtfgenetics/Thc', labels: { ready: 'worker:ready' } }
const claim = () => ({ issueNumber: 12, title: 'Fix a bounded bug', repository: 'dtfgenetics/Thc', project: 'platform', branch: 'work/platform/fix-i12', base: 'main', resourceSet: ['platform.repo-control'], allowedPaths: ['scripts/'], verificationProfile: 'repo-control', acceptanceCriteria: ['Regression fixed'], productionImpact: false, productionTargets: [] })
const plan = () => ({ resourceSet: ['platform.repo-control'], acceptanceCriteria: ['Regression fixed'], verificationProfile: 'repo-control' })
const durable = () => ({ schemaVersion: 2, issueId: 12, jobId: 'issue-12', title: 'Fix a bounded bug', repository: 'dtfgenetics/Thc', project: 'platform', branch: claim().branch, baseBranch: 'main', baseSha: 'base', state: 'LEASED', branchProvisioned: true, resourceSet: claim().resourceSet, allowedPaths: claim().allowedPaths, verificationProfile: 'repo-control', acceptanceCriteria: claim().acceptanceCriteria, productionImpact: false, productionTargets: [], lease: { leaseId: 'lease-1', workerId: 'dispatcher', expiresAt: new Date(Date.now() + 3600_000).toISOString() } })
const packetFrom = job => ({ jobId: job.jobId, repository: job.repository, project: job.project, state: job.state, branchProvisioned: job.branchProvisioned, dispatchMode: job.dispatchMode, branch: { name: job.branch, base: job.baseBranch, baseSha: job.baseSha }, scope: { resources: job.resourceSet, allowedPaths: job.allowedPaths, acceptanceCriteria: job.acceptanceCriteria }, verification: { profile: job.verificationProfile }, production: { impact: job.productionImpact, targets: job.productionTargets }, executor: job.executor || null })
const readyIssue = () => ({ number: 12, state: 'open', title: 'Fix a bounded bug', labels: [{ name: 'worker:ready' }], updated_at: '2026-12-01T12:00:00Z', body: `Human goal\n<!-- worker-plan:${JSON.stringify(plan())} -->` })
const issueWithJob = job => ({ ...readyIssue(), labels: [{ name: 'worker:claimed' }], body: `Human goal\n<!-- worker-plan:${JSON.stringify(plan())} -->\n<!-- worker-orchestrator:${JSON.stringify(job)} -->` })

test('targeted dispatch narrows the scheduler plan without bypassing eligibility', () => {
  const claims = [{ issueNumber: 1 }, { issueNumber: 12 }]
  assert.deepEqual(selectDispatchClaims(claims, '12'), [{ issueNumber: 12 }])
  assert.equal(selectDispatchClaims(claims), claims)
  assert.throws(() => selectDispatchClaims(claims, 99), /not uniquely eligible/)
  assert.throws(() => selectDispatchClaims(claims, 'oops'), /positive/)
})

test('cycle defaults to dryrun and requires one explicit issue and bounded budget', () => {
  assert.equal(parseCycleOptions(['--issue', '12']).execute, false)
  assert.throws(() => parseCycleOptions([]), /positive/)
  assert.throws(() => parseCycleOptions(['--issue=12', '--timeout-minutes=1']), /between/)
  assert.throws(() => parseCycleOptions(['--issue=12', '--all']), /Unknown/)
  const first = checkoutLocation('/work', 'dtfgenetics/Thc', 'work/project/task', 12)
  assert.equal(first, checkoutLocation('/work', 'dtfgenetics/Thc', 'work/project/task', 12))
  assert.notEqual(first, checkoutLocation('/work', 'dtfgenetics/Thc', 'work/project/other', 12))
  assert.equal(path.relative(path.resolve('/work'), first).startsWith('..'), false)
})

test('only accepted ready work or explicitly resumed durable work may run', () => {
  assert.equal(inspectCycleIssue(readyIssue(), config).disposition, 'dispatch-one')
  assert.throws(() => inspectCycleIssue({ ...readyIssue(), labels: [] }, config), /ready/)
  assert.throws(() => inspectCycleIssue(issueWithJob(durable()), config), /--resume/)
  assert.equal(inspectCycleIssue(issueWithJob(durable()), config, true).disposition, 'attach-existing')
  const expired = durable(); expired.lease.expiresAt = '2000-01-01T00:00:00Z'
  assert.throws(() => inspectCycleIssue(issueWithJob(expired), config, true), /expired|history|provenance/)
  for (const state of ['RETRY_WAIT', 'QUARANTINED', 'REPAIRING', 'RUNNING']) {
    assert.throws(() => inspectCycleIssue(issueWithJob({ ...durable(), state }), config, true), /not safely executable/)
  }
})

function fixture({ initialJob = null, present = false, dirty = false, badBranch = false, authFailure = false, eligible = true, issueChanged = false, external = false, executeFailure = false, publishFailure = false } = {}) {
  const options = parseCycleOptions(['--issue=12', '--execute', '--work-root=/cycle-work'])
  let current = initialJob ? { ...initialJob } : null
  const calls = [], executed = [], published = [], created = []
  let reads = 0, cloned = present
  const selectedClaim = claim()
  if (external) selectedClaim.repository = 'dtfgenetics/Tools'
  const issue = () => {
    const value = current ? issueWithJob(current) : readyIssue()
    if (current?.state === 'READY') value.labels = [{ name: config.labels.ready }]
    if (issueChanged && ++reads > 1) value.body += '\nA new human requirement'
    return value
  }
  const deps = {
    controlRoot: '/control', loadConfig: () => config, exists: () => cloned, mkdir: directory => created.push(directory), writeSetupEvidence: () => {},
    run: async (file, args, commandOptions) => {
      calls.push({ file, args, options: commandOptions })
      const ok = value => ({ code: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value), stderr: '' })
      if (file === 'gh') {
        if (args.includes('clone')) { cloned = true; return ok('cloned') }
        if (args[0] === 'auth') return ok('authenticated')
        if (args.includes('--jq')) return ok({ push: true })
        return ok(issue())
      }
      if (file === 'codex') return authFailure ? { code: 1, stdout: '', stderr: 'Not logged in' } : ok('authenticated')
      if (file === 'git') {
        if (args[0] === '--version') return ok('git version')
        if (args[0] === 'remote') return ok(`https://github.com/${current?.repository || selectedClaim.repository}.git`)
        if (args[0] === 'branch') return ok(badBranch ? 'main' : selectedClaim.branch)
        if (args[0] === 'status') return ok(dirty ? ' M scripts/fix.mjs' : '')
        if (args.includes('--git-path')) return ok('/candidate/.git/orchestrator-runs')
        return ok('')
      }
      const [script, command] = args
      if (script.endsWith('orchestrator.mjs')) {
        if (command === 'plan') return ok({ plannedClaims: eligible ? [selectedClaim, { ...claim(), issueNumber: 99 }] : [{ ...claim(), issueNumber: 99 }], expiredClaims: 0 })
        if (command === 'dispatch') {
          assert.ok(args.includes('--issue=12'))
          current = durable()
          current.repository = selectedClaim.repository
          if (external) { current.branchProvisioned = false; current.dispatchMode = 'external-executor'; current.baseSha = null }
          return ok({ ok: true, claimed: [current], failures: [] })
        }
      }
      if (script.endsWith('orchestrator-executor.mjs')) {
        if (command === 'provision') { current.branchProvisioned = true; current.baseSha = 'base'; return ok({ ok: true }) }
        if (command === 'packet') return ok({ packet: packetFrom(current) })
      }
      throw new Error(`Unexpected fixture command ${file} ${args.join(' ')}`)
    },
    execute: async (executeOptions, context) => {
      executed.push({ options: executeOptions, context })
      if (executeFailure) throw new Error('verification/worker failed; evidence preserved')
      current.state = 'RUNNING'; current.executor = { executorId: executeOptions.executorId, status: 'HANDED_OFF' }
      return { packet: packetFrom(current), executorId: executeOptions.executorId, leaseId: current.lease.leaseId, evidenceDir: '/private/evidence' }
    },
    publish: async publication => {
      published.push(publication)
      if (publishFailure) throw new Error('declared checks failed; no push')
      return { state: 'ready-for-verification', head: 'candidate-head', prNumber: 3, prUrl: 'https://github.com/dtfgenetics/Thc/pull/3', checks: [{ status: 'pass' }] }
    },
  }
  return { options, deps, calls, executed, published, created, getJob: () => current, setJob: value => { current = value } }
}

function recoveryFixture({ partial = false, human = false, state = 'LEASED', external = false, assignmentRace = false, localCandidate = false } = {}) {
  const base = 'a'.repeat(40)
  const initial = { ...durable(), baseSha: external ? null : base, branchProvisioned: !external, state, title: 'Fix a bounded bug', workerKind: 'code', maxAttempts: 3, attempt: 0, history: [{ event: 'dispatch', from: 'READY', to: 'LEASED' }], lease: state === 'READY' ? null : { leaseId: 'expired-setup', workerId: 'old-setup', expiresAt: '2000-01-01T00:00:00Z' }, ...(external ? { repository: 'dtfgenetics/Tools', dispatchMode: 'external-executor' } : {}) }
  const f = fixture({ initialJob: initial, present: partial, external })
  f.options.resume = state === 'LEASED'
  const checkout = checkoutLocation(f.options.workRoot, initial.repository, initial.branch, 12)
  let present = partial, branch = partial ? 'main' : initial.branch
  const phases = [], evidence = []
  f.deps.onPhase = phase => phases.push(phase)
  f.deps.exists = value => value === checkout ? present : localCandidate && String(value).includes('orchestrator-runs')
  f.deps.listCheckout = () => human ? ['.git','human.txt'] : ['.git']
  f.deps.readSetupEvidence = () => ({ schemaVersion: 1, runner: 'dtf-orchestrator-cycle', checkout, assignment: setupAssignmentDigest(initial), lastSafePhase: 'cloned-no-checkout' })
  f.deps.writeSetupEvidence = (file, value) => evidence.push(value)
  const original = f.deps.run
  f.deps.run = async (file, args, opts) => {
    if (args[1] === 'recover-setup') {
      f.calls.push({ file, args, options: opts })
      assert.ok(args.some(arg => /^--expected-setup=[a-f\d]{64}$/.test(arg)))
      const current = { ...f.getJob(), lease: durable().lease, attempt: 1, state: 'LEASED' }
      if (assignmentRace) current.allowedPaths = ['changed/']
      f.setJob(current)
      return { code: 0, stdout: JSON.stringify({ ok: true, job: current }), stderr: '' }
    }
    if (file === 'git' && args[0] === 'branch') return { code: 0, stdout: branch, stderr: '' }
    if (file === 'git' && args[0] === 'rev-parse' && args[1] === 'HEAD') return { code: 0, stdout: base, stderr: '' }
    if (file === 'git' && args[0] === 'rev-parse' && args[1] === '--show-toplevel') return { code: 0, stdout: checkout, stderr: '' }
    if (file === 'git' && args[0] === 'checkout') branch = initial.branch
    if (file === 'gh' && args.includes('clone')) present = true
    const result = await original(file,args,opts)
    if (args[1] === 'provision') f.setJob({ ...f.getJob(), baseSha: base })
    return result
  }
  return { ...f, phases, evidence }
}

test('expired setup with missing checkout recovers and executes the same branch once', async () => {
  const f = recoveryFixture()
  const result = await runCycle(f.options, f.deps)
  assert.equal(f.calls.filter(call => call.args[1] === 'recover-setup').length, 1)
  assert.equal(f.calls.some(call => call.args[1] === 'dispatch'), false)
  assert.equal(f.executed.length, 1)
  assert.equal(f.published[0].packet.branch.name, claim().branch)
  assert.equal(result.state, 'ready-for-verification')
  assert.deepEqual(f.phases, ['planning','preflight','dispatch','clone','checkout','executor','publication'])
  assert.equal(f.evidence.at(-1).lastSafePhase, 'prepared')
})
test('requeued unprovisioned setup provisions its same recorded branch before execution', async () => {
  const f = recoveryFixture({ external: true, state: 'READY' })
  await runCycle(f.options, f.deps)
  assert.equal(f.calls.filter(call => call.args[1] === 'provision').length, 1)
  assert.equal(f.published[0].packet.repository, 'dtfgenetics/Tools')
  assert.equal(f.getJob().baseSha, 'a'.repeat(40))
})
test('recorded empty no-checkout clone finishes without recloning, reset or deletion', async () => {
  const f = recoveryFixture({ partial: true })
  await runCycle(f.options, f.deps)
  assert.equal(f.calls.some(call => call.args.includes('clone')), false)
  assert.equal(f.executed.length, 1)
  assert.equal(f.calls.some(call => call.args.includes('reset') || call.args.includes('clean') || call.args.includes('--force')), false)
})
test('unproven partial checkout, human work and candidate evidence refuse before renewed lease', async () => {
  for (const setting of [{ partial: true, human: true }, { partial: true, localCandidate: true }]) {
    const f = recoveryFixture(setting)
    await assert.rejects(runCycle(f.options, f.deps), /preserved|candidate evidence/)
    assert.equal(f.calls.some(call => call.args[1] === 'recover-setup'), false)
    assert.equal(f.executed.length, 0)
  }
  const f = recoveryFixture({ partial: true }); f.deps.readSetupEvidence = () => null
  await assert.rejects(runCycle(f.options, f.deps), /evidence/)
})
test('changed assignment after recovery cannot execute or publish a candidate', async () => {
  const f = recoveryFixture({ assignmentRace: true })
  await assert.rejects(runCycle(f.options, f.deps), /assignment changed/)
  assert.equal(f.executed.length + f.published.length, 0)
})

test('dryrun cannot launch, publish, provision or dispatch any job', async () => {
  const f = fixture()
  const result = await runCycle({ ...f.options, execute: false }, f.deps)
  assert.equal(result.mode, 'dry-run')
  assert.equal(f.calls.length, 2)
  assert.equal(f.created.length, 0)
  assert.equal(f.executed.length + f.published.length, 0)
})

test('unavailable executor and ineligible targets fail before any dispatch', async () => {
  for (const settings of [{ authFailure: true }, { eligible: false }]) {
    const f = fixture(settings)
    await assert.rejects(runCycle(f.options, f.deps), /Not logged in|not uniquely eligible/)
    assert.equal(f.calls.some(call => call.args[1] === 'dispatch'), false)
  }
})

test('dirty or mismatched existing checkout is preserved before any new lease', async () => {
  for (const settings of [{ present: true, dirty: true }, { present: true, badBranch: true }, { present: true }]) {
    const f = fixture(settings)
    await assert.rejects(runCycle(f.options, f.deps), /uncommitted|another branch|already exists/)
    assert.equal(f.calls.some(call => call.args[1] === 'dispatch'), false)
    assert.equal(f.calls.some(call => call.args.includes('reset') || call.args.includes('clean')), false)
  }
})

test('one cycle dispatches only the selected issue, prepares checkout, executes and publishes', async () => {
  const f = fixture()
  const result = await runCycle(f.options, f.deps)
  const dispatches = f.calls.filter(call => call.args[1] === 'dispatch')
  assert.equal(dispatches.length, 1)
  assert.ok(dispatches[0].args.includes('--issue=12'))
  assert.ok(f.calls.findIndex(call => call.file === 'codex') < f.calls.findIndex(call => call.args[1] === 'dispatch'))
  assert.equal(f.calls.filter(call => call.args.includes('clone')).length, 1)
  assert.equal(f.executed.length, 1)
  assert.equal(f.published.length, 1)
  assert.equal(f.published[0].packet.state, 'RUNNING')
  assert.equal(result.publication.prNumber, 3)
  assert.equal(result.deployed, false)
  assert.equal(result.merged, false)
  assert.ok(f.executed[0].options.timeoutMinutes < f.options.timeoutMinutes)
})

test('external jobs use existing contract provisioning before checkout execution', async () => {
  const f = fixture({ external: true })
  await runCycle(f.options, f.deps)
  assert.equal(f.calls.filter(call => call.args[1] === 'provision').length, 1)
  assert.equal(f.published[0].packet.repository, 'dtfgenetics/Tools')
})

test('a changed issue or failed implementation stops without unrelated claims/publication', async () => {
  const changed = fixture({ issueChanged: true })
  await assert.rejects(runCycle(changed.options, changed.deps), /Issue changed/)
  assert.equal(changed.calls.some(call => call.args[1] === 'dispatch'), false)
  const failed = fixture({ executeFailure: true })
  await assert.rejects(runCycle(failed.options, failed.deps), /worker failed/)
  assert.equal(failed.published.length, 0)
  assert.equal(failed.calls.filter(call => call.args[1] === 'dispatch').length, 1)
})

test('explicit resume attaches to an existing lease without dispatching or cloning', async () => {
  const f = fixture({ initialJob: durable(), present: true })
  await runCycle({ ...f.options, resume: true }, f.deps)
  assert.equal(f.calls.some(call => call.args[1] === 'dispatch' || call.args.includes('clone')), false)
  assert.equal(f.executed.length, 1)
})

test('explicit candidate resume publishes preserved dirty work without rerunning Codex', async () => {
  const job = { ...durable(), state: 'RUNNING', executor: { executorId: 'existing-executor', status: 'HANDED_OFF' } }
  const f = fixture({ initialJob: job, present: true, dirty: true })
  await runCycle({ ...f.options, resume: true }, f.deps)
  assert.equal(f.executed.length, 0)
  assert.equal(f.published.length, 1)
  assert.equal(f.published[0].executorId, 'existing-executor')
  assert.equal(f.calls.some(call => call.args[1] === 'dispatch' || call.args.includes('clone')), false)
})

test('publication failure preserves the existing candidate instead of launching replacements', async () => {
  const f = fixture({ publishFailure: true })
  await assert.rejects(runCycle(f.options, f.deps), /checks failed/)
  assert.equal(f.executed.length, 1)
  assert.equal(f.calls.filter(call => call.args[1] === 'dispatch').length, 1)
  assert.equal(f.calls.some(call => call.args.includes('reset') || call.args.includes('clean')), false)
})


test('cycle propagates local provider only after model preflight', async () => {
  const f = fixture()
  Object.assign(f.options, { provider: 'ollama', model: 'qwen2.5-coder:7b' })
  const original = f.deps.run
  f.deps.run = async (file, args, opts) => {
    if (file === 'ollama') {
      f.calls.push({ file, args, options: opts })
      return { code: 0, stdout: 'installed', stderr: '' }
    }
    return original(file, args, opts)
  }
  await runCycle(f.options, f.deps)
  assert.equal(f.executed[0].options.provider, 'ollama')
  assert.equal(f.executed[0].options.model, 'qwen2.5-coder:7b')
  assert.ok(f.calls.findIndex(c => c.file === 'ollama') < f.calls.findIndex(c => c.args[1] === 'dispatch'))
  assert.equal(f.calls.some(c => c.file === 'codex' && c.args[0] === 'login'), false)
})

test('cycle refuses unavailable local model before dispatch', async () => {
  const f = fixture()
  Object.assign(f.options, { provider: 'ollama', model: 'missing:7b' })
  const original = f.deps.run
  f.deps.run = async (file, args, opts) => file === 'ollama' ? { code: 1, stdout: '', stderr: 'model missing' } : original(file, args, opts)
  await assert.rejects(runCycle(f.options, f.deps), /model missing/)
  assert.equal(f.calls.some(c => c.args[1] === 'dispatch'), false)
  assert.equal(f.executed.length, 0)
})
