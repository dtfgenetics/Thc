import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createCourse1WordPressRequest } from './course1-wordpress-request.mjs';

const path = '/wp-json/wp/v2/pages';
const ok = value => new Response(JSON.stringify(value));
const make = (...outcomes) => {
  const calls = [], sleeps = [];
  const wp = createCourse1WordPressRequest({
    site: 'https://dtfseeds.com', authorization: 'Basic local-fixture',
    sleep: async ms => { sleeps.push(ms); },
    fetchImpl: async (url, options) => {
      const outcome = outcomes[calls.length];
      calls.push({ url, options });
      if (outcome instanceof Error) throw outcome;
      assert.ok(outcome, 'Unexpected replay');
      return outcome;
    },
  });
  return { wp, calls, sleeps };
};
for (const [label, error] of [
  ['timeout', new Error('transport timeout')],
  ['lost response body', { ok: true, text: async () => { throw new Error('socket closed'); } }],
  ['503', new Response('timeout', { status: 503 })],
  ['429', new Response('throttle', { status: 429 })],
  ['409', new Response('conflict', { status: 409 })],
  ['307', new Response(null, { status: 307, headers: { Location: 'https://example.test/other' } })],
  ['non-JSON receipt', new Response('<html>unexpected</html>')],
  ['missing page identity', ok({ status: 'published' })],
]) {
  test(`write is not replayed after ${label}`, async () => {
    const t = make(error, ok({ id: 41 }));
    await assert.rejects(t.wp(path, { method: 'POST', body: '{}' }), /write outcome unknown|do not replay|unconfirmed write receipt/);
    assert.equal(t.calls.length, 1);
    assert.equal(t.calls[0].options.redirect, 'manual');
    assert.deepEqual(t.sleeps, []);
  });
}

test('read retries transient failures without retrying authorization denial', async () => {
  const t = make(new Error('network'), new Response('busy', { status: 503 }), ok([{ id: 12 }]));
  assert.deepEqual(await t.wp(path), [{ id: 12 }]);
  assert.equal(t.calls.length, 3);
  assert.deepEqual(t.sleeps, [1200, 2400]);
  const denied = make(new Response('denied', { status: 403 }), ok([]));
  await assert.rejects(denied.wp(path), /HTTP 403/);
  assert.equal(denied.calls.length, 1);
});

test('write success returns the new page receipt', async () => {
  const t = make(ok({ id: 41 }));
  assert.deepEqual(await t.wp(path, { method: 'POST', body: '{}' }), { id: 41 });
  assert.equal(t.calls[0].options.headers.Authorization, 'Basic local-fixture');
});

test('protected workflow performs read-only preflight and invokes the base publisher once', async () => {
  const file = await readFile(new URL('../.github/workflows/wordpress-learning-hub-course1-production.yml', import.meta.url), 'utf8');
  const base = file.split('      - name: Publish final Course 1 base page tree\n')[1]?.split('      - name:')[0];
  assert.equal(base?.trim(), 'run: node scripts/publish-wordpress-learning-hub-course1-v2.mjs');
  assert.match(file, /environment: production/);
  const gate = file.indexOf('run: node scripts/check-course1-wordpress-transport.mjs --require-ready');
  const writer = file.indexOf('run: node scripts/publish-wordpress-learning-hub-course1-v2.mjs\n');
  assert.ok(gate >= 0 && writer > gate);
  assert.ok(file.includes('run: node scripts/check-course1-wordpress-transport.mjs'));
});

test('Course 1 client refuses non-canonical origin and non-page endpoints without a request', async () => {
  assert.throws(() => createCourse1WordPressRequest({ site: 'https://example.test' }), /canonical WordPress/);
  const t = make();
  await assert.rejects(t.wp('/wp-json/wp/v2/media'), /unsupported Course 1 WordPress endpoint/i);
  assert.equal(t.calls.length, 0);
});

test('visitor and public REST probes use bounded unauthenticated GETs and require expected responses', async () => {
  const { checkCourse1WordPressTransport } = await import('./check-course1-wordpress-transport.mjs');
  const replay = data => async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.Authorization, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    return url.endsWith('/learning-hub/') ? new Response('<html>Learning Hub</html>', { headers: { 'Content-Type': 'text/html' } }) : ok(data);
  };
  const pass = await checkCourse1WordPressTransport(replay([{ id: 42, slug: 'learn' }]));
  assert.equal(pass.ready, true);
  const reject = await checkCourse1WordPressTransport(replay([{ id: 42, slug: 'other' }]));
  assert.equal(reject.ready, false);
  assert.equal(reject.endpoints[1].reason, 'unexpected-rest-identity');
});

test('reported public availability failure does not get mistaken for a successful readiness probe', async () => {
  const { checkCourse1WordPressTransport } = await import('./check-course1-wordpress-transport.mjs');
  const failed = await checkCourse1WordPressTransport(async () => new Response(null, { status: 503 }));
  assert.equal(failed.ready, false);
  assert.deepEqual(failed.endpoints.map(r => r.status), [503, 503]);
});

test('update receipt must identify the exact requested page; mismatch is not replayed', async () => {
  const t = make(ok({ id: 42 }), ok({ id: 41 }));
  await assert.rejects(t.wp(path + '/41', { method: 'POST', body: '{}' }), /unconfirmed write receipt/);
  assert.equal(t.calls.length, 1);
  assert.deepEqual(t.sleeps, []);
});

test('update with matching page identity returns the receipt', async () => {
  const t = make(ok({ id: 41 }));
  assert.deepEqual(await t.wp(path + '/41', { method: 'POST', body: '{}' }), { id: 41 });
  assert.equal(t.calls.length, 1);
});

test('unsafe numeric target page identity is refused before any request', async () => {
  const t = make();
  await assert.rejects(t.wp(path + '/9007199254740993', { method: 'POST', body: '{}' }), /unsupported Course 1 WordPress page identity/i);
  assert.equal(t.calls.length, 0);
});
