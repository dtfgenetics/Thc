import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const atlas = new URL('../../site/public-route-patch/atlas/', import.meta.url);
const source = readFileSync(new URL('atlas-3d-bootstrap.js', atlas), 'utf8');
const hotspots = JSON.parse(readFileSync(new URL('data/hotspots-v4.json', atlas), 'utf8'));
function fixture() {
  const stub = () => Object.assign(new EventTarget(), { dataset: {}, classList: { add() {} }, textContent: '' });
  const host = stub(), fallback = stub(), root = stub(), leaf = stub(), title = stub(), copy = stub(), kicker = stub(), link = stub();
  root.dataset.plantFocus = 'root-system';
  leaf.dataset.plantFocus = 'leaf-module';
  fallback.querySelector = () => null;
  const selectors = {
    '[data-plant-3d]': host, '[data-plant-fallback]': fallback,
    '[data-inspector-title]': title, '[data-inspector-copy]': copy,
    '[data-inspector-kicker]': kicker, '[data-inspector-link]': link
  };
  const window = new EventTarget();
  let requests = 0;
  vm.runInNewContext(source, {
    document: { querySelector: selector => selectors[selector] ?? null, querySelectorAll: () => [root, leaf] },
    navigator: { userAgent: 'HeadlessChrome', webdriver: true },
    window,
    fetch: async url => {
      assert.equal(url, '/atlas/data/hotspots-v4.json');
      requests++;
      return { ok: true, json: async () => hotspots };
    }
  });
  return { host, fallback, root, leaf, title, copy, link, window, requests: () => requests };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('anatomy buttons populate the inspector without WebGL or navigation', async () => {
  const f = fixture();
  assert.equal(f.fallback.hidden, false);
  assert.equal(f.requests(), 0, 'do not fetch anatomy until someone uses the inspector');
  f.root.dispatchEvent(new Event('click'));
  await flush();
  assert.equal(f.title.textContent, 'Root system');
  assert.equal(f.link.href, '/atlas/root-system/');
  assert.ok(f.copy.textContent.includes('rhizosphere'));
});

test('tour and fine-structure selections work; rapid changes keep the latest choice', async () => {
  const f = fixture();
  f.root.dispatchEvent(new Event('click'));
  f.window.dispatchEvent(new CustomEvent('plant-atlas:focus', { detail: { id: 'root-tip' } }));
  await flush();
  assert.equal(f.title.textContent, 'Root tips');
  assert.equal(f.link.href, '/atlas/root-system/');
  f.window.dispatchEvent(new CustomEvent('plant-atlas:focus', { detail: { id: 'not-a-structure' } }));
  await flush();
  assert.equal(f.title.textContent, 'Root tips');
  assert.equal(f.requests(), 1);
});

test('never overwrite the active 3D renderer inspector', async () => {
  const f = fixture();
  f.root.dispatchEvent(new Event('click'));
  f.host.dataset.renderState = 'ready';
  f.host.dataset.controlsReady = 'true';
  f.title.textContent = '3D renderer owns the inspector';
  f.leaf.dispatchEvent(new Event('click'));
  await flush();
  assert.equal(f.title.textContent, '3D renderer owns the inspector');
});
