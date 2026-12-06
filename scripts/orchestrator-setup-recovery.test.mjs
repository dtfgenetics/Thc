import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildClaim } from './orchestrator/core.mjs'
import { newJob, transitionJob } from './orchestrator/state.mjs'
import { recoverSetup, setupIssueDigest, setupAssignmentDigest, assertEmptySetupCheckout, prBlocksSetup } from './orchestrator/setup-recovery.mjs'
const config = JSON.parse(fs.readFileSync(new URL('../data/worker-orchestrator.json', import.meta.url)))
const base = 'a'.repeat(40), when = new Date('2026-12-03T12:00:00Z')
test('different-branch PR references match exact full URL or repo shorthand, not numeric prefixes', () => {
  const context = { repository: 'dtfgenetics/Thc', issueNumber: 2713, branch: 'assigned' }
  for (const body of ['Implements dtfgenetics/Thc#2713.', 'https://github.com/dtfgenetics/Thc/issues/2713#issuecomment-7']) assert.equal(prBlocksSetup({ head: { ref: 'other' }, body }, context), true)
  for (const body of ['dtfgenetics/Thc#27130', 'https://github.com/dtfgenetics/Thc/issues/27130', 'anotherdtfgenetics/Thc#2713', 'dtfgenetics/Tools#2713']) assert.equal(prBlocksSetup({ head: { ref: 'other' }, body }, context), false)
  assert.equal(prBlocksSetup({ head: { ref: 'assigned' }, body: null }, context), true)
})
function fixture(external = false) {
  const plan = { planVersion: 1, resourceSet: ['platform.repo-control'], allowedPaths: ['scripts/fix.mjs'], verificationProfile: external ? 'default' : 'repo-control', dependencies: [], acceptanceCriteria: ['Repair one bug'], productionTargets: [], productionImpact: false, ...(external ? { targetRepository: 'dtfgenetics/Tools' } : {}) }
  let issue = { number: 12, title: 'Bounded recovery fixture', state: 'open', created_at: '2026-12-01', updated_at: '2026-12-03', labels: [{ name: 'project:platform' }, { name: 'worker:code' }, { name: config.labels.claimed }], body: `Human requirements\n<!-- worker-plan:${JSON.stringify(plan)} -->` }
  const claim = buildClaim(issue, config)
  let job = newJob({ jobId: 'issue-12', issueId: 12, title: claim.title, state: 'READY', project: claim.project, repository: claim.repository, canonicalDomain: claim.canonicalDomain, dispatchMode: claim.dispatchMode, branchProvisioned: !external, workerKind: claim.kind, branch: claim.branch, baseBranch: claim.base, baseSha: external ? null : base, resourceSet: claim.resourceSet, allowedPaths: claim.allowedPaths, verificationProfile: claim.verificationProfile, dependencies: claim.dependencies, acceptanceCriteria: claim.acceptanceCriteria, productionImpact: claim.productionImpact, productionTargets: claim.productionTargets, maxAttempts: 3 })
  job = transitionJob({ ...job, lease: { leaseId: 'expired', workerId: 'old-runner', expiresAt: '2026-12-02T12:00:00Z' } }, 'LEASED', { now: '2026-12-02T00:00:00Z', event: 'dispatch' })
  const update = () => { issue.body = issue.body.replace(/\n?<!-- worker-orchestrator:.* -->/s, '') + `\n<!-- worker-orchestrator:${JSON.stringify(job)} -->` }
  update()
  let reads = 0, saves = 0
  const io = { now: () => when, retryPolicies: { defaultPolicy: 'implementation', policies: { implementation: { maxAttempts: 3 } } }, readIssue() { reads++; return structuredClone(issue) }, listBranches: () => external ? [{ name: 'main', commit: { sha: base } }] : [{ name: job.branch, commit: { sha: base } }], listPrs: () => [], listReady: () => [], listActive: () => [], satisfiedDependencies: () => [], save(raw, next) { saves++; job = next; update() }, syncLabels() {} }
  return { io, options: () => ({ issueNumber: 12, expectedDigest: setupIssueDigest(issue), config, workerId: 'new-runner', apply: true }), get job() { return job }, set job(value) { job = value; update() }, get issue() { return issue }, get saves() { return saves }, get reads() { return reads } }
}
test('expired setup leases recover the identical branch/base/history with one bounded new lease', () => {
  const f = fixture(), original = structuredClone(f.job)
  const result = recoverSetup(f.options(), f.io)
  assert.equal(result.job.state, 'LEASED'); assert.equal(result.job.branch, original.branch); assert.equal(result.job.baseSha, original.baseSha)
  assert.equal(result.job.attempt, 1); assert.notEqual(result.job.lease.leaseId, 'expired'); assert.equal(f.saves, 1)
  assert.deepEqual(result.job.history.slice(0, original.history.length), original.history)
})
test('unprovisioned setup can recover only with null base and proven remote absence', () => {
  const f = fixture(true); assert.equal(recoverSetup(f.options(), f.io).job.branchProvisioned, false)
  const moved = fixture(true); moved.io.listBranches = () => [{ name: moved.job.branch, commit: { sha: base } }]
  assert.throws(() => recoverSetup(moved.options(), moved.io), /remote branch/); assert.equal(moved.saves, 0)
})
test('retained READY setup and dryrun preserve existing work without lease duplication', () => {
  const f = fixture(); f.job = { ...f.job, state: 'READY', lease: null }
  f.issue.labels = f.issue.labels.filter(label => label.name !== config.labels.claimed).concat({ name: config.labels.ready })
  recoverSetup({ ...f.options(), apply: false }, f.io); assert.equal(f.saves, 0)
  assert.equal(recoverSetup(f.options(), f.io).job.branch, f.job.branch)
})
test('candidate, live owner, unknown history and retry exhaustion never renew', () => {
  for (const change of [{ issueId: 99 }, { executor: { executorId: 'worker' } }, { prNumber: 7 }, { expectedHeadSha: base }, { attempt: 2 }, { lease: {} }, { lease: { expiresAt: '2000-01-01' } }, { lease: { leaseId: 'old', expiresAt: '2000-01-01' } }, { lease: { leaseId: 'old', workerId: 'old' } }, { lease: { leaseId: 'old', workerId: 'old', expiresAt: 'not-a-date' } }, { lease: { leaseId: 'old', workerId: 'old', expiresAt: '2099-01-01' } }, { history: [] }, { history: [{ event: 'executor-claimed', to: 'RUNNING' }] }]) {
    const f = fixture(); f.job = { ...f.job, ...change }
    assert.throws(() => recoverSetup(f.options(), f.io)); assert.equal(f.saves, 0)
  }
  for (const limit of ['invalid', NaN, Infinity, -1, 0, 2.5]) { const f = fixture(); f.io.retryPolicies.policies.implementation.maxAttempts = limit; assert.throws(() => recoverSetup(f.options(), f.io), /retry budget/); assert.equal(f.saves, 0) }
})
test('remote uniqueness, any prior PR, missing evidence and resource conflicts refuse', () => {
  for (const alter of [io => { io.listBranches = () => [{ name: 'other', commit: { sha: base } }] }, io => { io.listPrs = () => [{ number: 1, state: 'closed' }] }, io => { io.listBranches = () => null }, io => { io.listActive = () => [{ issueNumber: 99, active: true, project: 'platform', resourceSet: ['platform.repo-control'] }] }, io => { io.listActive = () => [{ malformed: true }] }]) {
    const f = fixture(); alter(f.io); assert.throws(() => recoverSetup(f.options(), f.io)); assert.equal(f.saves, 0)
  }
})
test('scope changes and concurrent owner changes stop before persistence', () => {
  const drift = fixture(); drift.job = { ...drift.job, allowedPaths: ['other/'] }
  assert.throws(() => recoverSetup(drift.options(), drift.io), /assignment changed/)
  const race = fixture(), read = race.io.readIssue
  race.io.readIssue = () => { const issue = read(); if (race.reads > 1) issue.updated_at = 'changed-owner'; return issue }
  assert.throws(() => recoverSetup(race.options(), race.io), /changed/); assert.equal(race.saves, 0)
  const blocked = fixture(); blocked.issue.labels.push({ name: config.labels.blocked }); assert.throws(() => recoverSetup(blocked.options(), blocked.io), /labels block/); assert.equal(blocked.saves, 0)
})
test('only recorded empty no-checkout setup may be materialized; human/partial work is preserved', () => {
  const f = fixture(), facts = { job: f.job, checkout: '/private/job', names: ['.git'], index: '', head: base, branch: f.job.baseBranch }
  const evidence = { schemaVersion: 1, runner: 'dtf-orchestrator-cycle', checkout: facts.checkout, assignment: setupAssignmentDigest(f.job), lastSafePhase: 'cloned-no-checkout' }
  assert.doesNotThrow(() => assertEmptySetupCheckout(evidence, facts))
  for (const change of [{ names: ['.git','human.txt'] }, { names: ['.git','tracked-source.js'] }, { index: 'tracked index' }, { head: 'other' }, { branch: 'unrelated' }]) assert.throws(() => assertEmptySetupCheckout(evidence, { ...facts, ...change }), /preserved/)
  assert.throws(() => assertEmptySetupCheckout(null, facts), /evidence/)
})
