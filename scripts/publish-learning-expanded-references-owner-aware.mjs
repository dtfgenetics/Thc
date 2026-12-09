import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';

const siteUrl = (process.env.WP_SITE_URL || 'https://dtfseeds.com').replace(/\/$/, '');
const username = process.env.WP_API_USERNAME || '';
const password = process.env.WP_API_PASSWORD || '';
const backupRoot = process.env.EXPANDED_REFERENCE_BACKUP_ROOT || '/tmp/dtf-learning-v4-final';
if (!username || !password) throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');

const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const headers = { Authorization: auth, Accept: 'application/json', 'User-Agent': 'DTFSeeds-Learning-Expanded-References/2.1' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(path, options = {}) {
  const method = options.method || 'GET';
  const attempts = method === 'GET' ? 3 : 1;
  const transient = new Set([408, 425, 429, 502, 503, 504]);
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response, text;
    try {
      response = await fetch(`${siteUrl}${path}`, {
        ...options,
        headers: { ...headers, ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
        redirect: 'error',
        signal: AbortSignal.timeout(30_000)
      });
      text = await response.text();
    } catch (error) {
      if (attempt === attempts) throw error;
      await sleep(900 * attempt);
      continue;
    }
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (response.ok) return body;
    if (!transient.has(response.status) || attempt === attempts) {
      throw new Error(`${method} ${path} failed (${response.status}): ${typeof body === 'string' ? body.slice(0, 700) : JSON.stringify(body).slice(0, 700)}`);
    }
    await sleep(900 * attempt);
  }
  throw new Error('Learning V4 request exhausted its attempt budget.');
}

function raw(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return value.raw || value.rendered || '';
  return '';
}

function stripMarked(content, start, end) {
  let next = String(content || '');
  for (;;) {
    const first = next.indexOf(start);
    if (first < 0) return next;
    const last = next.indexOf(end, first + start.length);
    if (last < 0) throw new Error(`Found ${start} without matching ${end}`);
    next = `${next.slice(0, first).trimEnd()}\n${next.slice(last + end.length).trimStart()}`;
  }
}

const routes = [
  ['/learn/plant-health/', 'Plant Health & IPM', 'Prevention, scouting, pest and disease references, and plant-health decision support.'],
  ['/learn/cultivation-science/', 'Cultivation Science', 'A deeper reference library spanning physiology, propagation, environment, nutrition, genetics, training, flowering, and post-harvest science.'],
  ['/learn/symptoms/', 'Symptom Differentials', 'Compare plausible causes before deciding what yellowing, necrosis, curling, wilting, distortion, root decline, or flower damage means.'],
  ['/learn/tools/', 'Printable Field Tools', 'Structured worksheets for scouting, environment, irrigation, meters, propagation, selection, harvest, drying, and storage.'],
  ['/learn/sources/', 'Evidence & Sources', 'Research and extension references supporting Teaching Healthy Cultivation lessons and measurement-first decisions.']
];
const start = '<!-- DTF-LEARN-EXPANDED-REFERENCE-V1-START -->';
const end = '<!-- DTF-LEARN-EXPANDED-REFERENCE-V1-END -->';
const mapEnd = '<!-- DTF-LEARN-GUIDED-V4-END -->';
const heading = 'Use the expanded reference systems when you need more depth.';
const ownershipPhrase = 'Learn the plant as a connected system.';
const section = `${start}\n<section class="section" id="expanded-reference-systems" data-dtf-learning-expanded-reference="v1"><div class="wrap"><div class="heading"><div><p class="eyebrow">Expanded references</p><h2>${heading}</h2></div><p>${ownershipPhrase} These deeper source-controlled libraries extend the guided THC learning path without creating a second Learn-page owner.</p></div><div class="ref-grid">${routes.map(([href,title,text]) => `<article class="ref-card"><span class="pill">Reference</span><h3>${title}</h3><p>${text}</p><a class="v3-text-link" href="${href}">Open reference <span aria-hidden="true">→</span></a></article>`).join('')}</div></div></section>\n${end}`;

const pages = await request('/wp-json/wp/v2/pages?slug=learn&context=edit&status=publish&per_page=100');
const roots = (Array.isArray(pages) ? pages : []).filter(page => Number(page.parent || 0) === 0);
if (roots.length !== 1) throw new Error(`Expected exactly one published root Learn page, found ${roots.length}`);
const page = roots[0];
if (typeof page?.content?.raw !== 'string') throw new Error('Expanded references require authoritative raw Learn content.');
let content = page.content.raw;
if (!content.includes('data-dtf-layout="learn-v3"') || !content.includes('data-dtf-learning-map="v4"')) {
  throw new Error('Canonical Learning V3 + connected V4 markers are required before expanded references can publish.');
}
content = stripMarked(content, start, end);
const anchor = content.indexOf(mapEnd);
if (anchor < 0) throw new Error('Connected Learning V4 end marker was not found.');
const insertAt = anchor + mapEnd.length;
content = `${content.slice(0, insertAt)}\n${section}\n${content.slice(insertAt).trimStart()}`;

const required = ['data-dtf-layout="learn-v3"', 'data-dtf-learning-map="v4"', 'data-dtf-learning-expanded-reference="v1"', heading, ownershipPhrase, ...routes.map(([href]) => href)];
for (const marker of required) if (!content.includes(marker)) throw new Error(`Expanded Learn output is missing ${marker}`);

const backupDir = join(backupRoot, `expanded-reference-${new Date().toISOString().replace(/[-:.]/g, '')}`);
await mkdir(backupDir, { recursive: true });
const changed = page.content.raw !== content;
if (changed) {
  const snapshot = {id:page.id,slug:page.slug,status:page.status,parent:page.parent,content:{raw:page.content.raw}};
  await writeFile(join(backupDir, `learn-page-${page.id}-before.json`), `${JSON.stringify(snapshot, null, 2)}\n`, {flag:'wx',flush:true});
  await request(`/wp-json/wp/v2/pages/${page.id}`, { method: 'POST', body: JSON.stringify({ content, status: 'publish' }) });
} else {
  console.log('Expanded references already match canonical content; skipping redundant WordPress mutation.');
}

const storedPage = await request(`/wp-json/wp/v2/pages/${page.id}?context=edit`);
const storedContent = storedPage?.content?.raw;
if (typeof storedContent !== 'string' || storedContent !== content) throw new Error('Stored expanded Learn content does not match the canonical payload.');
const missing = required.filter(marker => !storedContent.includes(marker));
if (Number(storedPage?.id || 0) !== Number(page.id) || storedPage?.status !== 'publish' || missing.length) {
  throw new Error(`Stored expanded Learn owner verification failed: id=${storedPage?.id || 0} status=${storedPage?.status || 'missing'} missing=${missing.join(',')}`);
}

const report = {
  generatedAt: new Date().toISOString(),
  pageId: page.id,
  canonicalOwner: 'Learning Experience V3',
  presentation: 'compact-reference-list',
  routes: routes.map(([href]) => href),
  storageVerification: 'success',
  writePerformed: changed,
  backupDir
};
await writeFile(join(backupDir, 'expanded-reference-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
