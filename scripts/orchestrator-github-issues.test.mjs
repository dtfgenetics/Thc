import test from 'node:test'
import assert from 'node:assert/strict'
import { openIssuesWithLabel } from './orchestrator/github-issues.mjs'

test('scheduler consumes every paginated issue and excludes PRs', () => {
  const first = Array.from({ length: 100 }, (_, i) => ({ number: i + 1 }))
  let args
  const issues = openIssuesWithLabel('dtfgenetics/Thc', 'worker:ready', values => { args = values; return JSON.stringify([first, [{ number: 101 }, { number: 102, pull_request: {} }]]) })
  assert.equal(issues.length, 101)
  assert.equal(issues.at(-1).number, 101)
  assert.ok(args.includes('--paginate'))
  assert.ok(args.includes('--slurp'))
})
test('only successful empty observations mean no ready or active jobs', () => {
  assert.deepEqual(openIssuesWithLabel('o/r', 'ready', () => '[[]]'), [])
  for (const label of ['worker:ready', 'worker:claimed']) {
    assert.throws(() => openIssuesWithLabel('o/r', label, () => { throw Error('network unavailable') }), /network unavailable/)
    assert.throws(() => openIssuesWithLabel('o/r', label, () => '{"message":"Forbidden"}'), /invalid observation/)
    assert.throws(() => openIssuesWithLabel('o/r', label, () => '[[]]\n[[]]'))
  }
})
