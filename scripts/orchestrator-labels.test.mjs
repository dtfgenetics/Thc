import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureOrchestratorLabels } from './orchestrator/labels.mjs';
const config = { labels: { ready: 'worker:ready', running: 'worker:running' }, workerKinds: { code: { label: 'worker:code' } } };
function fixture(pages) {
  const calls = [];
  return { calls, capture(args) { calls.push(args); return args[0] === 'api' ? JSON.stringify(pages) : ''; } };
}
test('existing labels require one fully paginated read and no create calls', () => {
  const f = fixture([[{ name: 'worker:ready' }], [{ name: 'worker:running' }, { name: 'worker:code' }]]);
  assert.deepEqual(ensureOrchestratorLabels('o/r', config, f.capture).created, []);
  assert.deepEqual(f.calls, [['api', '--paginate', '--slurp', 'repos/o/r/labels?per_page=100']]);
});
test('only missing labels are created without rewriting case-insensitive existing labels', () => {
  const f = fixture([[{ name: 'WORKER:READY', description: 'Human label description' }, { name: 'worker:code' }]]);
  assert.deepEqual(ensureOrchestratorLabels('o/r', config, f.capture).created, ['worker:running']);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls[1].slice(0, 5), ['label', 'create', 'worker:running', '--repo', 'o/r']);
});
test('duplicate configured labels are created once', () => {
  const f = fixture([[]]);
  ensureOrchestratorLabels('o/r', { ...config, workerKinds: { one: { label: 'worker:code' }, two: { label: 'WORKER:CODE' } } }, f.capture);
  assert.equal(f.calls.filter(args => args[0] === 'label').length, 3);
});
test('API failures and malformed or partial list shapes fail before any create', () => {
  for (const pages of [[], { message: 'Forbidden' }, [{ name: 'worker:ready' }], [[{}]], [null]]) {
    const f = fixture(pages);
    assert.throws(() => ensureOrchestratorLabels('o/r', config, f.capture), /invalid data/);
    assert.equal(f.calls.length, 1);
  }
  assert.throws(() => ensureOrchestratorLabels('o/r', config, () => { throw Error('Auth failed'); }), /Auth failed/);
});
test('create failures stop preflight rather than reporting labels ensured', () => {
  const calls = [];
  assert.throws(() => ensureOrchestratorLabels('o/r', config, args => {
    calls.push(args);
    if (args[0] === 'api') return '[[]]';
    throw Error('Creation denied');
  }), /Creation denied/);
  assert.equal(calls.length, 2);
});
