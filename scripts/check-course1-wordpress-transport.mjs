import { pathToFileURL } from 'node:url';

export async function checkCourse1WordPressTransport(fetchImpl = fetch) {
  const visitor = 'https://dtfseeds.com/learn/learning-hub/';
  const rest = 'https://dtfseeds.com/wp-json/wp/v2/pages?slug=learn&per_page=1&_fields=id,slug';
  const check = async (name, url) => {
    const started = Date.now();
    const result = (details) => ({ name, elapsedMs: Date.now() - started, ...details });
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
        headers: { 'User-Agent': 'DTF-Course1-ReadOnly-Transport/1.0' },
      });
      if (response.status !== 200) {
        await response.body?.cancel();
        return result({ ready: false, status: response.status, reason: 'unexpected-http-status' });
      }
      if (name === 'visitor') {
        await response.body?.cancel();
        const ready = /^text\/html\b/i.test(response.headers.get('content-type') || '');
        return result({ ready, status: 200, reason: ready ? 'ok' : 'unexpected-content-type' });
      }
      const rows = await response.json();
      const ready = Array.isArray(rows) && rows.length === 1 && rows[0]?.slug === 'learn'
        && Number.isSafeInteger(rows[0]?.id) && rows[0].id > 0;
      return result({ ready, status: 200, reason: ready ? 'ok' : 'unexpected-rest-identity' });
    } catch (error) {
      const code = error?.cause?.code || error?.code || error?.name || 'UNKNOWN';
      return result({ ready: false, reason: 'fetch-or-response-error', code });
    }
  };
  const endpoints = await Promise.all([check('visitor', visitor), check('public-rest', rest)]);
  return { ready: endpoints.every(endpoint => endpoint.ready), endpoints };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await checkCourse1WordPressTransport();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ready && process.argv.includes('--require-ready')) process.exitCode = 1;
}
