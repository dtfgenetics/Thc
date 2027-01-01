import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('scripts/rebuild-wordpress-learning-experience-v3.mjs', 'utf8');
const start = source.indexOf('async function buildHome()');
const end = source.indexOf('function buildLearn(', start);
assert(start >= 0 && end > start);
const home = source.slice(start,end);
assert.match(home, /site\/wordpress\/pages\/home\.html/);
assert.match(source, /const homeMarkup = await buildHome\(\)/);
assert.match(source, /Seed-sales hold: refusing to republish purchasing links/);
assert.match(source, /Seed-sales hold: refusing to republish a homepage without the visible hold notice/);
assert.match(source, /Seed-sales hold: refusing to publish stale homepage seed listings/);
assert.match(source, /await updatePage\(home, homeMarkup,/);
console.log('Learning V3 Home publisher reads and validates canonical sales-hold source.');
const imageStart = source.indexOf('function img(');
const imageEnd = source.indexOf('\nfunction btn(', imageStart);
assert(imageStart >= 0 && imageEnd > imageStart);
const renderImage = new Function('esc', 'imageUrl', 'imageAlt', source.slice(imageStart, imageEnd) + '\nreturn img;')(
  value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;'),
  item => item.url,
  (_item, fallback) => fallback
);
const image = { url: 'https://cdn.shopify.com/s/files/1/example/card.jpg?v=123' };
const responsive = renderImage(image, 'Reviewed card', { sizes: '370px', eager: true });
assert.match(responsive, /src="[^"]+v=123&amp;width=640"/);
assert.match(responsive, /srcset="[^"]+width=320 320w,[^"]+width=960 960w"/);
assert.match(responsive, /sizes="370px" alt="Reviewed card" loading="eager" fetchpriority="high"/);
assert.doesNotMatch(renderImage(image, 'Other page'), /srcset=|width=/);
const media = { url: 'https://dtfseeds.com/wp-content/uploads/card.jpg' };
assert.doesNotMatch(renderImage(media, 'Local image', { sizes: '370px' }), /srcset=|width=/);
const wrapper = readFileSync('scripts/run-learning-v3-production.mjs','utf8');
assert.match(wrapper, /Learning V3 canonical THC Lab homepage source contract drifted/);
assert.doesNotMatch(wrapper,/reviewedGeneticsHero|mangoRegular: reviewedGeneticsMedia/);
const finalizer = readFileSync('scripts/fix-wordpress-home-release-visuals.mjs','utf8');
assert.match(finalizer,/verifyHomeSalesHold\(rendered\(home.content\)\)/);
assert.match(finalizer,/mutation: false/);
assert.doesNotMatch(finalizer,/method:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i);
console.log('Educational responsive image renderer preserved; active Home guard performs no writes.');
