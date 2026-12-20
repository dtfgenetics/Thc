import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createCourse1WordPressRequest } from './course1-wordpress-request.mjs';

const path = '/wp-json/wp/v2/pages';
const ok = value => new Response(JSON.stringify(value));
const make = (...outcomes) => {
  const calls = [], sleeps = [];
  const wp = createCourse1WordPressRequest({
    site: 'https://example.test', authorization: 'Basic local-fixture',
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
  assert.match(file, /Check WordPress reachability before any writes[\s\S]*?curl[\s\S]*?Publish final Course 1 base page tree/);
});
