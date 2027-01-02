import { pathToFileURL } from 'node:url';
const {loadDirectoryPresentation,renderDirectoryGrid,directoryCSS,renderDirectoryHeader,directoryHeaderCSS,rebaseWordPressDirectoryArtwork} = await import(pathToFileURL(process.cwd() + '/scripts/lib/directory-presentation.mjs').href);
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';

// Pin the WordPress origin: credentials below must only ever be sent to
// the canonical site, never to an env-supplied lookalike (SSRF guard).
const siteUrl = (() => {
  const parsed = new URL(process.env.WP_SITE_URL || 'https://dtfseeds.com');
  if (parsed.protocol !== 'https:' || !['dtfseeds.com','www.dtfseeds.com'].includes(parsed.hostname) ||
      parsed.username || parsed.password || parsed.search || parsed.hash ||
      !['','/'].includes(parsed.pathname)) {
    throw new Error('WP_SITE_URL must be the canonical https://dtfseeds.com origin');
  }
  return parsed.origin;
})();
const username = process.env.WP_API_USERNAME || '';
const password = process.env.WP_API_PASSWORD || '';
const apply = String(process.env.APPLY_LEARNING_V3 || '').toLowerCase() === 'true';
const backupRoot = process.env.BACKUP_ROOT || '/tmp/dtf-learning-v3';
const topicPath = process.env.TOPIC_LITERATURE_PATH || join(process.cwd(), 'site/wordpress/education/topic-literature.json');
if (!username || !password) throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');
// Fail before any WordPress request if directory artwork is unavailable.
await loadDirectoryPresentation();

const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const headers = { Authorization: auth, Accept: 'application/json', 'User-Agent': 'DTFSeeds-Learning-V3/1.0' };
const stamp = new Date().toISOString().replace(/[-:.]/g, '').replace('Z', 'Z');
const backupDir = join(backupRoot, `learning-v3-${stamp}`);
await mkdir(backupDir, { recursive: true });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const esc = (value = '') => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const rendered = value => typeof value === 'string' ? value : (value?.rendered || value?.raw || '');
// Tag removal by index scanning, not regex (js/bad-tag-filter).
const plain = (value = '') => {
  const text = String(value);
  let out = '', cursor = 0;
  for (;;) {
    const open = text.indexOf('<', cursor);
    if (open === -1) { out += text.slice(cursor); break; }
    out += text.slice(cursor, open) + ' ';
    const close = text.indexOf('>', open);
    if (close === -1) break;
    cursor = close + 1;
  }
  return out.replace(/&[^;]+;/g, ' ').replace(/\s+/g, ' ').trim();
};

async function request(path, options = {}) {
  if (typeof path !== 'string' || !path.startsWith('/wp-json/')) {
    throw new Error('Learning V3 requests are restricted to relative /wp-json/ paths');
  }
  const target = new URL(path, siteUrl);
  if (target.origin !== new URL(siteUrl).origin) throw new Error('Learning V3 request escaped the pinned site origin');
  const method = options.method || 'GET';
  const attempts = method === 'GET' ? 3 : 1;
  const transient = new Set([408,425,429,502,503,504]);
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response, text;
    try {
      response = await fetch(target, {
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
    let body = text;
    try { body = text ? JSON.parse(text) : null; } catch {}
    if (response.ok) return { body, response };
    if (!transient.has(response.status) || attempt === attempts) {
      throw new Error(`${method} ${path} failed (${response.status}): ${typeof body === 'string' ? body.slice(0,600) : JSON.stringify(body).slice(0,600)}`);
    }
    await sleep(900 * attempt);
  }
  throw new Error('Learning V3 request exhausted its attempt budget.');
}

async function fetchAllMedia() {
  const rows = [];
  for (let page = 1; page <= 8; page += 1) {
    try {
      const { body } = await request(`/wp-json/wp/v2/media?context=edit&per_page=100&page=${page}`);
      if (!Array.isArray(body) || !body.length) break;
      rows.push(...body);
      if (body.length < 100) break;
    } catch (error) {
      if (/invalid_page_number|400/i.test(error.message)) break;
      throw error;
    }
  }
  return rows;
}

async function getPage(slug) {
  const { body } = await request(`/wp-json/wp/v2/pages?slug=${encodeURIComponent(slug)}&context=edit&per_page=10`);
  return Array.isArray(body) ? body[0] || null : null;
}

async function ensurePage(slug, title, parent = 0) {
  const existing = await getPage(slug);
  if (existing) return existing;
  if (!apply) return { id: null, slug, title: { rendered: title }, content: { rendered: '' }, parent };
  const { body } = await request('/wp-json/wp/v2/pages', {
    method: 'POST',
    body: JSON.stringify({ slug, title, parent, status: 'publish', content: '' })
  });
  if (!body?.id) throw new Error(`Could not create page ${slug}`);
  return body;
}

async function updatePage(page, content, title) {
  // WordPress stores plain-text titles and HTML text with equivalent entity spellings
  // (for example "Plant Biology & Anatomy" can come back as "Plant Biology &amp; Anatomy"
  // or "Plant Biology &#038; Anatomy"). Exact byte comparison then fails even though the
  // stored page is the content that was written. Compare after canonicalizing only those
  // equivalent spellings, and report the first difference when verification still fails.
  function canonicalStoredText(value) {
    return String(value ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/&#0*38;|&#x0*26;|&amp;/gi, '&')
      .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
      .replace(/&#0*34;|&#x0*22;|&quot;/gi, '"');
  }
  function storedTextMatches(stored, expected) {
    return stored === expected || canonicalStoredText(stored) === canonicalStoredText(expected);
  }
  function firstStoredDifference(stored, expected) {
    const a = canonicalStoredText(stored);
    const b = canonicalStoredText(expected);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
    return `first difference at ${i}: stored=${JSON.stringify(a.slice(Math.max(0, i - 40), i + 80))} expected=${JSON.stringify(b.slice(Math.max(0, i - 40), i + 80))} (stored length ${a.length}, expected length ${b.length})`;
  }

  if (!page?.id || !apply) return;
  if (typeof page?.content?.raw !== 'string' || typeof page?.title?.raw !== 'string') {
    throw new Error(`Learning V3 page ${page.id} lacks authoritative edit-context content/title; refusing to mutate.`);
  }
  if (storedTextMatches(page.content.raw, content) && storedTextMatches(page.title.raw, title) && page.status === 'publish') {
    console.log(`Learning V3 page ${page.id} (${page.slug}) already matches desired stored state; skipping redundant WordPress mutation.`);
    return;
  }
  // The snapshot filename is built from API-returned id/slug; validate
  // both so a malformed slug can never traverse out of backupDir.
  const pageId = page.id;
  const pageSlug = page.slug;
  if (!Number.isSafeInteger(pageId) || pageId <= 0 || typeof pageSlug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pageSlug)) {
    throw new Error(`Learning V3 page identity is not filename-safe (id=${pageId}, slug=${pageSlug}); refusing to snapshot or mutate.`);
  }
  const snapshot = {id:pageId,slug:pageSlug,parent:page.parent,status:page.status,title:{raw:page.title.raw},content:{raw:page.content.raw}};
  const snapshotPath = resolve(backupDir, `page-${pageId}-${encodeURIComponent(pageSlug)}-before.json`);
  if (!snapshotPath.startsWith(resolve(backupDir) + sep)) throw new Error('Learning V3 snapshot path escaped the backup directory; refusing to snapshot or mutate.');
  await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, {flag:'wx',flush:true});
  await request(`/wp-json/wp/v2/pages/${pageId}`, {
    method: 'POST',
    body: JSON.stringify({ content, title, status: 'publish' })
  });
  const {body:stored} = await request(`/wp-json/wp/v2/pages/${pageId}?context=edit`);
  if (Number(stored?.id) !== pageId || stored?.status !== 'publish' ||
      !storedTextMatches(stored?.content?.raw, content) || !storedTextMatches(stored?.title?.raw, title)) {
    const detail = !storedTextMatches(stored?.title?.raw, title)
      ? `title ${firstStoredDifference(stored?.title?.raw, title)}`
      : `content ${firstStoredDifference(stored?.content?.raw, content)}`;
    throw new Error(`Learning V3 page ${page.id} failed exact stored-content verification (${detail}); stop publication and retain recovery snapshot.`);
  }
}

function mediaText(item) {
  return [item?.slug, rendered(item?.title), item?.alt_text, rendered(item?.caption), rendered(item?.description), item?.source_url].join(' ').toLowerCase();
}

const retiredMediaTokens = [
  'dtf-edu-',
  'thc-c00',
  'thc_c00',
  'thc-enc-',
  'cannabis_plant_anatomy_infographic',
  'cannabis plant anatomy infographic',
  'cannabis_nutrition_science_behind_healthy_growth',
  'cannabis nutrition science behind healthy growth',
  'diagnosing_deficiency_vs_toxicity_infographic',
  'diagnosing deficiency vs toxicity infographic',
  'beneficial_insects_and_biological_controls',
  'beneficial insects and biological controls',
  'cloning_guide_with_environment_targets',
  'cloning guide with environment targets',
  'cannabis_plant_life_cycle_seed_to_harvest_infographic',
  'cannabis plant life cycle seed to harvest infographic',
  'cannabis_sex_expression_and_chromosome_combinations',
  'cannabis sex expression and chromosome combinations',
  'outdoor_0',
  'outdoor-0'
];

function isRetiredMedia(item) {
  const text = mediaText(item);
  return retiredMediaTokens.some(token => text.includes(token));
}

function isApprovedLearningMedia(item) {
  const slug = String(item?.slug || '').toLowerCase();
  const text = mediaText(item);
  if (slug.startsWith('dtf-strain-card-')) return false;
  return slug.startsWith('dtf-approved-visual-') ||
    text.includes('dtf_approved_public_visual') ||
    text.includes('dtf-approved-public-visual');
}

function chooseMedia(media, groups, used = new Set()) {
  for (const group of groups) {
    const terms = Array.isArray(group) ? group : [group];
    const match = media.find(item => item?.source_url && !isRetiredMedia(item) && isApprovedLearningMedia(item) && !used.has(item.id) && terms.every(term => mediaText(item).includes(String(term).toLowerCase())));
    if (match) {
      used.add(match.id);
      return match;
    }
  }
  return null;
}

function imageUrl(item) { return item?.source_url || item?.guid?.rendered || ''; }
function imageAlt(item, fallback) { return plain(item?.alt_text || rendered(item?.title) || fallback); }
function img(item, alt, { ratio = '4/3', eager = false, sizes } = {}) {
  if (!item) return `<div class="v3-image-placeholder" role="img" aria-label="${esc(alt)}"><span>Teaching Healthy Cultivation</span><strong>${esc(alt)}</strong></div>`;
  const original = imageUrl(item);
  let src = original;
  let responsive = '';
  if (sizes && /^https:\/\/cdn\.shopify\.com\/s\/files\//i.test(original)) {
    const variant = width => {
      const url = new URL(original);
      url.searchParams.set('width', width);
      return url.href;
    };
    src = variant(640);
    const srcset = [320, 480, 640, 800, 960].map(width => `${variant(width)} ${width}w`).join(', ');
    responsive = ` srcset="${esc(srcset)}" sizes="${esc(sizes)}"`;
  }
  return `<img src="${esc(src)}"${responsive} alt="${esc(imageAlt(item, alt))}" ${eager ? 'loading="eager" fetchpriority="high" data-no-lazy="1"' : 'loading="lazy"'} decoding="async" style="aspect-ratio:${esc(ratio)}">`;
}
function btn(href, label, primary = true) { return `<a class="v3-btn ${primary ? 'primary' : 'secondary'}" href="${esc(href)}">${esc(label)}</a>`; }
function textLink(href, label) { return `<a class="v3-text-link" href="${esc(href)}">${esc(label)} <span aria-hidden="true">→</span></a>`; }

const css = `<style id="dtf-learning-v3-style">
:root{--v3-ink:#102b1a;--v3-deep:#081b11;--v3-green:#1d7040;--v3-green2:#0d2a19;--v3-gold:#d6b75c;--v3-cream:#f7f4ea;--v3-soft:#edf2e9;--v3-line:#d6e1d8;--v3-muted:#526557;--v3-white:#fff}
.v3{background:var(--v3-cream);color:#173420;overflow:hidden}.v3 *{box-sizing:border-box}.v3 .wrap{width:min(1200px,calc(100% - 36px));margin:auto}.v3 .hero{padding:72px 0 62px;background:radial-gradient(circle at 82% 8%,rgba(214,183,92,.22),transparent 31%),linear-gradient(145deg,var(--v3-deep),var(--v3-green2));color:#fff}.v3 .hero-grid{display:grid;grid-template-columns:minmax(0,1.06fr) minmax(330px,.94fr);gap:52px;align-items:center}.v3 .kicker,.v3 .eyebrow{margin:0 0 10px;color:var(--v3-gold);font-size:.76rem;font-weight:900;letter-spacing:.13em;text-transform:uppercase}.v3 h1{margin:0;font-size:clamp(2.8rem,6.3vw,5.6rem);line-height:.94;letter-spacing:-.055em}.v3 .lede{max-width:760px;margin:22px 0 0;color:#d4e1d8;font-size:1.1rem;line-height:1.75}.v3 .actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:26px}.v3-btn{display:inline-flex;align-items:center;justify-content:center;min-height:45px;padding:10px 17px;border-radius:999px;text-decoration:none!important;font-weight:900;border:1px solid transparent}.v3-btn.primary{background:var(--v3-gold);color:var(--v3-deep)!important;border-color:var(--v3-gold)}.v3-btn.secondary{background:rgba(255,255,255,.06);color:#fff!important;border-color:rgba(255,255,255,.27)}.v3 .light-actions .v3-btn.secondary,.v3 section:not(.hero):not(.dark) .v3-btn.secondary{background:#fff;color:var(--v3-ink)!important;border-color:#bdd0c1}.v3 .hero-media{position:relative}.v3 .hero-media:before{content:"";position:absolute;inset:-15px 20px 20px -15px;border:1px solid rgba(214,183,92,.5);border-radius:30px}.v3 .hero-media img,.v3 .feature img,.v3 .visual img,.v3 .topic-hero img{position:relative;z-index:1;display:block;width:100%;height:100%;object-fit:cover;border-radius:24px;background:#e7eee8}.v3 .section{padding:68px 0}.v3 .soft{background:var(--v3-soft)}.v3 .dark{background:var(--v3-green2);color:#fff}.v3 .heading{display:flex;justify-content:space-between;align-items:end;gap:28px;margin-bottom:27px}.v3 .heading>div{max-width:760px}.v3 .heading h2{margin:0;font-size:clamp(2.05rem,4vw,3.45rem);line-height:1.02;letter-spacing:-.04em}.v3 .heading>p{max-width:510px;margin:0;color:var(--v3-muted);line-height:1.65}.v3 .dark .heading>p{color:#bfd0c4}.v3 .primary-grid{display:grid;grid-template-columns:1.18fr .82fr;gap:20px}.v3 .feature{position:relative;overflow:hidden;min-height:430px;border-radius:25px;background:#173420;border:1px solid var(--v3-line)}.v3 .feature img{position:absolute;inset:0;border-radius:0;opacity:.72}.v3 .feature:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,22,12,.05),rgba(5,22,12,.9))}.v3 .feature-copy{position:absolute;z-index:2;left:0;right:0;bottom:0;padding:28px;color:#fff}.v3 .feature-copy h3{margin:9px 0 8px;font-size:clamp(1.65rem,3vw,2.45rem);line-height:1}.v3 .feature-copy p{max-width:620px;margin:0;color:#d4e1d8;line-height:1.62}.v3 .feature-copy .v3-text-link{color:#f1d67b!important}.v3 .stack{display:grid;gap:18px}.v3 .compact,.v3 .path,.v3 .subject-mini,.v3 .ref-card,.v3 .lesson{background:#fff;border:1px solid var(--v3-line);border-radius:21px;padding:22px;box-shadow:0 12px 30px rgba(18,49,29,.06)}.v3 .compact h3,.v3 .path h3,.v3 .subject-mini h3,.v3 .ref-card h3,.v3 .lesson h2{margin:0 0 8px}.v3 .compact p,.v3 .path p,.v3 .subject-mini p,.v3 .ref-card p,.v3 .lesson p{margin:0;color:var(--v3-muted);line-height:1.65}.v3 .dark .compact,.v3 .dark .ref-card{background:#12351f;border-color:#31543d;box-shadow:none}.v3 .dark .compact p,.v3 .dark .ref-card p{color:#bed0c3}.v3-text-link{display:inline-flex;margin-top:14px;color:var(--v3-green)!important;text-decoration:none!important;font-weight:900}.v3 .dark .v3-text-link{color:#e9cd73!important}.v3 .release-grid,.v3 .path-grid,.v3 .all-subjects,.v3 .ref-grid,.v3 .visual-grid{display:grid;gap:17px}.v3 .release-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.v3 .path-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.v3 .all-subjects{grid-template-columns:repeat(3,minmax(0,1fr))}.v3 .ref-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.v3 .visual-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.v3 .reference-desk{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:24px}.v3 .reference-desk a{display:flex;flex-direction:column;min-height:138px;padding:18px;border:1px solid var(--v3-line);border-radius:18px;background:#fff;color:var(--v3-ink)!important;text-decoration:none!important;box-shadow:0 10px 26px rgba(18,49,29,.05)}.v3 .reference-desk b{font-size:1rem}.v3 .reference-desk span{margin-top:6px;color:var(--v3-muted);font-size:.86rem;line-height:1.45}.v3 .quick-reference{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:22px}.v3 .quick-reference article{padding:20px;border-top:3px solid rgba(29,112,64,.42);background:#fff;border-radius:0 0 16px 16px}.v3 .quick-reference strong{display:block;margin-bottom:6px}.v3 .quick-reference p{margin:0!important;font-size:.9rem}.v3 .field-guide{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:24px}.v3 .field-guide article{padding:22px;border:1px solid var(--v3-line);border-radius:18px;background:#fff}.v3 .field-guide h3{margin:0 0 10px;font-size:1rem}.v3 .field-guide ul{margin:0;padding-left:18px;color:var(--v3-muted)}.v3 .field-guide li+li{margin-top:7px}.v3 .decision-journey{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:24px}.v3 .decision-card{padding:22px;border:1px solid var(--v3-line);border-radius:18px;background:#fff}.v3 .decision-card h3{margin:0 0 9px;font-size:1.05rem}.v3 .decision-card p{margin:0;color:var(--v3-muted);line-height:1.62}.v3 .decision-card ul{margin:0;padding-left:18px;color:var(--v3-muted)}.v3 .decision-card li+li{margin-top:7px}.v3 .decision-card.quick{grid-column:1/-1;border-top:4px solid var(--v3-gold)}.v3 .decision-card.verify{grid-column:1/-1;background:#f4f7f1}.v3 .scenario-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.v3 .scenario-card{padding:24px;border:1px solid var(--v3-line);border-radius:20px;background:#fff;box-shadow:0 10px 28px rgba(18,49,29,.05)}.v3 .scenario-card h3{margin:7px 0 10px}.v3 .scenario-card p{color:var(--v3-muted);line-height:1.65}.v3 .scenario-card ul{padding-left:18px;color:var(--v3-muted)}.v3 .scenario-card .success{margin-top:14px;padding-top:14px;border-top:1px solid var(--v3-line)}.v3 .evidence-boundary{margin-top:14px;padding:16px 18px;border-left:4px solid var(--v3-gold);background:#fff8df;border-radius:0 14px 14px 0;color:#57491c;line-height:1.6}.v3 .skill-paths{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-top:22px}.v3 .release{overflow:hidden;background:#fff;border:1px solid var(--v3-line);border-radius:22px;box-shadow:0 12px 30px rgba(18,49,29,.06)}.v3 .release img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover}.v3 .release-copy{padding:20px}.v3 .release-copy h3{margin:6px 0 7px;font-size:1.28rem}.v3 .release-copy p{margin:0;color:var(--v3-muted);line-height:1.6}.v3 .pill{display:inline-flex;padding:5px 9px;border-radius:999px;background:#e8efe8;color:#29623c;font-size:.68rem;font-weight:900;letter-spacing:.08em;text-transform:uppercase}.v3 .dark .pill{background:#1f4930;color:#f0d477}.v3 .split{display:grid;grid-template-columns:minmax(0,.88fr) minmax(0,1.12fr);gap:34px;align-items:center}.v3 .split h2{margin:0 0 14px;font-size:clamp(2rem,4vw,3.35rem);letter-spacing:-.04em}.v3 .split p{color:#c3d3c8;line-height:1.72}.v3 .split img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:24px}.v3 .route-strip{display:flex;gap:8px;flex-wrap:wrap;margin-top:20px}.v3 .route-strip a{padding:8px 12px;border-radius:999px;background:#fff;border:1px solid var(--v3-line);color:var(--v3-ink)!important;text-decoration:none!important;font-weight:850}.v3 .topic-hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(300px,.95fr);gap:40px;align-items:center}.v3 .topic-hero h1{font-size:clamp(2.7rem,6vw,5rem)}.v3 .topic-meta{display:flex;gap:8px;flex-wrap:wrap;margin-top:20px}.v3 .topic-meta span{padding:7px 10px;border:1px solid rgba(255,255,255,.18);border-radius:999px;background:rgba(255,255,255,.06);color:#d6e3da;font-size:.82rem;font-weight:800}.v3 .topic-shell{display:grid;grid-template-columns:minmax(190px,.3fr) minmax(0,1fr);gap:34px;align-items:start}.v3 .topic-toc{position:sticky;top:calc(var(--dtf-global-header-height,92px) + 20px);padding:18px 0;border-top:1px solid var(--v3-line);border-bottom:1px solid var(--v3-line)}.v3 .topic-toc strong{display:block;margin-bottom:10px;font-size:.78rem;letter-spacing:.1em;text-transform:uppercase;color:#7b672d}.v3 .topic-toc a{display:block;padding:7px 0;color:var(--v3-muted)!important;text-decoration:none!important;font-size:.9rem;line-height:1.35}.v3 .topic-toc a:hover{color:var(--v3-green)!important}.v3 .lesson-grid{display:grid;grid-template-columns:1fr;gap:0;border-top:1px solid var(--v3-line)}.v3 .lesson{border:0!important;border-bottom:1px solid var(--v3-line)!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;padding:0!important}.v3 details.lesson>summary{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px;align-items:center;min-height:76px;padding:20px 0;cursor:pointer;list-style:none}.v3 details.lesson>summary::-webkit-details-marker{display:none}.v3 details.lesson>summary:after{content:"+";display:grid;place-items:center;width:31px;height:31px;border:1px solid var(--v3-line);border-radius:999px;background:#f3f6f1;color:var(--v3-green);font-size:1.25rem;font-weight:900}.v3 details.lesson[open]>summary:after{content:"−"}.v3 details.lesson>summary:focus-visible{outline:3px solid var(--v3-gold);outline-offset:5px;border-radius:4px}.v3 .lesson-title{font-size:clamp(1.3rem,2.4vw,1.85rem);font-weight:900;line-height:1.12}.v3 .lesson-body{padding:0 0 clamp(30px,4vw,44px)}.v3 .lesson-body>p{max-width:74ch}.v3 .lesson-body>p:first-child{margin-top:6px}.v3 .lesson p+p{margin-top:12px}.v3 .checks{margin:17px 0 0;padding:0;list-style:none;display:grid;gap:8px}.v3 .checks li{position:relative;padding:10px 12px 10px 38px;border-radius:13px;background:#f1f5ef;color:#3f5647;line-height:1.5}.v3 .checks li:before{content:'✓';position:absolute;left:13px;top:10px;color:var(--v3-green);font-weight:950}.v3 .visual{overflow:hidden;border:1px solid var(--v3-line);border-radius:20px;background:#fff}.v3 .visual a{display:block;aspect-ratio:4/3;overflow:hidden}.v3 .visual img{border-radius:0}.v3 .visual figcaption{padding:13px 15px;color:var(--v3-muted);line-height:1.5}.v3 .breadcrumb{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px;color:#b8cabd;font-size:.88rem}.v3 .breadcrumb a{color:#e9cd73!important;text-decoration:none}.v3-image-placeholder{width:100%;aspect-ratio:4/3;border-radius:24px;background:linear-gradient(135deg,#dbe7dc,#edf2e9)}
@media(max-width:980px){.v3 .hero-grid,.v3 .topic-hero,.v3 .primary-grid,.v3 .split,.v3 .topic-shell{grid-template-columns:1fr}.v3 .topic-toc{position:static;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:20px}.v3 .topic-toc strong{grid-column:1/-1}.v3 .reference-desk{grid-template-columns:repeat(2,minmax(0,1fr))}.v3 .quick-reference,.v3 .field-guide{grid-template-columns:repeat(2,minmax(0,1fr))}.v3 .path-grid,.v3 .ref-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.v3 .release-grid,.v3 .all-subjects,.v3 .visual-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.v3 .lesson-grid{grid-template-columns:1fr}.v3 .heading{align-items:flex-start;flex-direction:column}.v3 .feature{min-height:360px}}
@media(max-width:620px){.v3 .wrap{width:min(100% - 28px,1200px)}.v3 .topic-toc{grid-template-columns:1fr}.v3 .reference-desk,.v3 .quick-reference,.v3 .field-guide,.v3 .decision-journey,.v3 .skill-paths,.v3 .scenario-grid{grid-template-columns:1fr}.v3 .decision-card.quick,.v3 .decision-card.verify{grid-column:auto}.v3 .hero{padding:52px 0 45px}.v3 h1{font-size:clamp(2.5rem,14vw,4rem)}.v3 .section{padding:52px 0}.v3 .path-grid,.v3 .ref-grid,.v3 .release-grid,.v3 .all-subjects,.v3 .visual-grid{grid-template-columns:1fr}.v3 .actions .v3-btn{width:100%}.v3 .hero-media:before{display:none}.v3 .feature{min-height:330px}}

/* Canonical Learn root · Atlas V5 visual alignment.
 * Scoped to /learn/ so topic/course pages keep their established reading layouts. */
.v3[data-dtf-layout="learn-v3"]{
  --learn-bg:#07100b;--learn-surface:#0c1810;--learn-surface2:#101e15;--learn-soft:#13251a;
  --learn-text:#f2f5ef;--learn-text2:#a8b5aa;--learn-text3:#748177;
  --learn-border:#294032;--learn-border-soft:#1b2e22;--learn-accent:#9fe870;--learn-gold:#d9bc73;
  background:
    radial-gradient(circle at 18% -8%,rgba(72,120,79,.18),transparent 30rem),
    linear-gradient(180deg,#07100b 0%,#09130d 38%,#07100b 100%);
  color:var(--learn-text)
}
.v3[data-dtf-layout="learn-v3"] .hero{
  background:radial-gradient(circle at 82% 8%,rgba(159,232,112,.12),transparent 30rem),linear-gradient(145deg,#07100b,#0d2a19);
  border-bottom:1px solid var(--learn-border-soft)
}
.v3[data-dtf-layout="learn-v3"] .kicker,
.v3[data-dtf-layout="learn-v3"] .eyebrow{color:var(--learn-gold)}
.v3[data-dtf-layout="learn-v3"] .lede,
.v3[data-dtf-layout="learn-v3"] .heading>p{color:var(--learn-text2)}
.v3[data-dtf-layout="learn-v3"] .section{background:transparent}
.v3[data-dtf-layout="learn-v3"] .soft{background:#09130d}
.v3[data-dtf-layout="learn-v3"] .dark{background:#0a1a12}
.v3[data-dtf-layout="learn-v3"] .heading{border-bottom:1px solid var(--learn-border-soft);padding-bottom:16px}
.v3[data-dtf-layout="learn-v3"] .compact,
.v3[data-dtf-layout="learn-v3"] .path,
.v3[data-dtf-layout="learn-v3"] .subject-mini,
.v3[data-dtf-layout="learn-v3"] .ref-card,
.v3[data-dtf-layout="learn-v3"] .lesson,
.v3[data-dtf-layout="learn-v3"] .reference-desk a,
.v3[data-dtf-layout="learn-v3"] .quick-reference article{
  background:linear-gradient(180deg,var(--learn-surface),#07100b);
  border-color:var(--learn-border);
  color:var(--learn-text);
  box-shadow:none
}
.v3[data-dtf-layout="learn-v3"] .compact p,
.v3[data-dtf-layout="learn-v3"] .path p,
.v3[data-dtf-layout="learn-v3"] .subject-mini p,
.v3[data-dtf-layout="learn-v3"] .ref-card p,
.v3[data-dtf-layout="learn-v3"] .reference-desk span,
.v3[data-dtf-layout="learn-v3"] .quick-reference p{color:var(--learn-text2)!important}
.v3[data-dtf-layout="learn-v3"] .reference-desk a:hover,
.v3[data-dtf-layout="learn-v3"] .path:hover,
.v3[data-dtf-layout="learn-v3"] .subject-mini:hover{border-color:rgba(159,232,112,.42)}
.v3[data-dtf-layout="learn-v3"] .pill{
  background:rgba(159,232,112,.08);color:var(--learn-accent);border:1px solid rgba(159,232,112,.2)
}
.v3[data-dtf-layout="learn-v3"] .v3-text-link{color:var(--learn-accent)!important}
.v3[data-dtf-layout="learn-v3"] .v3-btn.primary{background:var(--learn-accent);border-color:var(--learn-accent);color:#07100b!important}
.v3[data-dtf-layout="learn-v3"] .v3-btn.secondary,
.v3[data-dtf-layout="learn-v3"] section:not(.hero):not(.dark) .v3-btn.secondary{
  background:var(--learn-surface);border-color:var(--learn-border);color:var(--learn-text)!important
}
.v3[data-dtf-layout="learn-v3"] .hero-media:before{border-color:rgba(159,232,112,.34)}
.v3[data-dtf-layout="learn-v3"] .hero-media img{background:var(--learn-surface2)}
.v3[data-dtf-layout="learn-v3"] .feature{border-color:var(--learn-border);background:var(--learn-surface)}
.v3[data-dtf-layout="learn-v3"] .feature:after{background:linear-gradient(180deg,rgba(5,22,12,.08),rgba(5,22,12,.94))}
.v3[data-dtf-layout="learn-v3"] .quick-reference article{border-top:2px solid rgba(159,232,112,.34);border-radius:0 0 16px 16px}
@media(max-width:620px){
  .v3[data-dtf-layout="learn-v3"] .hero{padding-top:46px}
  .v3[data-dtf-layout="learn-v3"] .reference-desk a{min-height:0}
}

/* Homepage-only task navigation and native disclosures; do not alter Learn or subject layouts. */
.v3[data-dtf-layout="home-v3"] .hero{padding:clamp(32px,5vw,64px) 0}
.v3[data-dtf-layout="home-v3"] .hero-grid{gap:clamp(20px,4vw,44px)}
.v3[data-dtf-layout="home-v3"] .hero-media{max-width:365px;justify-self:center;width:100%}
.v3[data-dtf-layout="home-v3"] .home-task-nav{margin-top:24px}
.v3[data-dtf-layout="home-v3"] .home-task-nav h2{font-size:1.25rem;color:#fff;margin:0 0 12px}
.v3[data-dtf-layout="home-v3"] .home-task-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.v3[data-dtf-layout="home-v3"] .home-task-grid a{min-height:48px;text-align:center;overflow-wrap:anywhere}
.v3[data-dtf-layout="home-v3"] .section{padding:clamp(28px,5vw,56px) 0}
.v3[data-dtf-layout="home-v3"] .home-disclosure{border:1px solid currentColor;border-radius:12px;padding:0 14px}
.v3[data-dtf-layout="home-v3"] .home-disclosure summary{cursor:pointer;min-height:48px;align-content:center;font-weight:800;overflow-wrap:anywhere}
.v3[data-dtf-layout="home-v3"] .home-disclosure[open]{padding-bottom:14px}
.v3[data-dtf-layout="home-v3"] a:focus-visible,.v3[data-dtf-layout="home-v3"] summary:focus-visible{outline:3px solid #216c3d;outline-offset:3px}
.v3[data-dtf-layout="home-v3"] :is(.hero,.dark) :is(a,summary):focus-visible{outline-color:#f1d67b}
@media(max-width:420px){.v3[data-dtf-layout="home-v3"] .home-task-grid{grid-template-columns:1fr}}
</style>`;

const literature = JSON.parse(await readFile(topicPath, 'utf8'));
if (!Array.isArray(literature?.topics) || !literature.topics.length) throw new Error('topic-literature.json contains no topics');
const topics = literature.topics;
const topicById = Object.fromEntries(topics.map(topic => [topic.id, topic]));
const media = await fetchAllMedia();
const used = new Set();

const imageGroups = {
  'plant-biology': [['plant', 'anatomy'], ['root', 'anatomy'], ['leaf', 'anatomy']],
  'lifecycle-propagation': [['life', 'cycle'], ['cloning', 'guide'], ['germination']],
  'environment-vpd': [['vpd'], ['temperature', 'humidity'], ['environment']],
  'lighting': [['ppfd'], ['dli'], ['lighting']],
  'water-root-zone': [['root', 'zone'], ['root', 'anatomy'], ['water']],
  'nutrition-media': [['nutrition', 'science'], ['nutrient', 'uptake'], ['deficiency', 'toxicity']],
  'training-canopy': [['training'], ['canopy'], ['stem', 'training']],
  'plant-health-ipm': [['beneficial', 'insects'], ['spider', 'mite'], ['ipm']],
  'harvest-postharvest': [['harvest'], ['drying'], ['curing'], ['trichome']],
  'genetics-breeding': [['sex', 'expression'], ['genetics'], ['breeding']],
  'outdoor-cultivation': [['outdoor'], ['life', 'cycle'], ['plant', 'anatomy']],
  'evidence-measurement': [['evidence'], ['observation'], ['measurement']]
};

function topicImage(topic, reserve = true) {
  const groups = imageGroups[topic.id] || [topic.keywords?.slice(0, 2) || [], [topic.id.replaceAll('-', ' ')]];
  return chooseMedia(media, groups, reserve ? used : new Set());
}

const topicImages = Object.fromEntries(topics.map(topic => [topic.id, topicImage(topic)]));
const fallbackHero = chooseMedia(media, [['plant', 'anatomy'], ['whole', 'plant'], ['flower', 'anatomy']], used) || Object.values(topicImages).find(Boolean) || null;
const route = id => topicById[id]?.route || '/learn/';
const title = id => topicById[id]?.title || id;
const summary = id => topicById[id]?.summary || '';

function subjectMini(topic) {
  return `<article class="subject-mini"><span class="pill">THC subject</span><h3>${esc(topic.title)}</h3><p>${esc(topic.summary)}</p>${textLink(topic.route, 'Open subject')}</article>`;
}

async function buildHome() {
  // Single canonical homepage source for both editorial and Learning owner lanes.
  const template = await readFile(join(process.cwd(), 'site/wordpress/pages/home.html'), 'utf8');
  const { registry, artwork } = await loadDirectoryPresentation();
  const grid = renderDirectoryGrid(registry.directoryPresentation.home, artwork).replace('aria-label="Directory"', 'aria-label="Explore DTF Genetics"');
  const pattern = /<nav class="dtf-directory-grid" aria-label="Explore DTF Genetics">[\s\S]*?<\/nav>/;
  if (!pattern.test(template)) throw new Error('Canonical homepage directory placeholder missing');
  // The shared sitewide header already provides search and the menu, so the homepage
  // no longer renders the "DTF Seeds" directory title strip. Drop it from older sources too.
  const headerPattern = /<header class="(?:dtf-)?directory-header">[\s\S]*?<\/header>\n?/;
  return rebaseWordPressDirectoryArtwork(template.replace(pattern, () => grid).replace(headerPattern, '').replace('</style>', directoryCSS + directoryHeaderCSS + '.dtf-home-v2 .dtf-directory-tile{flex-direction:column;gap:12px}</style>'));
}

async function buildLearn() {
  // Reuse the canonical homepage botanical photograph, not a second asset copy.
  const homeTemplate = await readFile(join(process.cwd(), 'site/wordpress/pages/home.html'), 'utf8');
  const heroImage = homeTemplate.match(/\.dtf-home-v2 \.thc-lab-hero\{[^\n]*?url\('(data:image\/webp;base64,[A-Za-z0-9+/=]+)'\)/)?.[1];
  if (!heroImage) throw new Error('Canonical THC Lab hero photograph missing');
  const { registry, artwork } = await loadDirectoryPresentation();
  const directory = registry.directoryPresentation.thcLab;
  const groups = directory.groups.map(group => '<section><h2>'+esc(group.label)+'</h2>'+renderDirectoryGrid(group.tiles, artwork)+'</section>').join('');

  // Reuse the same linked artwork and feature panels as the homepage.
  const cards = homeTemplate.match(/<ul class="thc-lab-cards">[\s\S]*?<\/ul>/)?.[0];
  const panels = homeTemplate.match(/<section class="thc-lab-section thc-lab-panels"[\s\S]*?<\/section>/)?.[0];
  const tabs = homeTemplate.match(/<nav class="thc-lab-tabs"[\s\S]*?<\/nav>/)?.[0];
  if (!cards || !panels || !tabs) throw new Error('Canonical THC Lab interface missing');
  const mobileTabs = tabs.replace(' aria-current="page"', '').replace('href="/learn/" aria-label=', 'href="/learn/" aria-current="page" aria-label=');
  const sidebar = '<aside class="lab-sidebar" aria-label="THC Lab navigation"><a href="/learn/" aria-current="page">THC Lab Home</a>'+directory.groups.map(group=>'<details><summary>'+esc(group.label)+'</summary>'+group.tiles.map(tile=>'<a href="'+esc(tile.route)+'">'+esc(tile.label)+'</a>').join('')+'</details>').join('')+'<a href="/games/">Games</a></aside>';
  const overview = '<div class="lab-dashboard">'+sidebar+'<div class="lab-dashboard-main"><section aria-label="Explore THC Lab"><h2>Explore THC Lab</h2>'+cards+'</section>'+panels+'</div></div>';
  const dashboardCSS = '.lab-dashboard{max-width:1440px;margin:auto;display:grid;gap:16px}.lab-dashboard-main{min-width:0}.lab-sidebar{display:none}.lab-dashboard ul{list-style:none;padding:0;margin:0}.lab-dashboard .thc-lab-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.lab-dashboard .thc-lab-card{display:flex;flex-direction:column;min-width:0;overflow:hidden;border:1px solid #36523a;border-radius:10px;background:#0b1b0f;color:#f4f8f4;text-decoration:none;text-align:center}.lab-dashboard .thc-lab-card img{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover}.lab-dashboard .thc-lab-card strong,.lab-dashboard .thc-lab-card small{padding:4px;overflow-wrap:anywhere}.lab-dashboard .thc-lab-card small{font-size:.75rem;color:#c9d8c9}.lab-dashboard .thc-lab-panels{display:grid;gap:12px}.lab-dashboard .thc-lab-panel{border:1px solid #36523a;border-radius:12px;padding:12px;min-width:0}.lab-dashboard .thc-lab-panel-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}.lab-dashboard .thc-lab-panel-head a{color:#a4e36c}.lab-dashboard .thc-lab-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.lab-dashboard .thc-lab-panel li a{display:flex;align-items:center;gap:8px;color:#f4f8f4;padding:8px;text-decoration:none;border-bottom:1px solid #29452d}.lab-dashboard .thc-lab-panel img{width:48px;height:48px;object-fit:contain;flex-shrink:0}.lab-dashboard .thc-lab-panel small{display:block;color:#c9d8c9}.lab-dashboard a:focus-visible,.lab-sidebar summary:focus-visible{outline:3px solid #7ee02c}.dtf-learn-directory .thc-lab-tabs{display:none}@media(max-width:700px){.dtf-learn-directory{padding-bottom:calc(90px + env(safe-area-inset-bottom))!important}.dtf-learn-directory .thc-lab-tabs{position:fixed;bottom:0;left:0;right:0;z-index:60;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));background:#08140c;border-top:1px solid #36523a;padding:6px 0 calc(6px + env(safe-area-inset-bottom))}.dtf-learn-directory .thc-lab-tabs a{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:48px;gap:3px;font-size:clamp(.55rem,2.2vw,.75rem);color:#f4f8f4;text-decoration:none}.dtf-learn-directory .thc-lab-tabs a[aria-current]{color:#7ee02c}.dtf-learn-directory .thc-lab-tabs svg{width:22px;height:22px}}@media(min-width:1000px){.lab-dashboard{grid-template-columns:220px minmax(0,1fr)}.lab-sidebar{display:flex;flex-direction:column;gap:8px;background:#0b1b0f;border:1px solid #36523a;border-radius:12px;padding:12px;align-self:start}.lab-sidebar a,.lab-sidebar summary{display:block;color:#f4f8f4;padding:10px;cursor:pointer}.lab-sidebar a[aria-current]{background:#315e1b;border-radius:6px}.lab-dashboard .thc-lab-cards{grid-template-columns:repeat(5,minmax(0,1fr))}.lab-dashboard .thc-lab-cards li:nth-child(1){order:1}.lab-dashboard .thc-lab-cards li:nth-child(6){order:2}.lab-dashboard .thc-lab-cards li:nth-child(2){order:3}.lab-dashboard .thc-lab-cards li:nth-child(3){order:4}.lab-dashboard .thc-lab-cards li:nth-child(7){order:5}.lab-dashboard .thc-lab-cards li:nth-child(4),.lab-dashboard .thc-lab-cards li:nth-child(5),.lab-dashboard .thc-lab-cards li:nth-child(8),.lab-dashboard .thc-lab-cards li:nth-child(9){order:6}.lab-dashboard .thc-lab-panels{grid-template-columns:1fr 1fr}.lab-dashboard .thc-lab-tools{grid-template-columns:repeat(3,minmax(0,1fr))}}';
  const featured = ['plant-biology', 'environment-vpd', 'water-root-zone'].map(id => topicById[id]).filter(Boolean);
  const remaining = topics.filter(topic => !featured.some(item => item.id === topic.id));
  const learningPaths = `  <section class="section"><div class="wrap"><div class="heading"><div><p class="eyebrow">Specialized subjects</p><h2>Go deeper when the question requires it.</h2></div><p>These subjects remain easy to scan without repeating the same large image-card treatment twelve times.</p></div><div class="all-subjects">${remaining.map(subjectMini).join('')}</div></div></section>
  <section class="section soft"><div class="wrap"><div class="heading"><div><p class="eyebrow">Choose how you want to learn</p><h2>Quick answer, structured course, deep reference, or visual guide.</h2></div><p>Use the shortest format that answers the question. Move into Courses when you want a sequence with assessments; use the Encyclopedia when you need deeper reference material.</p></div><div class="ref-grid"><article class="ref-card"><span class="pill">Pathway</span><h3>Start Here</h3><p>Beginner-friendly order of operations and foundational decisions.</p>${textLink('/learn/start-here/', 'Open Start Here')}</article><article class="ref-card"><span class="pill">Course</span><h3>Professional Courses</h3><p>Certification-oriented curriculum with sequenced lessons, practice, workbooks, practicals, and course assessments.</p>${textLink('/courses/', 'Open Courses')}</article><article class="ref-card"><span class="pill">Reference</span><h3>Plant Science Encyclopedia</h3><p>Deeper, reference-level entries for concepts that need more detail.</p>${textLink('/learn/encyclopedia/', 'Open Encyclopedia')}</article><article class="ref-card"><span class="pill">Visual</span><h3>Infographic Library</h3><p>Finished visual references embedded by subject and searchable in one library.</p>${textLink('/learn/infographics/', 'Open visuals')}</article></div></div></section>
  <section class="section dark"><div class="wrap"><div class="split"><div>${img(topicImages['plant-health-ipm'] || topicImages['nutrition-media'] || fallbackHero, 'Cannabis plant health diagnostic reference', { ratio: '4/3' })}</div><div><p class="eyebrow">Plant-health reasoning</p><h2>A symptom is evidence, not a diagnosis.</h2><p>Use symptom location and pattern, plant stage, environment, irrigation, roots, pH/EC when appropriate, recent changes, pest evidence, and progression together. Keep more than one possible cause until the evidence separates them.</p><div class="actions">${btn('/thc-grow-doc/', 'Use Grow Doc', true)}${btn('/yellow-leaves/', 'Yellow-leaves guide', false)}${btn(route('plant-health-ipm'), 'Plant Health & IPM', false)}</div></div></div></div></section>
  <section class="section"><div class="wrap"><div class="heading"><div><p class="eyebrow">Choose your goal</p><h2>Start with the question you are trying to answer.</h2></div><p>Four ways into one knowledge system—stage, problem, system, and skill—without making you learn the library structure before you can use it.</p></div><div class="path-grid"><article class="path"><span class="pill">Beginner</span><h3>I am learning to grow</h3><p>Build plant biology, environment, lighting, root-zone, stage, sanitation, and observation fundamentals in order.</p>${textLink('/learn/start-here/', 'Start beginner path')}</article><article class="path"><span class="pill">Plant health</span><h3>I am trying to diagnose a problem</h3><p>Start with evidence intake, then follow the clues into roots, environment, nutrition, pests, disease, or crop stage.</p>${textLink('/thc-grow-doc/', 'Start diagnosis')}</article><article class="path"><span class="pill">Control</span><h3>I want better environment & lighting</h3><p>Connect temperature, RH, leaf temperature, VPD, airflow, PPFD, DLI, photoperiod, and measurement.</p>${textLink(route('environment-vpd'), 'Open environment')}</article><article class="path"><span class="pill">Breeding</span><h3>I am documenting genetics or selections</h3><p>Study identity, phenotype, inheritance, filial generations, selection, uncertainty, and repeatable records.</p>${textLink(route('genetics-breeding'), 'Open genetics')}</article></div></div></section>
  <section class="section"><div class="wrap"><div class="heading"><div><p class="eyebrow">How THC teaches</p><h2>Every strong lesson should answer eight questions.</h2></div><p>Progressive disclosure keeps beginner answers simple without sacrificing professional depth.</p></div><div class="quick-reference"><article><strong>1 · What is it?</strong><p>Start with the short orientation.</p></article><article><strong>2 · What do I observe?</strong><p>Describe evidence before naming a cause.</p></article><article><strong>3 · What do I measure?</strong><p>Collect the smallest useful measurement set.</p></article><article><strong>4 · What explains it?</strong><p>Connect observation to mechanism.</p></article><article><strong>5 · What decision follows?</strong><p>Use bounded decision rules instead of folklore.</p></article><article><strong>6 · What can fool me?</strong><p>Expose confounders, errors, and evidence limits.</p></article><article><strong>7 · How do I verify it?</strong><p>Re-measure or re-observe after the change.</p></article><article><strong>8 · Where do I go deeper?</strong><p>Open the relevant tool, visual, course, or encyclopedia entry.</p></article></div></div></section>`;
  return rebaseWordPressDirectoryArtwork(css+'<style>'+directoryCSS+directoryHeaderCSS+dashboardCSS+'.dtf-learn-directory{background:#061008;color:#f4f8f4;padding:20px}.dtf-learn-directory section{margin:24px auto;max-width:1200px}</style><div class="dtf-learn-directory v3" data-dtf-layout="learn-v3" data-dtf-theme="botanical">'+renderDirectoryHeader('THC Lab',registry.directoryPresentation.header.searchRoute)+'<section class="tl-hero tl-hero--center tl-hero--compact" style="--tl-hero-image:url(&quot;' + heroImage + '&quot;)" aria-label="Search THC Lab"><div class="tl-hero__inner"><p class="tl-hero__lead">Explore plant science, educational courses, interactive atlases and tools.</p><form class="tl-search" action="/learn/search/" method="get" role="search" aria-label="THC Lab search"><input type="search" name="q" aria-label="Search the THC Lab" placeholder="Search the THC Lab…" autocomplete="off"><button type="submit">Search</button></form><nav class="tl-chips" aria-label="Popular searches"><span class="tl-chips__label">Popular searches</span><a class="tl-chip" href="/learn/search/?q=VPD">VPD</a><a class="tl-chip" href="/learn/search/?q=Lighting">Lighting</a><a class="tl-chip" href="/learn/search/?q=Nutrients">Nutrients</a><a class="tl-chip" href="/learn/search/?q=Pests">Pests</a><a class="tl-chip" href="/learn/search/?q=Breeding">Breeding</a></nav></div></section>'+overview+groups+learningPaths+mobileTabs+'</div>');
}

function findRelatedMedia(topic, count = 3) {
  const terms = [topic.title, ...(topic.keywords || [])].map(v => String(v).toLowerCase());
  const scored = media.filter(item => item?.source_url && !isRetiredMedia(item) && isApprovedLearningMedia(item)).map(item => {
    const hay = mediaText(item);
    const score = terms.reduce((sum, term) => sum + (term && hay.includes(term) ? Math.min(4, term.split(/\s+/).length + 1) : 0), 0);
    return { item, score };
  }).filter(row => row.score > 0).sort((a, b) => b.score - a.score);
  const unique = [];
  const seen = new Set();
  for (const row of scored) {
    if (seen.has(row.item.id)) continue;
    seen.add(row.item.id);
    unique.push(row.item);
    if (unique.length >= count) break;
  }
  if (!unique.length && topicImages[topic.id]) unique.push(topicImages[topic.id]);
  return unique;
}

const topicToolLinks = {
  'plant-biology': [['/atlas/','Plant Atlas','Inspect anatomy, systems, and structures beside the lesson.']],
  'genetics-breeding': [['/atlas/genetics-phenotype/','Genetics Atlas','Connect inheritance and phenotype concepts to plant biology.'],['/growlens/','GrowLens','Keep selection observations and repeatable records.']],
  'lifecycle-propagation': [['/atlas/seed-germination/','Seed & Germination Atlas','Review anatomy and early-development structures.'],['/growlens/','GrowLens','Record dates, stage changes, rooting, transplant, and acclimation.']],
  'environment-vpd': [['/vpd-chart/','VPD Chart','Calculate leaf-VPD context from temperature, RH, and leaf offset.'],['/growlens/','GrowLens','Track environmental trends and events.']],
  'lighting': [['/growlens/','GrowLens','Record PPFD, DLI, fixture state, and canopy observations.']],
  'water-ph-ec': [['/ph-meter/','pH Reference','Interpret calibrated pH readings in context.'],['/tds-meter/','TDS / EC Meter','Convert and preserve EC/PPM scale context.'],['/growlens/','GrowLens','Track irrigation, runoff, dryback, and meter readings.']],
  'nutrition-media': [['/ph-meter/','pH Reference','Keep pH chemistry separate from nutrient diagnosis.'],['/tds-meter/','TDS / EC Meter','Track conductivity without treating EC as nutrient identity.'],['/thc-grow-doc/','Grow Doc','Compare nutrient-like symptoms against root and environment look-alikes.']],
  'plant-health-ipm': [['/thc-grow-doc/','Grow Doc','Build an evidence-based differential before acting.'],['/atlas/diagnostics/','Diagnostic Atlas','Compare anatomy and symptom location.']],
  'training-canopy': [['/atlas/nodes-branching/','Branching Atlas','Review nodes, internodes, meristems, and branch structure.'],['/growlens/','GrowLens','Document before/after canopy measurements.']],
  'harvest-postharvest': [['/atlas/trichomes-resin/','Trichome Atlas','Inspect trichome biology without treating color alone as a harvest rule.'],['/growlens/','GrowLens','Track harvest batches, drying conditions, and observations.']],
  'outdoor': [['/growlens/','GrowLens','Record weather, irrigation, stage, and outdoor observations.']],
  'research-measurement': [['/growlens/','GrowLens','Preserve measurements, methods, timestamps, and outcomes.'],['/tools/','Reference Tools','Open pH, EC/TDS, VPD, and Atlas references.']],
  'general-reference': [['/tools/','Reference Tools','Open the core measurement and Atlas references.']]
};

function buildTopic(topic) {
  const visual = topicImages[topic.id] || fallbackHero;
  const related = findRelatedMedia(topic, 3);
  const keywords = (topic.keywords || []).slice(0, 5);
  const sectionId = (heading, index) => `topic-section-${String(index + 1).padStart(2, '0')}-${String(heading || '').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,42)}`;
  const lessonCards = (topic.sections || []).map((section, index) => {
    const id = sectionId(section.heading, index);
    return `<details class="lesson" id="${esc(id)}" data-progressive-disclosure="true"><summary><span class="pill">${String(index + 1).padStart(2, '0')}</span><span class="lesson-title">${esc(section.heading)}</span></summary><div class="lesson-body">${(section.paragraphs || []).map(p => `<p>${esc(p)}</p>`).join('')}${section.checkpoints?.length ? `<ul class="checks">${section.checkpoints.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}</div></details>`;
  }).join('');
  const toc = (topic.sections || []).map((section,index)=>`<a href="#${esc(sectionId(section.heading,index))}">${String(index+1).padStart(2,'0')} · ${esc(section.heading)}</a>`).join('');
  const topicLinks = topics.filter(item => item.id !== topic.id).slice(0, 6).map(item => `<a href="${esc(item.route)}">${esc(item.title)}</a>`).join('');
  const tools = (topicToolLinks[topic.id] || [['/tools/','Reference Tools','Open the cultivation reference desk.']]).map(([href,name,copy]) => `<a href="${esc(href)}" target="_blank" rel="noopener"><b>${esc(name)}</b><span>${esc(copy)}</span></a>`).join('');
  const scenarios = (topic.practiceScenarios || []).map((scenario,index) => `<article class="scenario-card"><span class="pill">Applied scenario ${String(index+1).padStart(2,'0')}</span><h3>${esc(scenario.title)}</h3><p>${esc(scenario.prompt)}</p><h4>Evidence to collect</h4><ul>${(scenario.evidenceToCollect||[]).map(item=>`<li>${esc(item)}</li>`).join('')}</ul><p class="success"><strong>Success check:</strong> ${esc(scenario.successCheck)}</p></article>`).join('');

  const references = (topic.references || []).map(ref => {
    const detail = [ref.organization, ref.year || ref.reviewed, ref.doi ? `DOI ${ref.doi}` : ''].filter(Boolean).join(' · ');
    const titleMarkup = ref.url
      ? `<h3><a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">${esc(ref.title || 'Reference')}</a></h3>`
      : `<h3>${esc(ref.title || 'Reference')}</h3>`;
    return `<article class="ref-card"><span class="pill">Reference</span>${titleMarkup}${detail ? `<p><strong>${esc(detail)}</strong></p>` : ''}${ref.note ? `<p>${esc(ref.note)}</p>` : ''}</article>`;
  }).join('');
  const guide = topic.referenceGuide || {};
  const journey = topic.learnerJourney || {};
  const guideBlock = (label, items) => Array.isArray(items) && items.length
    ? `<article><h3>${esc(label)}</h3><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></article>`
    : '';
  const fieldGuideMarkup = [
    guideBlock('Observe', guide.observe),
    guideBlock('Measure', guide.measure),
    guideBlock('Do not infer', guide.avoid)
  ].join('');
  const journeyList = (label, items) => Array.isArray(items) && items.length
    ? `<article class="decision-card"><h3>${esc(label)}</h3><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></article>`
    : '';
  const journeyMarkup = [
    journey.quickAnswer ? `<article class="decision-card quick"><span class="pill">Quick answer</span><h3>Start here</h3><p>${esc(journey.quickAnswer)}</p></article>` : '',
    journeyList('Observe', journey.observe),
    journeyList('Measure', journey.measure),
    journeyList('Decide', journey.decide),
    journey.visualRoles?.length ? `<article class="decision-card"><h3>Visuals should teach</h3><ul>${journey.visualRoles.map(item => `<li>${esc(item)}</li>`).join('')}</ul></article>` : '',
    journey.verify ? `<article class="decision-card verify"><span class="pill">Verification</span><h3>How to know the decision worked</h3><p>${esc(journey.verify)}</p></article>` : ''
  ].filter(Boolean).join('');
  const journeyTools = Array.isArray(journey.linkedTools) ? journey.linkedTools : [];


  return `${css}<div class="v3" data-dtf-topic="${esc(topic.id)}" data-dtf-theme="botanical">
  <section class="hero"><div class="wrap topic-hero"><div><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/learn/">Teaching Healthy Cultivation</a><span>›</span><span>${esc(topic.title)}</span></nav><p class="kicker">THC Subject Library</p><h1>${esc(topic.title)}</h1><p class="lede">${esc(topic.summary)}</p><div class="topic-meta"><span>${esc(String((topic.sections || []).length))} core sections</span>${keywords.map(word => `<span>${esc(word)}</span>`).join('')}</div><div class="actions">${btn('/learn/', 'All subjects', true)}${btn('/learn/infographics/', 'Visual library', false)}${btn('/learn/search/', 'Search education', false)}</div></div><div class="topic-hero">${img(visual, `${topic.title} educational visual`, { ratio: '1/1', eager: true })}</div></div></section>

  <section class="section"><div class="wrap"><div class="heading"><div><p class="eyebrow">Decision-first learning</p><h2>Know what to observe, measure, decide, and verify.</h2></div><p>Get the practical orientation first. Then open the deeper science only when the question needs it.</p></div>${journeyMarkup ? `<div class="decision-journey">${journeyMarkup}</div>` : ''}${journey.evidenceBoundary ? `<div class="evidence-boundary"><strong>Evidence boundary:</strong> ${esc(journey.evidenceBoundary)}</div>` : ''}${fieldGuideMarkup ? `<div class="field-guide">${fieldGuideMarkup}</div>` : ''}<div class="reference-desk">${tools}</div>${journeyTools.length ? `<div class="route-strip">${journeyTools.map(href => `<a href="${esc(href)}">Open related resource →</a>`).join('')}</div>` : ''}</div></section>

  <section class="section soft"><div class="wrap"><div class="heading"><div><p class="eyebrow">Core literature</p><h2>Build the model before making the decision.</h2></div><p>Use the section navigator to move through the topic as a reference instead of scanning a wall of equal-weight cards.</p></div><div class="topic-shell"><nav class="topic-toc" aria-label="${esc(topic.title)} section navigation"><strong>On this page</strong>${toc}</nav><div class="lesson-grid">${lessonCards}</div></div></div></section>

  ${scenarios ? `<section class="section"><div class="wrap"><div class="heading"><div><p class="eyebrow">Applied practice</p><h2>Use the evidence before choosing the answer.</h2></div><p>These scenarios train the same reasoning used in cultivation work: define the question, collect comparable evidence, make a bounded decision, and state what would verify it.</p></div><div class="scenario-grid">${scenarios}</div></div></section>` : ''}

  <section class="section"><div class="wrap"><div class="heading"><div><p class="eyebrow">Visual references</p><h2>Use images to clarify structure, pattern, and measurement.</h2></div><p>Only approved role-specific visuals appear here. If a visual has not passed subject and responsive review, the literature remains available without filler imagery.</p></div>${related.length ? `<div class="visual-grid">${related.map(item => `<figure class="visual"><a href="/learn/infographics/">${img(item, `${topic.title} visual reference`, { ratio: '4/3' })}</a><figcaption>${esc(plain(rendered(item.title)) || topic.title)}</figcaption></figure>`).join('')}</div>` : `<div class="ref-card"><span class="pill">Visual production</span><h3>Role-specific references are being rebuilt for this subject.</h3><p>The old generic infographic family is intentionally not used as a placeholder. Open the Visual Reference Library to see the production slots defined for this subject.</p>${textLink('/learn/infographics/','Open visual reference library')}</div>`}<div class="actions light-actions">${btn('/learn/infographics/', 'Open visual reference library', true)}</div></div></section>

  ${references ? `<section class="section soft"><div class="wrap"><div class="heading"><div><p class="eyebrow">Sources & further reading</p><h2>Follow the framework behind the lesson.</h2></div><p>References support the scientific model and measurement approach; they are not used as a substitute for crop-specific measurements or local legal requirements.</p></div><div class="ref-grid">${references}</div></div></section>` : ''}

  <section class="section dark"><div class="wrap"><div class="heading"><div><p class="eyebrow">Continue learning</p><h2>Move sideways only when the evidence calls for it.</h2></div><p>Related THC subjects remain one click away without overwhelming the page with another full catalog.</p></div><div class="route-strip">${topicLinks}</div><div class="actions">${btn('/thc-grow-doc/', 'Use Grow Doc', true)}${btn('/growlens/', 'Document in GrowLens', false)}${btn('/community/', 'Discuss with community', false)}</div></div></section>
  </div>`;
}

async function flushCacheBestEffort() {
  const endpoint = `${siteUrl}/wp-json/hostinger-ai-assistant/v1/mcp`;
  let session = '';
  const rpc = async payload => {
    const h = { Authorization: auth, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' };
    if (session) h['Mcp-Session-Id'] = session;
    const response = await fetch(endpoint, { method: 'POST', headers: h, body: JSON.stringify(payload), signal: AbortSignal.timeout(45_000) });
    const next = response.headers.get('mcp-session-id') || response.headers.get('Mcp-Session-Id');
    if (next) session = next;
    const text = await response.text();
    let body = null;
    try { body = JSON.parse(text); } catch {
      for (const line of text.split(/\r?\n/)) if (line.startsWith('data:')) { try { body = JSON.parse(line.slice(5).trim()); break; } catch {} }
    }
    if (!response.ok || !body || body.error) throw new Error(`MCP ${response.status}`);
    return body;
  };
  for (const version of ['2025-06-18', '2025-03-26', '2024-11-05']) {
    try {
      session = '';
      await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: version, capabilities: {}, clientInfo: { name: 'DTFLearningV3', version: '1.0.0' } } });
      try { await rpc({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }); } catch {}
      const result = await rpc({ jsonrpc: '2.0', id: crypto.randomInt(1000, 999999), method: 'tools/call', params: { name: 'hostinger-ai-assistant-litespeed-cache-flush', arguments: {} } });
      if (result?.result?.isError === true) throw new Error('cache tool error');
      return true;
    } catch {}
  }
  return false;
}

async function publicCheck(path, marker) {
  const url = `${siteUrl}${path}${path.includes('?') ? '&' : '?'}dtf_v3=${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const response = await fetch(url, { redirect: 'follow', headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'DTFSeeds-Learning-V3-Verify/1.0' }, signal: AbortSignal.timeout(45_000) });
  const html = await response.text();
  return { path, status: response.status, marker, markerFound: html.includes(marker), bytes: html.length };
}

const home = await ensurePage('home', 'DTF Genetics | Dream the Future');
const learn = await ensurePage('learn', 'Teaching Healthy Cultivation');
const homeMarkup = await buildHome();
if (/href\s*=\s*["']\/(?:shop|product|cart|checkout)(?:\/|\?|["'])/i.test(homeMarkup)) {
  throw new Error('Seed-sales hold: refusing to republish purchasing links in the WordPress homepage');
}
if (!homeMarkup.includes('Seed sales temporarily on hold')) {
  throw new Error('Seed-sales hold: refusing to republish a homepage without the visible hold notice');
}
if (!homeMarkup.includes('data-dtf-home-design="thc-lab-v1"') ||
    !homeMarkup.includes('class="dtf-directory-grid"') ||
    !homeMarkup.includes('href="/learn/"') ||
    /(?:release-grid|release-card|dtf-release-card-image|Current releases|Featured genetics)/i.test(homeMarkup)) {
  throw new Error('Seed-sales hold: refusing to publish stale homepage seed listings or an unrecognized THC Lab design');
}
await updatePage(home, homeMarkup, 'DTF Genetics | Dream the Future');

const topicResults = [];
for (const topic of topics) {
  const slug = String(topic.route || '').split('/').filter(Boolean).pop();
  if (!slug) throw new Error(`Topic ${topic.id} has no usable route`);
  const page = await ensurePage(slug, topic.title, learn.id || 0);
  await updatePage(page, buildTopic(topic), topic.title);
  topicResults.push({ id: topic.id, slug, pageId: page.id || null, route: topic.route });
}

// Do not replace the Learn root if any prerequisite subject write failed.
await updatePage(learn, await buildLearn(), 'Teaching Healthy Cultivation');

const cacheFlushed = apply ? await flushCacheBestEffort() : false;
const checks = [];
if (apply) {
  checks.push(await publicCheck('/', 'data-dtf-layout="home-v3"'));
  checks.push(await publicCheck('/learn/', 'data-dtf-layout="learn-v3"'));
  for (const topic of topics) checks.push(await publicCheck(topic.route, `data-dtf-topic="${topic.id}"`));
  const failures = checks.filter(check => check.status !== 200 || !check.markerFound);
  if (failures.length) throw new Error(`Visitor verification failed: ${failures.map(item => `${item.path}:${item.status}:${item.markerFound}`).join(', ')}`);
}

const report = {
  generatedAt: new Date().toISOString(),
  siteUrl,
  apply,
  backupDir,
  mediaCount: media.length,
  topicCount: topics.length,
  cacheFlushed,
  topicResults,
  checks,
  selectedImages: Object.fromEntries(Object.entries(topicImages).map(([id, item]) => [id, item ? { id: item.id, url: item.source_url, title: plain(rendered(item.title)) } : null]))
};
await writeFile(join(backupDir, 'learning-v3-report.json'), `${JSON.stringify(report, null, 2)}\n`);
await writeFile(join(backupRoot, 'learning-v3-backup-path.txt'), `${backupDir}\n`);
console.log(JSON.stringify(report, null, 2));
