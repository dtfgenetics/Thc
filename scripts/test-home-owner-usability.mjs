import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {loadDirectoryPresentation,renderDirectoryGrid,directoryCSS,renderDirectoryHeader,directoryHeaderCSS,rebaseWordPressDirectoryArtwork} from './lib/directory-presentation.mjs';
import { verifyHomeSalesHold } from './verify-home-release-artwork.mjs';

const path = process.argv[2] || 'scripts/rebuild-wordpress-learning-experience-v3.mjs';
const source = readFileSync(path, 'utf8');
const start = source.indexOf('async function buildHome()');
const end = source.indexOf('async function buildLearn(', start);
assert.ok(start >= 0 && end > start);
const renderer = source.slice(start, end);
// Execute the actual (possibly owner-transformed) function with a real canonical source read.
const build = new Function('readFile','join','process','loadDirectoryPresentation','renderDirectoryGrid','directoryCSS','renderDirectoryHeader','directoryHeaderCSS','rebaseWordPressDirectoryArtwork',renderer+'\nreturn buildHome();');
const html = await build(readFile,join,process,loadDirectoryPresentation,renderDirectoryGrid,directoryCSS,renderDirectoryHeader,directoryHeaderCSS,rebaseWordPressDirectoryArtwork);
// The duplicate "DTF Seeds" title strip (search icon + hamburger) was removed; the shared header owns search and navigation.
assert.doesNotMatch(html,/class="(?:dtf-)?directory-header"|aria-label="Open navigation menu"|<h1>DTF Seeds<\/h1>/);
assert.equal((html.match(/<h1\b/g)||[]).length,1,'Homepage must expose exactly one h1');
assert.match(html,/<h1 class="thc-lab-title" id="thc-lab-title">/);
assert.equal(await build(readFile,join,process,loadDirectoryPresentation,renderDirectoryGrid,directoryCSS,renderDirectoryHeader,directoryHeaderCSS,rebaseWordPressDirectoryArtwork),html,'Owner output must be deterministic');
assert.ok(verifyHomeSalesHold(html).ok, 'Owner output must pass the visitor sales-hold contract');
assert.match(source,/const homeMarkup = await buildHome\(\)/);
assert.match(source,/refusing to publish stale homepage seed listings/);
assert.match(source,/await updatePage\(home, homeMarkup,/);
const nav=html.match(/<nav class="dtf-directory-grid"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
assert.ok(nav);
assert.doesNotMatch(html,/src=["']\/directory-artwork\//);
assert.match(html,/\.wp-block-post-content\.is-layout-constrained>\.dtf-home-v2,\.dtf-home-v2\{width:100%!important;max-width:none!important/);
assert.equal((nav.match(/<img src="\/wp-content\/uploads\//g)||[]).length,6,'Every Home tile must render its actual artwork');
for(const route of ['/learn/','/seeds/','/games/','/community/','/gallery/','/about/']) assert.ok(nav.includes('href="'+route+'"'), 'Missing visitor route '+route);
assert.match(html,/role="status">Seed sales temporarily on hold/);
assert.match(html,/data-dtf-layout="home-v3"/);
assert.match(html,/data-dtf-home-design="thc-lab-v1"/);
assert.doesNotMatch(html,/Current releases|Featured genetics|release-grid|release-card/);
console.log('Home owner uses canonical THC Lab source with all core destinations and no listings: '+path);

const visual = readFileSync('scripts/apply-learning-visual-v1.mjs','utf8');
const markStart = visual.indexOf('function markRoot(');
const markEnd = visual.indexOf('\nconst sharedCss',markStart);
const mark = new Function(visual.slice(markStart,markEnd)+'\nreturn markRoot;')();
const marked=mark(html,'home-v3');
assert.match(marked,/data-dtf-home-design="thc-lab-v1" data-dtf-visual="v1"/);
assert.equal(mark(marked,'home-v3'),marked,'Visual owner must be idempotent');
assert.ok(verifyHomeSalesHold(marked).ok);
console.log('Visual owner preserves the canonical sales-hold homepage.');
