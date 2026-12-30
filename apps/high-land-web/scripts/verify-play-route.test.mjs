import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyPlayRoutes } from './verify-play-route.mjs';
const origin = 'https://example.test';
const root = '/games/high-land/';
const asset = root + 'assets/index-a1.js';
const html = `<title>High Land: The Sweet Escape</title><div id="root"></div><a href="${root}play/">Play</a><script type="module" src="${asset}"></script>`;
const document = (body = html, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });
function fetcher(overrides = {}) {
  return async (url, options) => {
    assert.equal(options.redirect, 'manual');
    assert.equal(url.origin, origin);
    if (url.pathname in overrides) return overrides[url.pathname]();
    if (url.pathname === asset) return new Response('export {};', { headers: { 'content-type': 'application/javascript' } });
    return document();
  };
}
test('loads both entry points and the shared executable module', async () => {
  await verifyPlayRoutes(origin, fetcher());
});
test('rejects a generic hub at play even with HTTP 200', async () => {
  await assert.rejects(verifyPlayRoutes(origin, fetcher({ [root + 'play/']: () => document('<title>DTF Game Hub</title>') })), /Invalid High Land route/);
});
test('rejects a redirect, missing root link, and distinct build', async () => {
  await assert.rejects(verifyPlayRoutes(origin, fetcher({ [root + 'play/']: () => document('', 302) })), /Invalid High Land route/);
  await assert.rejects(verifyPlayRoutes(origin, fetcher({ [root]: () => document(html.replace(root + 'play/', root)) })), /Invalid High Land route/);
  await assert.rejects(verifyPlayRoutes(origin, fetcher({ [root + 'play/']: () => document(html.replace('index-a1.js', 'index-a2.js')) })), /different bundles/);
});
test('rejects HTTP 200 HTML posing as the runtime module', async () => {
  await assert.rejects(verifyPlayRoutes(origin, fetcher({ [asset]: () => document() })), /not JavaScript/);
});
