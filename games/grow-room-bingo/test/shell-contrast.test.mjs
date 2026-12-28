import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = 'site/public-route-patch/games/grow-room-bingo';
const html = fs.readFileSync(`${root}/index.html`, 'utf8');
const shared = fs.readFileSync('site/public-route-patch/games/dtf-route.css', 'utf8');
const css = fs.readFileSync(`${root}/bingo.css`, 'utf8');
const binaries = [process.env.CHROME_BIN, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].filter(Boolean);
const browser = binaries.find((binary) => spawnSync(binary, ['--version'], { encoding: 'utf8' }).status === 0);
assert.ok(browser, 'Install Chromium or set CHROME_BIN to run the rendered Bingo shell contrast regression');

// Recreate the dark body text inherited from the live site's injected shell,
// even when that site rule appears after the game's stylesheets. Test actual
// computed colors rather than relying only on a CSS source substring.
const fixture = html
  .replace('<link rel="stylesheet" href="/games/dtf-route.css">', `<style>${shared}</style>`)
  .replace('<link rel="stylesheet" href="./bingo.css">', `<style>${css}</style><style>body { color: rgb(16, 43, 26) !important; }</style>`)
  .replace(/<script src="\.\/(app|keyboard-nav)\.js" defer><\/script>/g, '')
  .replace('</body>', `<pre id="contrast-result"></pre><script>
    const results = [];
    for (const mode of ['grow-room', 'bongwater', 'mixed']) {
      document.documentElement.dataset.mode = mode;
      results.push({ mode, title: getComputedStyle(document.querySelector('#title')).color, count: getComputedStyle(document.querySelector('#marked')).color });
    }
    document.querySelector('#contrast-result').textContent = JSON.stringify(results);
  </script></body>`);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-contrast-'));
try {
  const file = path.join(temp, 'fixture.html');
  fs.writeFileSync(file, fixture);
  const run = spawnSync(browser, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(run.status, 0, `Browser failed: ${run.error?.message || run.stderr}`);
  const match = run.stdout.match(/<pre id="contrast-result">([^<]+)<\/pre>/);
  assert.ok(match, 'Rendered browser result missing');
  const results = JSON.parse(match[1]);
  assert.equal(results.length, 3);
  for (const result of results) {
    assert.equal(result.title, 'rgb(244, 242, 232)', `${result.mode}: title must retain the game's light foreground against the dark hero`);
    assert.equal(result.count, 'rgb(240, 216, 135)', `${result.mode}: status count must retain the shared light-gold foreground`);
  }
  console.log('Bingo shell foreground remains readable across all three modes when the host page sets dark body text.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
