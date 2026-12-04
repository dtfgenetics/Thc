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
    const status = typeof response === 'number' ? response : response.status;
    const body = typeof response === 'number' ? {} : response.body;
    return { ok: status === 200, status, text: async () => JSON.stringify(body) };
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
// A database refusal is not transient, even if a proxy reports a retryable status.
for (const method of ['GET', 'HEAD', 'POST']) {
  calls.length = 0;
  responses = [{ status: 503, body: { code: 'db_update_error' } }, 200];
  await assert.rejects(request('/page', { method }), error => error.body?.code === 'db_update_error');
  assert.equal(calls.length, 1, method + ' must stop on database refusal');
}
// Permanent HTTP failures must not consume the read retry budget.
for (const status of [400, 401, 403, 404]) {
  calls.length = 0;
  responses = [status, 200];
  await assert.rejects(request('/page', { method: 'GET' }), error => error.status === status);
  assert.equal(calls.length, 1);
}
console.log('Learning publisher mutation safety: PASS');
