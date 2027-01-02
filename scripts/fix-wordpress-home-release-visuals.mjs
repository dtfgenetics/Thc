import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { verifyHomeSalesHold } from './verify-home-release-artwork.mjs';

const siteUrl = (() => {
  const url = new URL(process.env.WP_SITE_URL || 'https://dtfseeds.com');
  if (url.protocol !== 'https:' || !['dtfseeds.com','www.dtfseeds.com'].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('WP_SITE_URL must be the canonical DTFSeeds HTTPS origin');
  }
  return url.origin;
})();
const username = process.env.WP_API_USERNAME || '';
const password = process.env.WP_API_PASSWORD || '';
const apply = String(process.env.APPLY_HOME_RELEASE_VISUALS || '').toLowerCase() === 'true';
const backupRoot = process.env.BACKUP_ROOT || '';

if (!username || !password) throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');

const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const stamp = new Date().toISOString().replace(/[-:.]/g, '');
// Unpredictable, owner-only directory (mkdtemp, 0700) avoids insecure shared-/tmp writes.
const backupDir = backupRoot
  ? join(backupRoot, stamp)
  : await mkdtemp(join(tmpdir(), 'dtf-home-release-visuals-'));
if (backupRoot) await mkdir(backupDir, { recursive: true, mode: 0o700 });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rendered = (value) => typeof value === 'string' ? value : (value?.raw || value?.rendered || '');

async function request(path, options = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await fetch(`${siteUrl}${path}`, {
        ...options,
        headers: {
          Authorization: auth,
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {})
        },
        redirect: 'error',
        signal: AbortSignal.timeout(60_000)
      });
      const text = await response.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = text; }
      if ((response.status >= 500 || response.status === 429) && attempt < 5) {
        await sleep(attempt * 1500);
        continue;
      }
      if (!response.ok) throw new Error(`${options.method || 'GET'} ${path} failed (${response.status}): ${typeof body === 'string' ? body.slice(0, 700) : JSON.stringify(body).slice(0, 700)}`);
      return body;
    } catch (error) {
      lastError = error;
      if (attempt < 5) await sleep(attempt * 1500);
    }
  }
  throw lastError;
}

// The old release artwork writer is now a read-only sales-hold guard.
// No request below mutates WordPress or restores a release grid.
const pages = await request('/wp-json/wp/v2/pages?slug=home&context=edit&per_page=10');
if (!Array.isArray(pages) || pages.length !== 1) throw new Error('Expected exactly one Home page');
const home = pages[0];
const result = verifyHomeSalesHold(rendered(home.content));
if (!result.ok) throw new Error('Stored Home must satisfy the THC Lab sales-hold contract before final verification');
const report = { apply, pageId: home.id, mutation: false, mode: 'sales-hold-guard', ...result };
await writeFile(join(backupDir, 'home-release-visuals-report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
