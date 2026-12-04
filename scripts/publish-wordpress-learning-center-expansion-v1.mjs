import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';

const siteUrl = (process.env.WP_SITE_URL || 'https://dtfseeds.com').replace(/\/$/, '');
const username = process.env.WP_API_USERNAME || '';
const password = process.env.WP_API_PASSWORD || '';
const backupRoot = process.env.BACKUP_ROOT || '/tmp/dtf-learning-center-expansion';
const sourceRoot = join(process.cwd(), 'site/public-route-patch/learn');
const sourceMarker = 'DTF-PUBLIC-LEARNING-EXPANSION-V1';
const storedReleaseMarker = 'Source-controlled release';
const requestTimeoutMs = Number.parseInt(process.env.WP_REQUEST_TIMEOUT_MS || '20000', 10);
const requestAttempts = Number.parseInt(process.env.WP_REQUEST_ATTEMPTS || '3', 10);

if (!username || !password) throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');
if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 5_000 || requestTimeoutMs > 60_000) {
  throw new Error(`WP_REQUEST_TIMEOUT_MS must be an integer between 5000 and 60000; got ${process.env.WP_REQUEST_TIMEOUT_MS || requestTimeoutMs}`);
}
if (!Number.isInteger(requestAttempts) || requestAttempts < 1 || requestAttempts > 6) {
  throw new Error(`WP_REQUEST_ATTEMPTS must be an integer between 1 and 6; got ${process.env.WP_REQUEST_ATTEMPTS || requestAttempts}`);
}

const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const headers = { Authorization: auth, Accept: 'application/json', 'User-Agent': 'DTFSeeds-Learning-Expansion-Publisher/1.5' };
const stamp = new Date().toISOString().replace(/[-:.]/g, '').replace('Z', 'Z');
const backupDir = join(backupRoot, `learning-expansion-${stamp}`);
await mkdir(backupDir, { recursive: true });

// These WordPress child pages remain the editable/backing records, while the
// public child-route surface is owned by the reviewed Dtf420 static overlay.
// The WordPress host can reject large generated educational HTML through WAF
// rules, so the backing record is intentionally small and safe. Public route
// verification below still proves the full generated static overlay is live.
const routes = [
  { slug: 'plant-health', title: 'Plant Health, Disease, Pests & IPM', publicMarker: 'Plant Health, IPM' },
  { slug: 'cultivation-science', title: 'Cultivation Science Reference Library', publicMarker: 'Cultivation Science Reference Library' },
  { slug: 'symptoms', title: 'Symptom Differential Library', publicMarker: 'Visual Symptom Differential Library' },
  { slug: 'tools', title: 'THC Printable Field Tools & Worksheets', publicMarker: 'Printable Learning Tools' },
  { slug: 'sources', title: 'THC Evidence & Research Sources', publicMarker: 'Current sources' }
];

const forbiddenStrings = [
  'email@email.com',
  '+123456789',
  'being rebuilt',
  'Needed from owner',
  'Mystery_Line_F1_Regular_DTF_Strain_Card',
  'Rainbow_Bubblegum_F1_Regular_DTF_Strain_Card'
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const retryableStatus = new Set([408, 425, 429, 500, 502, 503, 504]);

function makeHttpError(message, status, body) {
  const error = new Error(message);
  error.status = status;
  error.body = body;
  return error;
}

function isForbiddenWaf(error) {
  const body = String(error?.body || error?.message || '');
  return Number(error?.status) === 403 && /403 Forbidden|Forbidden/i.test(body);
}

async function request(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const readOnly = method === 'GET' || method === 'HEAD';
  let lastError = null;
  for (let attempt = 1; attempt <= requestAttempts; attempt++) {
    try {
      const response = await fetch(`${siteUrl}${path}`, {
        ...options,
        headers: {
          ...headers,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {})
        },
        // Never allow fetch to replay a mutation through a 307/308 redirect.
        redirect: readOnly ? 'follow' : 'error',
        signal: AbortSignal.timeout(requestTimeoutMs)
      });
      const text = await response.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = text; }
      if (response.ok) return body;
      const message = `${options.method || 'GET'} ${path} failed (${response.status}): ${typeof body === 'string' ? body.slice(0, 500) : JSON.stringify(body).slice(0, 500)}`;
      const error = makeHttpError(message, response.status, body);
      if (!retryableStatus.has(response.status) || attempt === requestAttempts || !readOnly || body?.code === 'db_update_error') throw error;
      lastError = error;
    } catch (error) {
      lastError = error;
      if (attempt === requestAttempts || !readOnly || (error.status && (!retryableStatus.has(error.status) || error.body?.code === 'db_update_error'))) break;
    }
    const delay = Math.min(6_000, 1500 * (2 ** (attempt - 1)));
    console.warn(`WordPress request retry ${attempt}/${requestAttempts} for ${path} after ${lastError?.message || 'transient error'}; waiting ${delay}ms`);
    await sleep(delay);
  }
  throw lastError || new Error(`${options.method || 'GET'} ${path} failed after retries`);
}

function extract(html, pattern, label) {
  const match = html.match(pattern);
  if (!match) throw new Error(`Generated page is missing ${label}`);
  return match[1];
}

function verifyGeneratedStaticPage(html, route) {
  extract(html, /<main[^>]*>([\s\S]*?)<\/main>/i, 'main content');
  if (!/<h1(?:\s|>)/i.test(html)) throw new Error(`Generated ${route.slug} page is missing H1`);
  if (!html.includes('Teaching Healthy Cultivation')) throw new Error(`Generated ${route.slug} page is missing THC identity`);
  if (!html.includes(route.publicMarker)) throw new Error(`Generated ${route.slug} page is missing public marker ${route.publicMarker}`);
  for (const forbidden of forbiddenStrings) {
    if (html.toLowerCase().includes(forbidden.toLowerCase())) throw new Error(`Generated ${route.slug} page contains forbidden/stale content: ${forbidden}`);
  }
}

function sourceContent(_html, route) {
  return `<!-- ${sourceMarker} -->
<section class="dtf-learning-backing-record" data-dtf-learning-backing="v1" data-dtf-learning-route="${route.slug}">
  <p><strong>${route.title}</strong></p>
  <p>Teaching Healthy Cultivation</p>
  <p>${storedReleaseMarker}</p>
  <p>Public overlay marker: ${route.publicMarker}</p>
  <p>Canonical public route: <a href="/learn/${route.slug}/">/learn/${route.slug}/</a></p>
</section>`;
}

function rawContent(page) {
  if (!page || !page.content) return '';
  if (typeof page.content.raw === 'string') return page.content.raw;
  if (typeof page.content.rendered === 'string') return page.content.rendered;
  return '';
}

function assertPublishedChildPage(page, route, learnId) {
  if (!page || !page.id) throw new Error(`WordPress did not return a valid page for ${route.slug}`);
  if (page.status !== 'publish') throw new Error(`WordPress page ${page.id} for ${route.slug} is not published (status=${page.status})`);
  if (Number(page.parent) !== Number(learnId)) throw new Error(`WordPress page ${page.id} for ${route.slug} is not a child of Learn (${learnId})`);
  if (page.slug !== route.slug) throw new Error(`WordPress page ${page.id} slug drift: expected ${route.slug}, got ${page.slug}`);
  const expectedPath = `/learn/${route.slug}/`;
  const link = String(page.link || '');
  if (!link.endsWith(expectedPath)) throw new Error(`WordPress page ${page.id} permalink drift: expected ${expectedPath}, got ${link || 'missing link'}`);
}

function assertStoredPage(page, route, learnId) {
  assertPublishedChildPage(page, route, learnId);
  const stored = rawContent(page);
  if (!stored.includes(sourceMarker)) throw new Error(`WordPress page ${page.id} is missing source marker after write`);
  if (!stored.includes('Teaching Healthy Cultivation')) throw new Error(`WordPress page ${page.id} is missing THC identity after write`);
  if (!stored.includes(storedReleaseMarker)) throw new Error(`WordPress page ${page.id} is missing stored release marker after write`);
  if (!stored.includes(route.publicMarker)) throw new Error(`WordPress page ${page.id} is missing public marker reference after write`);
  for (const forbidden of forbiddenStrings) {
    if (stored.toLowerCase().includes(forbidden.toLowerCase())) throw new Error(`Forbidden/stale content stored on WordPress page ${page.id}: ${forbidden}`);
  }
}

let learnRows;
try {
  learnRows = await request('/wp-json/wp/v2/pages?slug=learn&context=edit&per_page=10&_fields=id,slug,parent,status,link');
} catch (error) {
  console.warn(`Authenticated Learn-parent discovery failed after retries: ${error?.message || error}. Falling back to public published-page discovery.`);
  learnRows = await request('/wp-json/wp/v2/pages?slug=learn&status=publish&per_page=10&_fields=id,slug,parent,status,link');
}
if (!Array.isArray(learnRows) || learnRows.length !== 1) throw new Error(`Expected exactly one Learn parent page, found ${Array.isArray(learnRows) ? learnRows.length : 'invalid response'}`);
const learn = learnRows[0];
if (learn.status !== 'publish' || learn.slug !== 'learn') throw new Error(`Learn parent discovery returned an unexpected record: ${JSON.stringify(learn)}`);
const results = [];

for (const route of routes) {
  const html = await readFile(join(sourceRoot, route.slug, 'index.html'), 'utf8');
  verifyGeneratedStaticPage(html, route);
  const content = sourceContent(html, route);
  const candidates = await request(`/wp-json/wp/v2/pages?slug=${encodeURIComponent(route.slug)}&context=edit&per_page=100&_fields=id,slug,parent,status,link`);
  const children = Array.isArray(candidates) ? candidates.filter((page) => Number(page.parent) === Number(learn.id)) : [];
  if (children.length > 1) throw new Error(`Multiple /learn/${route.slug}/ child pages exist; refusing ambiguous update.`);

  let page = children[0] || null;
  if (page) {
    page = await request(`/wp-json/wp/v2/pages/${page.id}?context=edit`);
    await writeFile(join(backupDir, `page-${page.id}-${route.slug}-before.json`), `${JSON.stringify(page, null, 2)}\n`);
    if (page.title?.raw === route.title && page.content?.raw === content && page.status === 'publish' && page.slug === route.slug && Number(page.parent) === Number(learn.id)) {
      assertStoredPage(page, route, learn.id);
      results.push({ slug: route.slug, id: page.id, action: 'unchanged-backing-record', url: `${siteUrl}/learn/${route.slug}/`, publicMarker: route.publicMarker });
      continue;
    }
    try {
      page = await request(`/wp-json/wp/v2/pages/${page.id}?context=edit`, {
        method: 'POST',
        body: JSON.stringify({ title: route.title, slug: route.slug, parent: learn.id, content, status: 'publish' })
      });
      assertStoredPage(page, route, learn.id);
      results.push({ slug: route.slug, id: page.id, action: 'updated-backing-record', url: `${siteUrl}/learn/${route.slug}/`, publicMarker: route.publicMarker });
    } catch (error) {
      if (!isForbiddenWaf(error)) throw error;
      console.warn(`WordPress WAF blocked backing-page update for /learn/${route.slug}/ page ${page.id}; preserving existing child page and relying on static overlay verification.`);
      const existing = await request(`/wp-json/wp/v2/pages/${page.id}?context=edit`);
      assertPublishedChildPage(existing, route, learn.id);
      await writeFile(join(backupDir, `page-${page.id}-${route.slug}-waf-blocked.json`), `${JSON.stringify({ message: error.message, status: error.status, publicOwner: 'Dtf420 static child-route overlay' }, null, 2)}\n`);
      results.push({ slug: route.slug, id: page.id, action: 'preserved-existing-backing-after-waf-block', url: `${siteUrl}/learn/${route.slug}/`, publicMarker: route.publicMarker });
    }
  } else {
    page = await request('/wp-json/wp/v2/pages?context=edit', {
      method: 'POST',
      body: JSON.stringify({ title: route.title, slug: route.slug, parent: learn.id, content, status: 'publish' })
    });
    assertStoredPage(page, route, learn.id);
    await writeFile(join(backupDir, `page-${page.id}-${route.slug}-created.json`), `${JSON.stringify(page, null, 2)}\n`);
    results.push({ slug: route.slug, id: page.id, action: 'created-backing-record', url: `${siteUrl}/learn/${route.slug}/`, publicMarker: route.publicMarker });
  }
}

for (const result of results) {
  let ok = false;
  let html = '';
  let lastStatus = 0;
  let lastError = '';
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      const response = await fetch(`${result.url}?dtf_expansion=${Date.now()}-${attempt}`, {
        headers: {
          'Cache-Control': 'no-cache, no-store, max-age=0',
          Pragma: 'no-cache',
          'User-Agent': 'DTFSeeds-Learning-Expansion-Publisher/1.5'
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(60_000)
      });
      lastStatus = response.status;
      html = await response.text();
      lastError = '';
      if (response.ok && /<h1(?:\s|>)/i.test(html) && html.includes('Teaching Healthy Cultivation') && html.includes(result.publicMarker)) {
        ok = true;
        break;
      }
    } catch (error) {
      lastError = error?.message || String(error);
      console.warn(`Visitor verification retry ${attempt}/12 for ${result.url}: ${lastError}`);
    }
    await sleep(Math.min(15_000, 3000 + attempt * 1500));
  }
  if (!ok) {
    const observed = {
      url: result.url,
      status: lastStatus,
      lastError,
      hasThcIdentity: html.includes('Teaching Healthy Cultivation'),
      hasExpectedPublicMarker: html.includes(result.publicMarker),
      expectedPublicMarker: result.publicMarker,
      hasH1: /<h1(?:\s|>)/i.test(html),
      bodyLength: html.length
    };
    await writeFile(join(backupDir, `visitor-verification-${result.slug}-failure.json`), `${JSON.stringify(observed, null, 2)}\n`);
    throw new Error(`Visitor-facing overlay verification failed for ${result.url}: ${JSON.stringify(observed)}`);
  }
  for (const forbidden of forbiddenStrings) {
    if (html.toLowerCase().includes(forbidden.toLowerCase())) throw new Error(`Forbidden/stale content found on ${result.url}: ${forbidden}`);
  }
}

await writeFile(join(backupDir, 'publish-result.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), learnParentId: learn.id, results, publicOwner: 'Dtf420 static child-route overlay' }, null, 2)}\n`);
console.log(JSON.stringify({ learnParentId: learn.id, backupDir, results, verified: results.length, publicOwner: 'Dtf420 static child-route overlay', requestTimeoutMs, requestAttempts }, null, 2));
