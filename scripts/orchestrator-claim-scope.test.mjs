import test from 'node:test'
import assert from 'node:assert/strict'
import { buildClaim, loadConfig } from './orchestrator/core.mjs'

const config = loadConfig()
const planned = paths => ({
  number: 12, title: 'Resolve project job context', state: 'open',
  labels: [{ name: 'worker:ready' }, { name: 'project:platform' }, { name: 'worker:code' }],
  body: `<!-- worker-plan:${JSON.stringify({ targetRepository: 'dtfgenetics/Thc', resourceSet: ['platform.repo-control'], allowedPaths: paths, verificationProfile: 'repo-control', acceptanceCriteria: ['Resolve the current job'], productionImpact: false })} -->`,
})

test('explicit two-file local scope excludes inherited workflow and documentation roots', () => {
  const paths = ['scripts/project-session-plan.mjs', 'scripts/test-project-session-plan.mjs']
  const claim = buildClaim(planned(paths), config)
  assert.deepEqual(claim.allowedPaths, paths)
  assert.equal(claim.allowedPaths.some(rule => rule.startsWith('.github/') || rule.startsWith('docs/')), false)
  assert.deepEqual(claim.resourceSet, ['platform.repo-control'])
  assert.deepEqual(claim.productionTargets, [])
})

test('omitted explicit scope preserves resource-derived legacy defaults', () => {
  const claim = buildClaim(planned(undefined), config)
  assert.ok(claim.allowedPaths.includes('docs/**'))
  assert.ok(claim.allowedPaths.includes('.github/**'))
  assert.ok(claim.allowedPaths.includes('scripts/studio/**'))
})

test('accepted explicit extension selects its exact paths without adding broad resources', () => {
  const paths = ['scripts/project-session-plan.mjs', 'tests/accepted-cross-resource/**']
  assert.deepEqual(buildClaim(planned(paths), config).allowedPaths, paths)
  assert.deepEqual(buildClaim(planned(['docs/accepted/']), config).allowedPaths, ['docs/accepted/'])
})

test('unsafe or ambiguous explicit local path scopes fail before dispatch', () => {
  for (const rule of ['/root/file', 'C:/private/file', 'scripts/../private', './scripts/file', 'scripts\\file', '.git/config', 'scripts/.GIT/config', 'scripts/**/file.mjs', 'scripts/*.mjs', 'scripts/file?.mjs', 'scripts/[ab].mjs', 'scripts/{a,b}.mjs', '**', 'scripts//file', 'scripts/file\nextra']) {
    assert.throws(() => buildClaim(planned([rule]), config), /unsafe or unsupported explicit allowed path/, rule)
  }
})

test('narrow path selection preserves derived production targets and resource conflicts', () => {
  const issue = planned(['games/high-iq/data/one.json'])
  const data = { resourceSet: ['game.high-iq'], allowedPaths: ['games/high-iq/data/one.json'], verificationProfile: 'high-iq', productionTargets: ['route:/extra-reviewed-route/'], acceptanceCriteria: ['Data integrity passes'] }
  issue.body = `<!-- worker-plan:${JSON.stringify(data)} -->`
  const claim = buildClaim(issue, config)
  assert.deepEqual(claim.allowedPaths, data.allowedPaths)
  assert.deepEqual(claim.resourceSet, ['game.high-iq'])
  assert.ok(claim.productionTargets.includes('route:/games/high-iq/'))
  assert.ok(claim.productionTargets.includes('route:/extra-reviewed-route/'))
  assert.equal(claim.productionImpact, true)
})
