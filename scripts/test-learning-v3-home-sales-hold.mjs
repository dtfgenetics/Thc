import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('scripts/rebuild-wordpress-learning-experience-v3.mjs', 'utf8');
const start = source.indexOf('function buildHome()');
const end = source.indexOf('function buildLearn(', start);
assert(start >= 0 && end > start, 'Learning V3 homepage renderer boundaries must be present');
const home = source.slice(start, end);

assert.match(home, /Seed sales are temporarily on hold/i, 'The homepage must communicate the sales hold');
assert.match(home, /role="status">Seed sales temporarily on hold/, 'Hold CTA must be visible and non-clickable');
assert.doesNotMatch(home, /btn\(['"]\/(?:shop|cart|checkout|product)\//i, 'Homepage must not render purchasing buttons');
assert.doesNotMatch(home, /href=["']\/(?:shop|cart|checkout|product)\//i, 'Homepage must not render purchasing anchors');
assert.match(home, /btn\('\/seeds\/', 'Read genetics context', true\)/, 'Retain the genetics library CTA');
for (const route of ['/seeds/blue-mango/', '/seeds/blue-bubblegum/']) {
  assert(home.includes("href: '" + route + "'"), 'Breeding cards must link to informational genetics routes: ' + route);
}
assert.match(source, /const homeMarkup = buildHome\(\)/, 'Publisher must build once before checking its HTML');
assert.match(source, /Seed-sales hold: refusing to republish purchasing links/, 'Publisher must reject purchasing links at runtime');
assert.match(source, /Seed-sales hold: refusing to republish a homepage without the visible hold notice/, 'Publisher must require a visible hold notice');
assert.match(source, /await updatePage\(home, homeMarkup,/, 'Publisher must publish exactly the checked homepage HTML');
console.log('Learning V3 Home publisher sales-hold regression test passed.');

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
const wrapper = readFileSync('scripts/run-learning-v3-production.mjs', 'utf8');
assert.match(wrapper, /img\(reviewedGeneticsHero,[^\n]+sizes:/);
assert.match(home, /releaseCard\(/);
assert.match(source, /ratio: '16\/10', sizes: /);
console.log('Responsive Home images preserve originals and loading semantics.');
const finalizer = readFileSync('scripts/fix-wordpress-home-release-visuals.mjs', 'utf8');
const finalStart = finalizer.indexOf('function releaseImage(');
const finalEnd = finalizer.indexOf('\nfunction replaceReleaseImage(', finalStart);
assert(finalStart >= 0 && finalEnd > finalStart);
const renderRelease = new Function('esc', finalizer.slice(finalStart, finalEnd) + '\nreturn releaseImage;')(
  value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
);
const release = renderRelease(image.url, { altText: 'Reviewed card', expectedWidth: 800, expectedHeight: 1200 });
assert.match(release, /src="[^"]+v=123" srcset="[^"]+width=800 800w"/);
assert.doesNotMatch(release, /960w/);
assert.match(release, /alt="Reviewed card" loading="lazy" decoding="async" width="800" height="1200"/);
assert.doesNotMatch(renderRelease(media.url, { altText: 'Local card' }), /srcset=/);
