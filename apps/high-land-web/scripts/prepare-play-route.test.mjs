import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preparePlayRoute } from './prepare-play-route.mjs';
const html = '<title>High Land</title><div id="root"></div><a href="/games/high-land/play/">Play</a><script type="module" src="/games/high-land/assets/index-a1.js"></script>';
function fixture(t, markup = html, bundle = true) {
  const dir = mkdtempSync(join(tmpdir(), 'high-land-play-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), markup);
  if (bundle) writeFileSync(join(dir, 'assets/index-a1.js'), 'export {};');
  return dir;
}
test('both public routes share the exact same HTML and one asset directory', t => {
  const dir = fixture(t);
  preparePlayRoute(dir);
  assert.equal(readFileSync(join(dir, 'play/index.html'), 'utf8'), html);
  assert.equal(readFileSync(join(dir, 'index.html'), 'utf8'), html);
  assert.equal(existsSync(join(dir, 'play/assets')), false);
  preparePlayRoute(dir);
  assert.equal(readFileSync(join(dir, 'play/index.html'), 'utf8'), html);
});
test('a generic hub or wrong Vite base is rejected before packaging', t => {
  for (const invalid of ['<title>Game Hub</title>', html.replace('/games/high-land/assets/', './assets/'), html.replace('href="/games/high-land/play/"', 'href="/games/"')]) {
    const dir = fixture(t, invalid);
    assert.throws(() => preparePlayRoute(dir), /missing its mount/);
    assert.equal(existsSync(join(dir, 'play/index.html')), false);
  }
});
test('an absent compiled module is rejected', t => {
  const dir = fixture(t, html, false);
  assert.throws(() => preparePlayRoute(dir), /ENOENT/);
  assert.equal(existsSync(join(dir, 'play/index.html')), false);
});
