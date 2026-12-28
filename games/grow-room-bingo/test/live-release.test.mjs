import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import http from 'node:http';

const root = 'site/public-route-patch/games/grow-room-bingo';
const files = Object.fromEntries(await Promise.all(['index.html', 'bingo.css', 'app.js', 'keyboard-nav.js'].map(async (name) => [name, await readFile(`${root}/${name}`)])));
let scenario = 'matching';
let transientRequests = 0;
const server = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.split('/').pop() || 'index.html';
  if (scenario === 'transient' && name === 'bingo.css' && transientRequests++ === 0) {
    response.writeHead(503).end('temporarily unavailable');
    return;
  }
  if (!files[name] || (scenario === 'missing' && name === 'keyboard-nav.js')) {
    response.writeHead(404).end('not found');
    return;
  }
  response.writeHead(200, { 'content-type': name === 'index.html' ? 'text/html; charset=utf-8' : 'text/plain' });
  response.end(scenario === 'stale' && name === 'bingo.css' ? 'outdated css' : files[name]);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
async function check() {
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['games/grow-room-bingo/scripts/check-live.mjs'], { env: { ...process.env, BINGO_LIVE_URL: `http://127.0.0.1:${address.port}/games/grow-room-bingo/` } });
    let text = '';
    child.stdout.on('data', (chunk) => { text += chunk; });
    child.stderr.on('data', (chunk) => { text += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, text }));
  });
}
try {
  let result = await check();
  assert.equal(result.code, 0, result.text);
  assert.match(result.text, /Bingo release check passed/);
  scenario = 'transient';
  result = await check();
  assert.equal(result.code, 0, result.text);
  assert.equal(transientRequests, 2);
  scenario = 'stale';
  result = await check();
  assert.equal(result.code, 1, result.text);
  assert.match(result.text, /FAIL bingo\.css: release mismatch/);
  scenario = 'missing';
  result = await check();
  assert.equal(result.code, 1, result.text);
  assert.match(result.text, /FAIL keyboard-nav\.js:.*HTTP 404/);
  console.log('Bingo live release checker rejects stale and missing assets and accepts matching assets.');
} finally {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
