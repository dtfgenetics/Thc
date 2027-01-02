import assert from 'node:assert/strict';
import {
  assertCanonicalHeaderAssets,
  assertPublicHeaderNavigation,
  PUBLIC_HEADER_NAV,
  replaceShell,
} from './lib/wordpress-shared-shell-reconcile.mjs';
import { getWordPressSafeInlineScriptTag } from './lib/wordpress-safe-inline-script.mjs';
import { getWordPressSitewideHeaderBlock, SITEWIDE_HEADER_SCRIPT_TAG, SITEWIDE_HEADER_STYLE_TAG, SITEWIDE_MOBILE_POLISH_STYLE_TAG } from './lib/sitewide-header-template-v6.mjs';

const original=`
<style id="dtf-commerce-archive-style">.shop{display:grid}</style>
<style id="dtf-content-density-v1-style">old</style>
<script id="dtf-content-density-v1-script">if(open&#038;&#038;headingTitle){}</script>
<script id="dtf-sitewide-visual-repair-v2-script">if(card&#038;&#038;image){}</script>
<header class="legacy">Old header</header>
<p>Seeds &amp; education</p>`;

const replacement=`<!-- wp:html -->
<style id="dtf-content-density-v1-style">new</style>
<header data-dtf-shell="header-v6">Canonical header</header>
<script id="dtf-sitewide-header-v6-script">(()=>{const open=true;if(open&&document.body){}})();</script>
<script id="dtf-content-density-v1-script">(()=>{const open=true;if(open&&document.body){}})();</script>
<script id="dtf-sitewide-visual-repair-v2-script">(()=>{const card=true;if(card&&document.body){}})();</script>
<!-- /wp:html -->`;

const reconciled=replaceShell(original,'header',replacement);
assertCanonicalHeaderAssets(reconciled);
assert.match(reconciled,/dtf-commerce-archive-style/);
assert.match(reconciled,/Seeds &amp; education/);
assert.doesNotMatch(reconciled,/open&#038;&#038;headingTitle/);
assert.equal((reconciled.match(/id="dtf-content-density-v1-script"/g)||[]).length,1);
assert.equal((reconciled.match(/id="dtf-sitewide-visual-repair-v2-script"/g)||[]).length,1);

assert.throws(
  ()=>assertCanonicalHeaderAssets(reconciled.replace('open&&document.body','open&#038;&#038;document.body')),
  /HTML-entity corruption/,
);
assert.throws(
  ()=>assertCanonicalHeaderAssets(`${reconciled}<script id="dtf-sitewide-header-v6-script">true;</script>`),
  /Expected exactly one dtf-sitewide-header-v6-script/,
);

const originalSource=`(()=>{const open=true;if(open&&document.body){document.body.dataset.test='Seeds & education';}})();`;
const safeTag=getWordPressSafeInlineScriptTag('dtf-wordpress-safe-script',originalSource);
const wrapper=safeTag.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1]||'';
const payload=wrapper.match(/atob\('([^']+)'\)/)?.[1]||'';
assert.ok(wrapper);
assert.ok(payload);
assert.doesNotMatch(wrapper,/&/);
assert.equal(Buffer.from(payload,'base64').toString('utf8'),originalSource);
new Function(wrapper);
new Function(Buffer.from(payload,'base64').toString('utf8'));

for(const token of ['.dtf-global-icon{width:44px!important;height:44px!important', '.dtf-global-menu{min-width:44px!important;height:44px!important']){
  assert.ok(`${SITEWIDE_HEADER_STYLE_TAG}${SITEWIDE_MOBILE_POLISH_STYLE_TAG}`.includes(token), `Missing touch target: ${token}`);
}
assert.doesNotMatch(SITEWIDE_MOBILE_POLISH_STYLE_TAG,/\.dtf-global-icon\{width:(?:3[0-9]|4[0-3])px!important/);
assert.doesNotMatch(SITEWIDE_MOBILE_POLISH_STYLE_TAG,/\.dtf-global-menu\{min-width:(?:3[0-9]|4[0-3])px!important/);

for(const id of ['dtf-sitewide-header-v6-script','dtf-content-density-v1-script','dtf-sitewide-visual-repair-v2-script']){
  const scripts=[...SITEWIDE_HEADER_SCRIPT_TAG.matchAll(new RegExp(`<script\\b[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/script>`,'gi'))];
  assert.equal(scripts.length,1);
  assert.doesNotMatch(scripts[0][1],/&/);
  new Function(scripts[0][1]);
}

console.log(JSON.stringify({ok:true,scenarios:['bare-header-with-corrupted-owned-scripts','wordpress-safe-inline-script','sitewide-header-44px-touch-targets']}));

const generatedHeader=getWordPressSitewideHeaderBlock();
assert.deepEqual(assertPublicHeaderNavigation(generatedHeader),PUBLIC_HEADER_NAV);
assertCanonicalHeaderAssets(generatedHeader);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('</nav>','<a href="/shop/">Shop</a></nav>')),/Unexpected canonical primary navigation/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('</header>','<a href="/?add-to-cart=123">Buy</a></header>')),/Sales-hold header/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('>Academy</a>','>Learn</a>')),/Invalid dropdown parent|Unexpected canonical primary navigation/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('aria-label="Search DTF Genetics"','aria-label="Cart"')),/Cart utility/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('</header>','<a href="/my-account/">Account</a></header>')),/Sales-hold header/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('href="/tools/#measure"','href="/tools/#wrong"')),/Unexpected canonical dropdown navigation/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('href="/tools/#measure" data-dtf-nav-secondary="true"','href="/tools/#measure"')),/Unmarked dropdown destination/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('More THC Lab destinations','More Academy destinations')),/Invalid dropdown parent/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('</nav>','<a href="/shop/" data-dtf-nav-secondary="true">Shop</a></nav>')),/Unexpected canonical primary navigation/);
assert.throws(()=>assertPublicHeaderNavigation(generatedHeader.replace('/tools/#measure','/shop/')),/Unexpected canonical dropdown navigation|Sales-hold header/);
assert.deepEqual(assertPublicHeaderNavigation(generatedHeader.replaceAll('href="/','href="https://dtfseeds.com/'),{siteUrl:'https://dtfseeds.com'}),PUBLIC_HEADER_NAV);
console.log('Actual generated WordPress header and suspended-commerce navigation regression checks passed.');
