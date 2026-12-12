// Network is stubbed before the generated launcher is evaluated. Unknown
// requests fail the test instead of reaching WordPress.
import { appendFileSync } from 'node:fs';

let uploaded = 0;
let state = null;
const scenario = process.env.ATLAS_FIXTURE_CASE;
const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'Content-Type': 'application/json' },
});
const log = action => appendFileSync(process.env.ATLAS_FIXTURE_LOG, action + '\n');

globalThis.fetch = async (url, options) => {
  const { origin, pathname } = new URL(url);
  if (origin !== 'https://dtfseeds.com' || options.redirect !== 'error') throw new Error('Unsafe fixture request');
  const body = options.body ? JSON.parse(options.body) : {};
  if (pathname === '/wp-json/code-snippets/v1/snippets/schema') return json({ schema: true });
  if (pathname === '/wp-json/code-snippets/v1/snippets' && options.method === 'POST') {
    log('create-snippet');
    if (!/^DTF Atlas Runtime V2 [a-f0-9]{24}$/.test(body.name) ||
        !body.code.includes('dtfseeds-atlas-runtime-patch-transaction') ||
        !body.code.includes('Atlas transaction does not match its exact archive')) {
      throw new Error('Launcher must use the exact scoped Atlas bridge');
    }
    return json({ id: 42 });
  }
  if (pathname === '/wp-json/code-snippets/v1/snippets/42/activate') return json({ ok: true });
  if (pathname === '/wp-json/code-snippets/v1/snippets/42/deactivate') return json({ ok: true });
  if (pathname === '/wp-json/code-snippets/v1/snippets/42' && options.method === 'DELETE') {
    log('delete-snippet');
    return json({ ok: true });
  }
  if (/^\/wp-json\/dtf-suite\/v2-[a-f0-9]{24}\/state\//.test(pathname)) {
    return scenario === 'unknown-state' ? json({ code: 'rest_no_route' }, 404) : json({ status: state, applied: state === 'deployed' ? [1] : [] });
  }
  const action = pathname.match(/^\/wp-json\/dtf-suite\/v2-[a-f0-9]{24}\/(init|chunk|commit|rollback|finalize|abort)$/)?.[1];
  if (!action) throw new Error('Unexpected request path in offline fixture: ' + pathname);
  log(action);
  if (action === 'init') state = 'uploading';
  if (action === 'chunk') {
    uploaded += Buffer.from(body.data_b64, 'base64').length;
    return json({ ok: true, uploaded_bytes: uploaded });
  }
  if (action === 'commit') state = 'deployed';
  if (action === 'rollback') state = 'rolled_back';
  if (action === 'finalize') {
    if (scenario === 'unknown-finalization') return json({ code: 'dtf_finalize_state' }, 409);
    log('discard-backup');
    state = 'finalized';
  }
  return json({ ok: true, status: state });
};
