import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { isHighLandPlayableDocument } from '../../../scripts/game-route-identity.mjs';

const root = '/games/high-land/';
export async function verifyPlayRoutes(origin, fetcher = fetch) {
  const base = new URL(origin);
  const opts = { redirect: 'manual', headers: { 'cache-control': 'no-cache, no-store' } };
  let rootBundle;
  for (const route of [root, root + 'play/']) {
    const url = new URL(route, base);
    const page = await fetcher(url, opts);
    const html = await page.text();
    if (!page.ok || !/text\/html/i.test(page.headers.get('content-type') || '') ||
        !isHighLandPlayableDocument(html) ||
        (route === root && !html.includes('href="/games/high-land/play/"'))) {
      throw new Error(`Invalid High Land route: ${route} (HTTP ${page.status})`);
    }
    const src = html.match(/<script\b(?=[^>]*\btype=["']module["'])(?=[^>]*\bsrc=["']([^"']+)["'])[^>]*>/i)?.[1];
    const bundle = new URL(src, url);
    if (bundle.origin !== base.origin || !bundle.pathname.startsWith(root + 'assets/')) {
      throw new Error(`Unexpected High Land bundle: ${bundle.pathname}`);
    }
    if (rootBundle && rootBundle !== bundle.href) throw new Error('High Land routes resolve different bundles');
    rootBundle = bundle.href;
  }
  const js = await fetcher(new URL(rootBundle), opts);
  if (!js.ok || !/(?:java|ecma)script/i.test(js.headers.get('content-type') || '') || !(await js.text()).trim()) {
    throw new Error('High Land module is missing, empty, or not JavaScript');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await verifyPlayRoutes(process.env.DTF_SITE_URL || 'https://dtfseeds.com',
    (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }));
  console.log('Verified both High Land routes and their shared runtime module.');
}
