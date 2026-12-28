import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const sourceRoot = new URL('../../../site/public-route-patch/games/grow-room-bingo/', import.meta.url);
const requested = new URL(process.env.BINGO_LIVE_URL || 'https://dtfseeds.com/games/grow-room-bingo/');
if (!requested.pathname.endsWith('/')) requested.pathname += '/';
const assets = ['bingo.css', 'app.js', 'keyboard-nav.js', 'favicon.svg'];
const errors = [];

async function request(url) {
  const fresh = new URL(url);
  fresh.searchParams.set('release_check', Date.now().toString(36));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(fresh, {
        signal: AbortSignal.timeout(10000),
        headers: { 'cache-control': 'no-cache, no-store, max-age=0', pragma: 'no-cache', 'user-agent': 'grow-room-bingo-release-check/1.0' }
      });
      if (!response.ok) {
        const error = new Error(`${fresh.pathname}: HTTP ${response.status}`);
        error.terminal = response.status < 500;
        throw error;
      }
      return { response, bytes: Buffer.from(await response.arrayBuffer()) };
    } catch (error) {
      if (error.terminal || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}
function digest(bytes) { return createHash('sha256').update(bytes).digest('hex'); }

try {
  const { response, bytes } = await request(requested);
  const html = bytes.toString('utf8');
  if (!(response.headers.get('content-type') || '').includes('text/html')) throw new Error('public route did not return HTML');
  for (const marker of ['Grow Room Bingo', ...assets]) {
    if (!html.includes(marker)) throw new Error(`public route is missing ${marker}`);
  }
  if (!html.includes('id="progress-title"') || !html.includes('aria-labelledby="progress-title"')) {
    throw new Error('public route is missing the accessible progress-bar label');
  }
  console.log(`PASS public Bingo route: ${response.url}`);
} catch (error) {
  errors.push(`public Bingo route: ${error.message}`);
}

for (const file of assets) {
  try {
    const local = await readFile(fileURLToPath(new URL(file, sourceRoot)));
    const { bytes } = await request(new URL(file, requested));
    const expected = digest(local);
    const actual = digest(bytes);
    if (actual !== expected) throw new Error(`release mismatch (live ${actual}, local ${expected})`);
    console.log(`PASS ${file}: live content matches the checked-out release`);
  } catch (error) {
    errors.push(`${file}: ${error.message}`);
  }
}

if (errors.length) {
  for (const error of errors) console.error(`FAIL ${error}`);
  process.exitCode = 1;
} else {
  console.log('Bingo release check passed: route markers, CSS, JavaScript, and favicon match this checkout.');
}
