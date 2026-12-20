import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = process.env.SUITE_ROOT
  ? pathToFileURL(resolve(process.env.SUITE_ROOT) + '/')
  : new URL('../site/public-route-patch/', import.meta.url);
const page = readFileSync(new URL('substrate-calculator/index.html', root), 'utf8');
const { gallonsToLiters } = await import(new URL('assets/thc-cultivation-math-v1.mjs', root));
const script = page.split('<script type="module">')[1].split('</script>')[0];
const logic = script.slice(script.indexOf('const THC='), script.indexOf('document.querySelectorAll('));
const values = { pots: '5', size: '20', unit: 'l', fill: '100', overage: '10', bag: '10', bagCost: '8', a: '70', b: '30', cPct: '0' };
const saved = { id: 'legacy', at: '2026-01-01T12:00:00Z', name: 'Legacy plan', zone: 'Room A', n: 5, s: 20, u: 'l', fill: 100, overage: 10, bagL: 10, bagCost: 8, aa: 70, bb: 30, cc: 0, bagsWhole: 12, cost: 96 };

function calculator(patch = {}) {
  const inputs = { ...values, ...patch };
  return runInNewContext(logic + '\n({ calc, normalizePlan });', {
    window: { THC: {} },
    document: { getElementById: id => ({ value: inputs[id] }) },
    gallonsToLiters,
  });
}

for (const [size, expected] of [['19.99', 11], ['20', 11], ['20.01', 12], ['20.000000001', 12]]) {
  test('both form and saved plan round the ' + size + ' L boundary case correctly', () => {
    const { calc, normalizePlan } = calculator({ size });
    const form = calc(), restored = normalizePlan({ ...saved, s: Number(size) });
    assert.equal(form.valid, true);
    assert.equal(form.bagsWhole, expected);
    assert.equal(form.cost, expected * 8);
    assert.equal(restored.bagsWhole, expected);
    assert.equal(restored.cost, expected * 8);
    assert.equal(restored.id, saved.id);
    assert.equal(restored.zone, saved.zone);
  });
}

test('valid positive volume still needs at least one bag; blank cost stays unset', () => {
  const { calc } = calculator({ pots: '1', size: '.01', bag: '1000000000000000', bagCost: '' });
  assert.equal(calc().bagsWhole, 1);
  assert.equal(Number.isNaN(calc().cost), true);
});

test('invalid counts and mix still prevent calculation and restore', () => {
  assert.equal(calculator({ pots: '' }).calc().valid, false);
  const { normalizePlan } = calculator();
  assert.equal(normalizePlan({ ...saved, aa: 60 }), null);
});
