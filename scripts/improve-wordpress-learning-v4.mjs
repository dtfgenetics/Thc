import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';

const siteUrl = (process.env.WP_SITE_URL || 'https://dtfseeds.com').replace(/\/$/, '');
const username = process.env.WP_API_USERNAME || '';
const password = process.env.WP_API_PASSWORD || '';
const apply = String(process.env.APPLY_LEARNING_V4 || '').toLowerCase() === 'true';
const backupRoot = process.env.BACKUP_ROOT || '/tmp/dtf-learning-v4';

if (!username || !password) throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');

const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const headers = { Authorization: auth, Accept: 'application/json', 'User-Agent': 'DTFSeeds-Learning-Hierarchy/4.4' };
const stamp = new Date().toISOString().replace(/[-:.]/g, '').replace('Z', 'Z');
const backupDir = join(backupRoot, `learning-v4-${stamp}`);
await mkdir(backupDir, { recursive: true });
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

function stripStyle(content, id) {
  return String(content || '').replace(new RegExp(`<style\\s+id=["']${id}["'][^>]*>[\\s\\S]*?<\\/style>`, 'gi'), '').trimStart();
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

const styleId = 'dtf-learning-v4';
const startMarker = '<!-- DTF-LEARN-GUIDED-V4-START -->';
const endMarker = '<!-- DTF-LEARN-GUIDED-V4-END -->';
const goalHeading = 'Start with the question you are trying to answer.';
const mapHeading = 'See how the systems connect before you go deep.';

const styles = `<style id="${styleId}">
.v3 .learning-map-v4{position:relative;overflow:hidden;padding-block:clamp(46px,6vw,70px)!important;background:linear-gradient(180deg,#f7f4ea 0%,#eef2e9 100%)}
.v3 .learning-map-v4:after{content:"";position:absolute;width:300px;height:300px;right:-190px;bottom:-210px;border:1px solid rgba(214,183,92,.16);border-radius:50%;box-shadow:0 0 0 42px rgba(214,183,92,.025),0 0 0 84px rgba(214,183,92,.016);pointer-events:none}
.v3 .learning-map-v4 .heading{margin-bottom:clamp(22px,3vw,32px)!important}
.v3 .learning-map-grid{position:relative;z-index:1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid rgba(16,43,26,.15);border-bottom:1px solid rgba(16,43,26,.15)}
.v3 .learning-map-step{position:relative;display:grid;grid-template-columns:38px minmax(0,1fr);grid-template-rows:auto auto auto;column-gap:13px;padding:20px 20px 20px 0;border-bottom:1px solid rgba(16,43,26,.11);min-width:0}
.v3 .learning-map-step:nth-child(-n+3){border-top:0}
.v3 .learning-map-step:nth-last-child(-n+3){border-bottom:0}
.v3 .learning-map-step:not(:nth-child(3n+1)){padding-left:20px;border-left:1px solid rgba(16,43,26,.11)}
.v3 .learning-map-step b{grid-row:1 / span 3;display:grid;place-items:center;width:34px;height:34px;margin:1px 0 0;border-radius:10px;background:#173b27;color:#efd786;font-size:.72rem;line-height:1;letter-spacing:.05em;box-shadow:none}
.v3 .learning-map-step h3{margin:0 0 4px;font-size:1.02rem;line-height:1.2;letter-spacing:-.02em}
.v3 .learning-map-step p{margin:0;color:var(--v3-muted);font-size:.86rem;line-height:1.48}
.v3 .learning-map-step .v3-text-link{grid-column:2;display:inline-flex;width:max-content;margin-top:7px;font-size:.84rem}
.v3 .learning-map-cue{position:relative;z-index:1;display:flex;gap:7px;align-items:baseline;margin-top:18px;padding:0;color:#405448;font-size:.9rem;line-height:1.58;background:transparent;border:0;box-shadow:none}
.v3 .learning-map-cue strong{color:var(--v3-ink)}
.v3 .learning-map-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
.v3 .learning-map-actions a{display:inline-flex;align-items:center;min-height:44px;padding:10px 16px;border:1px solid #316246;border-radius:10px;background:#173b27;color:#fff;text-decoration:none;font-size:.9rem;font-weight:750}
.v3 .learning-map-actions a:last-child{background:transparent;color:#173b27}
.v3 .learning-map-actions a:hover{box-shadow:0 0 0 2px rgba(23,59,39,.15)}
.v3 .learning-map-actions a:focus-visible{outline:3px solid #26784a;outline-offset:3px}
@media(max-width:900px){.v3 .learning-map-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.v3 .learning-map-step:nth-last-child(-n+3){border-bottom:1px solid rgba(16,43,26,.11)}.v3 .learning-map-step:nth-last-child(-n+2){border-bottom:0}.v3 .learning-map-step:not(:nth-child(3n+1)){padding-left:0;border-left:0}.v3 .learning-map-step:nth-child(even){padding-left:18px;border-left:1px solid rgba(16,43,26,.11)}}
@media(max-width:620px){.v3 .learning-map-v4{padding-block:44px!important}.v3 .learning-map-grid{grid-template-columns:1fr;border-bottom:0}.v3 .learning-map-step,.v3 .learning-map-step:nth-child(even){padding:16px 0!important;border-left:0!important;border-bottom:1px solid rgba(16,43,26,.11)!important}.v3 .learning-map-step:last-child{border-bottom:0!important}.v3 .learning-map-step p{font-size:.9rem}.v3 .learning-map-cue{display:block;margin-top:16px;font-size:.88rem}.v3 .learning-map-cue strong{display:block;margin-bottom:3px}}
</style>`;

const mapMarkup = `${startMarker}
<section class="section learning-map-v4" id="learning-map" data-dtf-learning-map="v4"><div class="wrap">
  <div class="heading"><div><p class="eyebrow">Learning map</p><h2>${mapHeading}</h2></div><p>Cultivation decisions are connected. Move from plant biology into environment, roots, management, plant health, and finish quality without treating each topic like an isolated trick.</p></div>
  <div class="learning-map-grid" aria-label="Teaching Healthy Cultivation connected learning map">
    <article class="learning-map-step"><b>01</b><h3>Plant</h3><p>Biology, anatomy, lifecycle and plant response.</p><a class="v3-text-link" href="/learn/plant-biology/">Plant biology <span aria-hidden="true">→</span></a></article>
    <article class="learning-map-step"><b>02</b><h3>Environment</h3><p>Temperature, RH, VPD, airflow, light and CO₂ context.</p><a class="v3-text-link" href="/learn/environment-vpd/">Environment <span aria-hidden="true">→</span></a></article>
    <article class="learning-map-step"><b>03</b><h3>Root zone</h3><p>Water, media, oxygen, pH, EC and irrigation behavior.</p><a class="v3-text-link" href="/learn/water-ph-ec/">Root-zone science <span aria-hidden="true">→</span></a></article>
    <article class="learning-map-step"><b>04</b><h3>Manage</h3><p>Propagation, training, canopy, stage work and records.</p><a class="v3-text-link" href="/learn/training-canopy/">Crop management <span aria-hidden="true">→</span></a></article>
    <article class="learning-map-step"><b>05</b><h3>Protect</h3><p>Prevention, scouting, differential diagnosis and IPM.</p><a class="v3-text-link" href="/learn/ipm/">Plant health &amp; IPM <span aria-hidden="true">→</span></a></article>
    <article class="learning-map-step"><b>06</b><h3>Finish &amp; improve</h3><p>Harvest, post-harvest, genetics, evidence and iteration.</p><a class="v3-text-link" href="/learn/harvest-postharvest/">Harvest &amp; quality <span aria-hidden="true">→</span></a></article>
  </div>
  <div class="learning-map-cue"><strong>Use this as a loop, not a checklist.</strong><span>Enter where your question is, move backward to what could be driving it, then forward to the measurement or decision that tests it.</span></div>
  <nav class="learning-map-actions" aria-label="Explore more ways to learn"><a href="/learn/search/">Search all education <span aria-hidden="true">→</span></a><a href="/learn/encyclopedia/">Browse the encyclopedia <span aria-hidden="true">→</span></a></nav>
</div></section>
${endMarker}`;

const pages = await request('/wp-json/wp/v2/pages?slug=learn&context=edit&per_page=10');
if (!Array.isArray(pages) || pages.length !== 1) throw new Error(`Expected exactly one Learn page, found ${Array.isArray(pages) ? pages.length : 'invalid response'}`);
const page = pages[0];
await writeFile(join(backupDir, `learn-page-${page.id}-before.json`), `${JSON.stringify(page, null, 2)}\n`);

let content = raw(page.content);
content = stripStyle(content, styleId);
// Remove the entire owned disclosure, including expanded references nested inside it.
content = content.replace(/<details class="dtf-learning-map-disclosure">[\s\S]*?<\/details>/g, '');
content = stripMarked(content, startMarker, endMarker);

const directoryLayout = content.includes('class="dtf-learn-directory"') && content.includes('data-dtf-layout="learn-v3"');
const foundationHeading = 'Three systems explain most downstream decisions.';
if (directoryLayout) {
  if (!content.includes('class="dtf-directory-grid"')) throw new Error('Learning directory missing navigation');
  const disclosure = '<details class="dtf-learning-map-disclosure"><summary>Explore the connected learning map</summary>'+mapMarkup+'</details>';
  content = styles + '\n' + content + '\n' + disclosure;
} else {
if (!content.includes('class="v3"') || !content.includes('data-dtf-layout="learn-v3"') || !content.includes('dtf-learning-v3-style')) {
  throw new Error('Canonical Learning Experience V3 markers were not found; refusing to modify an unknown Learn layout.');
}

const goalHeadingAt = content.indexOf(goalHeading);
if (goalHeadingAt < 0) throw new Error(`Learn goal heading was not found: ${goalHeading}`);
const goalSectionStart = content.lastIndexOf('<section', goalHeadingAt);
const goalSectionEnd = content.indexOf('</section>', goalHeadingAt);
if (goalSectionStart < 0 || goalSectionEnd < 0 || goalSectionEnd <= goalSectionStart) throw new Error('Could not resolve the Learn goal chooser section.');
const goalSectionEndExclusive = goalSectionEnd + '</section>'.length;
const goalSection = content.slice(goalSectionStart, goalSectionEndExclusive);
for (const anchor of ['Choose your goal', 'path-grid', '/learn/start-here/', '/thc-grow-doc/']) {
  if (!goalSection.includes(anchor)) throw new Error(`Learn goal chooser is missing expected anchor: ${anchor}`);
}


const foundationAt = content.indexOf(foundationHeading, goalSectionEndExclusive);
if (foundationAt < 0) throw new Error(`Foundation section was not found: ${foundationHeading}`);
const foundationSectionStart = content.lastIndexOf('<section', foundationAt);
if (foundationSectionStart < goalSectionEndExclusive) throw new Error('Foundation section resolved before the goal chooser ended.');

content = `${styles}\n${content.slice(0, goalSectionEndExclusive)}\n${mapMarkup}\n${content.slice(goalSectionEndExclusive).trimStart()}`;

for (const required of [styleId, 'data-dtf-learning-map="v4"', goalHeading, mapHeading, foundationHeading, '/learn/plant-biology/', '/learn/environment-vpd/', '/learn/water-ph-ec/', '/learn/training-canopy/', '/learn/ipm/', '/learn/harvest-postharvest/']) {
  if (!content.includes(required)) throw new Error(`Learning V4 build is missing required marker: ${required}`);
}

const goalPosition = content.indexOf(goalHeading);
const mapPosition = content.indexOf(mapHeading);
const foundationPosition = content.indexOf(foundationHeading);
if (!(goalPosition < mapPosition && mapPosition < foundationPosition)) {
  throw new Error(`Learning hierarchy order is invalid: goal=${goalPosition}, map=${mapPosition}, foundation=${foundationPosition}`);
}

}
const verificationMarkers = [styleId, 'data-dtf-learning-map="v4"', mapHeading, ...(directoryLayout ? ['class="dtf-directory-grid"'] : [goalHeading, foundationHeading])];
for (const marker of verificationMarkers) if (!content.includes(marker)) throw new Error('Learning V4 missing '+marker);

if (apply) {
  await request(`/wp-json/wp/v2/pages/${page.id}`, { method: 'POST', body: JSON.stringify({ content, status: 'publish' }) });

  let verified = false;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    const response = await fetch(`${siteUrl}/learn/?dtf_learning_v4=${Date.now()}-${attempt}`, {
      headers: { 'Cache-Control': 'no-cache, no-store, max-age=0', Pragma: 'no-cache' },
      redirect: 'follow',
      signal: AbortSignal.timeout(60_000)
    });
    const html = await response.text();
    if (response.ok && html.includes('data-dtf-layout="learn-v3"') && verificationMarkers.every(marker => html.includes(marker))) {
      verified = true;
      break;
    }
    await sleep(3500);
  }
  if (!verified) throw new Error('Live Learn page did not expose the canonical Learning V3 + connected Learning V4 map after publication.');
}

const report = {
  generatedAt: new Date().toISOString(),
  siteUrl,
  apply,
  backupDir,
  pageId: page.id,
  sourceBytes: raw(page.content).length,
  outputBytes: content.length,
  canonicalOwner: 'Learning Experience V3',
  guidedHierarchy: true,
  insertionAnchor: goalHeading,
  learningMapSteps: 6
};
await writeFile(join(backupDir, 'learning-v4-report.json'), `${JSON.stringify(report, null, 2)}\n`);
await writeFile(join(backupRoot, 'learning-v4-backup-path.txt'), `${backupDir}\n`);
console.log(JSON.stringify(report, null, 2));
