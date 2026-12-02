import test from 'node:test'
import assert from 'node:assert/strict'
import { publishCandidate, assertPublicationScope, assertPublicationOwner } from './publish-orchestrator-candidate.mjs'

function fixture(overrides = {}) {
  const base = 'a'.repeat(40), candidate = 'b'.repeat(40)
  const packet = { jobId: 'issue-10', repository: 'dtfgenetics/Thc', title: 'Repair one bounded tool', branch: { name: 'work/platform/job-10', base: 'main', baseSha: base }, scope: { allowedPaths: ['scripts/tool.mjs', 'scripts/tool.test.mjs'] }, verification: { profile: 'focused' }, production: { impact: false }, worker: { productionAccess: false } }
  const job = { jobId: packet.jobId, repository: packet.repository, state: 'RUNNING', branch: packet.branch.name, baseBranch: 'main', baseSha: base, allowedPaths: [...packet.scope.allowedPaths], verificationProfile: 'focused', productionImpact: false, executor: { executorId: 'executor-1', status: 'HANDED_OFF' }, lease: { leaseId: 'lease-1', workerId: 'executor-1', expiresAt: new Date(Date.now() + 3600000).toISOString() } }
  const options = { controlRoot: '/control', repository: 'dtfgenetics/Thc', issue: 10, checkout: '/candidate', packet, executorId: 'executor-1', leaseId: 'lease-1', evidenceDir: '/private-evidence', timeoutMinutes: 5 }
  const calls = [], saved = new Map()
  let dirty = true, head = base, prs = overrides.existingPr ? [{ number: 99, url: 'https://github.com/dtfgenetics/Thc/pull/99', headRefOid: candidate }] : []
  const ok = value => ({ code: 0, stdout: typeof value === 'string' ? value : JSON.stringify(value), stderr: '' })
  const dependencies = {
    mkdir() {},
    read() { return JSON.stringify({ profiles: { focused: { commands: ['node scripts/tool.test.mjs'] } } }) },
    write(file, content) { saved.set(file, JSON.parse(content)) },
    timers: { setInterval() { return 1 }, clearInterval() {} },
    async run(file, args, extra) {
      calls.push({ file, args, extra })
      if (file === 'git') {
        if (args[0] === 'branch') return ok(overrides.branch || packet.branch.name)
        if (args[0] === 'remote') return ok('https://github.com/dtfgenetics/Thc.git')
        if (args[0] === 'diff') return ok((args.includes('--cached') ? overrides.stagedPaths || ['scripts/tool.mjs'] : overrides.paths || ['scripts/tool.mjs']).join('\0') + '\0')
        if (args[0] === 'ls-files') return ok('scripts/tool.test.mjs\0')
        if (args[0] === 'status') return ok(dirty ? ' M scripts/tool.mjs' : '')
        if (args[0] === 'add') return ok('')
        if (args[0] === 'commit') { dirty = false; head = candidate; return ok('committed') }
        if (args[0] === 'rev-parse') return ok(head)
        if (args[0] === 'push') return ok('pushed')
      }
      if (args[0]?.endsWith('orchestrator-executor.mjs')) {
        if (args[1] === 'heartbeat') {
          if (overrides.heartbeatFailure) return { code: 1, stderr: 'lease lost', stdout: '' }
          if (overrides.assignmentChange) job.allowedPaths = ['other/**']
          return ok({ job })
        }
        if (args[1] === 'result') { job.state = 'VERIFYING'; job.expectedHeadSha = head; job.prNumber = 99; return ok({ job }) }
        if (args[1] === 'handoff') return ok({ job })
      }
      if (file === 'gh') {
        if (args.includes('repos/dtfgenetics/Thc/issues/10')) return ok({ state: 'open', body: `<!-- worker-orchestrator:${JSON.stringify(job)} -->` })
        if (args.some(arg => arg.includes('/git/ref/heads/'))) return ok(overrides.remoteHead || head)
        if (args[0] === 'pr') return ok(prs)
        if (args.includes('POST')) { prs = [{ number: 99, url: 'https://github.com/dtfgenetics/Thc/pull/99', headRefOid: head }]; return ok({ number: 99, html_url: prs[0].url }) }
        if (args.includes('repos/dtfgenetics/Thc/pulls/99')) return ok({ number: 99, html_url: 'https://github.com/dtfgenetics/Thc/pull/99', state: 'open', head: { sha: head, ref: packet.branch.name }, base: { ref: 'main' } })
      }
      if (file === '/bin/sh' || file.toLowerCase().endsWith('cmd.exe')) {
        if (overrides.checkFailure) return { code: 1, stdout: '', stderr: 'regression failed' }
        if (overrides.dirtyAfterCheck) dirty = true
        if (overrides.headAfterCheck) head = 'c'.repeat(40)
        return ok('checks passed')
      }
      throw new Error(`Unexpected command ${file}: ${args.join(' ')}`)
    },
  }
  return { options, dependencies, calls, saved, job, packet, candidate, setPublished() { dirty = false; head = candidate; job.state = 'VERIFYING'; job.expectedHeadSha = head; job.prNumber = 99 } }
}
const pushed = calls => calls.some(call => call.file === 'git' && call.args[0] === 'push')
const created = calls => calls.filter(call => call.file === 'gh' && call.args.includes('POST'))

test('candidate scope checks all tracked, removed and untracked paths', () => {
  assert.doesNotThrow(() => assertPublicationScope(['scripts/tool.mjs', 'tests/a/b.mjs'], ['scripts/tool.*', 'tests/**']))
  for (const file of ['scripts/tool.mjs/secrets', '../secret', '.git/config', 'site/index.php']) assert.throws(() => assertPublicationScope([file], ['scripts/tool.*']), /outside/)
  assert.throws(() => assertPublicationScope(['scripts/tool.mjs'], []), /Explicit/)
})
test('one candidate is scoped, committed, tested, pushed and attached to the existing job', async () => {
  const f = fixture()
  const result = await publishCandidate(f.options, f.dependencies)
  assert.equal(result.state, 'ready-for-verification')
  assert.equal(result.head, f.candidate)
  assert.equal(result.prNumber, 99)
  assert.equal(result.checks[0].head, f.candidate)
  assert.equal(pushed(f.calls), true)
  assert.equal(created(f.calls).length, 1)
  const testIndex = f.calls.findIndex(call => call.file === '/bin/sh' || call.file.toLowerCase().endsWith('cmd.exe'))
  assert.ok(testIndex > f.calls.findIndex(call => call.file === 'git' && call.args[0] === 'commit'))
  assert.ok(testIndex < f.calls.findIndex(call => call.file === 'git' && call.args[0] === 'push'))
  assert.equal(f.job.state, 'VERIFYING')
  const handoff = f.calls.find(call => call.args[1] === 'handoff')
  assert.ok(handoff.args.includes(`--head-sha=${f.candidate}`))
  assert.match(handoff.args.find(arg => arg.startsWith('--completed=')), /verification passed.*pull request published/)
  assert.match(handoff.args.find(arg => arg.startsWith('--remaining=')), /Independent exact-head CI/)
  assert.ok(f.calls.indexOf(handoff) < f.calls.findIndex(call => call.args[1] === 'result'))
})
test('an existing job PR is reused without overwriting its human description', async () => {
  const f = fixture({ existingPr: true })
  assert.equal((await publishCandidate(f.options, f.dependencies)).prNumber, 99)
  assert.equal(created(f.calls).length, 0)
})
test('failed checks and changed candidate trees/heads never publish', async () => {
  for (const scenario of [{ checkFailure: true }, { dirtyAfterCheck: true }, { headAfterCheck: true }, { paths: ['outside/secret'] }, { assignmentChange: true }, { heartbeatFailure: true }]) {
    const f = fixture(scenario)
    await assert.rejects(publishCandidate(f.options, f.dependencies))
    assert.equal(pushed(f.calls), false, JSON.stringify(scenario))
    assert.equal(created(f.calls).length, 0)
    assert.ok([...f.saved.values()].some(value => value.state === 'publication-incomplete'))
  }
})
test('head drift after push is recorded without creating a mismatched PR', async () => {
  const f = fixture({ remoteHead: 'c'.repeat(40) })
  await assert.rejects(publishCandidate(f.options, f.dependencies), /Remote candidate head/)
  assert.equal(pushed(f.calls), true)
  assert.equal(created(f.calls).length, 0)
})
test('staged out-of-scope content hidden by a restored working copy cannot be committed', async () => {
  const f = fixture({ paths: ['scripts/tool.mjs'], stagedPaths: ['scripts/tool.mjs', 'outside/secret'] })
  await assert.rejects(publishCandidate(f.options, f.dependencies), /outside the declared scope/)
  assert.equal(f.calls.some(call => call.file === 'git' && call.args[0] === 'commit'), false)
  assert.equal(pushed(f.calls), false)
})
test('publication retries resume an already verifying exact candidate without another push', async () => {
  const f = fixture()
  f.setPublished()
  const result = await publishCandidate(f.options, f.dependencies)
  assert.equal(result.state, 'already-verifying')
  assert.equal(pushed(f.calls), false)
  assert.equal(created(f.calls).length, 0)
})
test('expired or replaced lease and altered profiles cannot authorize publication', () => {
  const f = fixture()
  assert.throws(() => assertPublicationOwner({ ...f.job, lease: { ...f.job.lease, expiresAt: '2000-01-01' } }, f.packet, f.options), /expired/)
  assert.throws(() => assertPublicationOwner({ ...f.job, verificationProfile: 'other' }, f.packet, f.options), /assignment changed/)
  assert.throws(() => assertPublicationOwner({ ...f.job, acceptanceCriteria: ['different outcome'] }, f.packet, f.options), /assignment changed/)
  assert.throws(() => assertPublicationOwner({ ...f.job, lease: { ...f.job.lease, leaseId: 'other' } }, f.packet, f.options), /ownership changed/)
})
