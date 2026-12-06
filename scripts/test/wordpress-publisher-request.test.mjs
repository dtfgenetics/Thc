import assert from 'node:assert/strict';
import test from 'node:test';
import { isUnchangedPublishedPage, updateOwnedLayer, wordpressPublisherRequest } from '../lib/wordpress-publisher-request.mjs';

function makeRequest(responses) {
  let calls = 0;
  const waits = [];
  const request = wordpressPublisherRequest({
    site: 'https://example.invalid',
    headers: { Accept: 'application/json' },
    sleep: async delay => { waits.push(delay); },
    fetchImpl: async (_url, options) => {
      const value = responses[calls++];
      assert.equal(options.headers.Accept, 'application/json');
      if (value instanceof Error) throw value;
      return new Response(JSON.stringify(value?.body ?? {}), { status: value?.status ?? 200 });
    }
  });
  return { request, waits, count: () => calls };
}

test('database write denial is never replayed', async () => {
  const f = makeRequest([{ status: 500, body: { code: 'db_update_error' } }]);
  await assert.rejects(f.request('/pages/977', { method: 'POST', body: '{}' }), /500.*db_update_error/);
  assert.equal(f.count(), 1);
  assert.deepEqual(f.waits, []);
});

test('write throttling or transport loss never triggers another mutation', async () => {
  for (const response of [{ status: 429 }, new Error('connection dropped')]) {
    const f = makeRequest([response]);
    await assert.rejects(f.request('/pages/881', { method: 'post' }), /429|connection dropped/);
    assert.equal(f.count(), 1);
    assert.deepEqual(f.waits, []);
  }
});

test('transient reads still recover, permanent HTTP errors do not retry', async () => {
  const f = makeRequest([new Error('timed out'), { status: 503 }, { body: { id: 1032 } }]);
  assert.deepEqual(await f.request('/pages/1032'), { id: 1032 });
  assert.deepEqual(f.waits, [1500, 3000]);
  const denied = makeRequest([{ status: 403 }]);
  await assert.rejects(denied.request('/private'), /403/);
  assert.equal(denied.count(), 1);
});

test('skip a write only for byte-identical raw HTML already published', () => {
  const page = { status: 'publish', content: { raw: '<p>same</p>', rendered: 'filtered' } };
  assert.equal(isUnchangedPublishedPage(page, '<p>same</p>'), true);
  assert.equal(isUnchangedPublishedPage(page, 'filtered'), false);
  assert.equal(isUnchangedPublishedPage({ ...page, status: 'draft' }, page.content.raw), false);
  assert.equal(isUnchangedPublishedPage({ status: 'publish', content: { rendered: 'filtered' } }, 'filtered'), false);
});

test('refresh owned style and markup in place without moving another publisher’s CSS', () => {
  const source = '<style id="other">x</style>\n<style id="own">old</style>\n<section>hero</section>\n<!-- begin -->old<!-- end -->\n<footer>unchanged</footer>';
  const style = /<style id="own">[\s\S]*?<\/style>/g;
  const block = /<!-- begin -->[\s\S]*?<!-- end -->/g;
  const fallback = () => assert.fail('a single complete existing layer should update in place');
  const apply = input => updateOwnedLayer(input, style, block, '<style id="own">new</style>', '<!-- begin -->new<!-- end -->', fallback);
  const updated = apply(source);
  assert.equal(updated, source.replaceAll('old', 'new'));
  assert.equal(apply(updated), updated);
  assert.equal(updateOwnedLayer('<section>hero</section>', style, block, '', '', () => 'rebuilt'), 'rebuilt');
});

// Redirects can replay POST/PATCH bodies even with a single application-level attempt.
test('mutations reject redirects while read requests may follow them', async () => {
  const policies = [];
  const request = wordpressPublisherRequest({
    site: 'https://example.invalid', headers: {},
    sleep: async () => assert.fail('unexpected retry'),
    fetchImpl: async (_url, options) => {
      policies.push([options.method, options.redirect]);
      if (options.redirect === 'error') throw new Error('redirect disallowed');
      return new Response('{}', { status: 200 });
    }
  });
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
    await assert.rejects(request('/pages/1', { method, redirect: 'follow' }), /redirect disallowed/);
  }
  for (const method of ['GET', 'HEAD']) await request('/pages/1', { method });
  assert.deepEqual(policies, [['POST', 'error'], ['PATCH', 'error'], ['PUT', 'error'], ['DELETE', 'error'], ['GET', 'follow'], ['HEAD', 'follow']]);
});
