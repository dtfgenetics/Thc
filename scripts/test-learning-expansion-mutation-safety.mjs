import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

// Exercise the actual request helper without credentials or live WordPress.
const source = await readFile(new URL('./publish-wordpress-learning-center-expansion-v1.mjs', import.meta.url), 'utf8');
const start = source.indexOf('async function request(');
const end = source.indexOf('\nfunction extract(', start);
assert.ok(start >= 0 && end > start);
const calls = [];
let responses = [];
const request = runInNewContext(source.slice(start, end) + '\nrequest', {
  siteUrl: 'https://example.invalid',
  headers: {},
  requestAttempts: 3,
  requestTimeoutMs: 5000,
  AbortSignal,
  retryableStatus: new Set([408, 425, 429, 500, 502, 503, 504]),
  makeHttpError(message, status, body) { return Object.assign(new Error(message), { status, body }); },
  sleep: async () => {},
  console: { warn() {} },
  fetch: async (url, options) => {
    calls.push({ url, options });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return { ok: response === 200, status: response, text: async () => '{}' };
  }
});
for (const method of ['POST', 'post', 'PUT', 'PATCH', 'DELETE']) {
  for (const failure of [503, new Error('redirect rejected')]) {
    calls.length = 0;
    responses = [failure, 200];
    await assert.rejects(request('/page', { method }));
    assert.equal(calls.length, 1, method + ' must not retry');
    assert.equal(calls[0].options.redirect, 'error');
  }
}
for (const method of ['GET', 'get', 'HEAD']) {
  calls.length = 0;
  responses = [503, 200];
  await request('/page', { method });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.redirect, 'follow');
}
console.log('Learning publisher mutation safety: PASS');
