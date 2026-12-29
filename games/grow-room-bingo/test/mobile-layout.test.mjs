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
const prompts = JSON.parse(fs.readFileSync('games/grow-room-bingo/data/prompts.json', 'utf8')).prompts;
const binaries = [process.env.CHROME_BIN, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].filter(Boolean);
const browser = binaries.find((binary) => spawnSync(binary, ['--version'], { encoding: 'utf8' }).status === 0);
assert.ok(browser, 'Install Chromium or set CHROME_BIN to run the rendered Bingo mobile layout regression');
const fixture = html
  .replace('<link rel="stylesheet" href="/games/dtf-route.css">', `<style>${shared}</style>`)
  .replace('<link rel="stylesheet" href="./bingo.css">', `<style>${css}</style>`)
  .replace(/<script src="\.\/(app|keyboard-nav)\.js" defer><\/script>/g, '');

// Chromium's outer headless window has a 500px minimum. A same-origin srcdoc
// frame provides the exact mobile viewport widths while still rendering the
// real page and styles in a browser. Check every canonical prompt in each mode.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'bingo-mobile-layout-'));
try {
  for (const width of [320, 390, 430, 680]) {
    const outer = `<!doctype html><meta charset="utf-8"><pre id="layout-result">pending</pre><script>
      const frame = document.createElement('iframe');
      frame.style.cssText = 'width:${width}px;height:10000px;border:0';
      frame.onload = () => {
        const doc = frame.contentDocument;
        const board = doc.querySelector('#board');
        const prompts = ${JSON.stringify(prompts)};
        board.replaceChildren(...prompts.map(item => {
          const cell = doc.createElement('button'); cell.className = 'cell'; cell.textContent = item.text; return cell;
        }));
        const results = [];
        for (const mode of ['grow-room', 'bongwater', 'mixed']) {
          doc.documentElement.dataset.mode = mode;
          const clipped = [...board.querySelectorAll('.cell')].filter(cell => cell.scrollWidth > cell.clientWidth || cell.scrollHeight > cell.clientHeight).map(cell => cell.textContent);
          const [plain, marked, line, free] = board.querySelectorAll('.cell');
          marked.setAttribute('aria-pressed', 'true');
          line.setAttribute('aria-pressed', 'true');
          line.classList.add('line');
          free.classList.add('free');
          const background = cell => frame.contentWindow.getComputedStyle(cell).backgroundImage;
          const stateBackgrounds = [plain, marked, line, free].map(background);
          marked.removeAttribute('aria-pressed');
          line.removeAttribute('aria-pressed');
          line.classList.remove('line');
          free.classList.remove('free');
          results.push({mode, clipped, stateBackgrounds, overflow: doc.documentElement.scrollWidth > frame.contentWindow.innerWidth});
        }
        document.querySelector('#layout-result').textContent = JSON.stringify(results);
      };
      frame.srcdoc = ${JSON.stringify(fixture).replace(/<\/script/gi, '<\\/script')};
      document.body.append(frame);
    </script>`;
    const file = path.join(temp, `viewport-${width}.html`);
    fs.writeFileSync(file, outer);
    const run = spawnSync(browser, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--virtual-time-budget=3000', '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    assert.equal(run.status, 0, `Browser failed: ${run.error?.message || run.stderr}`);
    const match = run.stdout.match(/<pre id="layout-result">([^<]+)<\/pre>/);
    assert.ok(match && match[1] !== 'pending', `${width}px: rendered frame result missing`);
    const results = JSON.parse(match[1]);
    assert.equal(results.length, 3);
    for (const result of results) {
      assert.deepEqual(result.clipped, [], `${width}px ${result.mode}: prompt text must fit inside its cell`);
      assert.equal(result.overflow, false, `${width}px ${result.mode}: the game must fit the viewport width`);
      for (const [index, name] of ['marked', 'winning line', 'free space'].entries()) {
        assert.notEqual(result.stateBackgrounds[index + 1], result.stateBackgrounds[0], `${width}px ${result.mode}: ${name} must remain visually distinct from an unmarked cell`);
      }
    }
  }
  console.log('All Bingo prompts fit without clipping or horizontal page overflow at 320, 390, 430, and 680px in all three modes.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
