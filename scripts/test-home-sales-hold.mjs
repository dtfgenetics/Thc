import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve('site/wordpress/pages/home.html'), 'utf8');
const purchaseLinks = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']\/(?:shop|product|cart|checkout)\/[^"']*["']/gi)];
assert.equal(purchaseLinks.length, 0, 'Homepage must not link directly to purchasing routes while seed sales are on hold');
assert.match(html, /Seed sales temporarily on hold/i, 'Homepage must explicitly communicate the sales hold');
assert.match(html, /href="\/seeds\/"/, 'Genetics library must remain accessible');

assert.doesNotMatch(html, /Current releases|Featured genetics|release-card|release-grid|release-meta/i, 'No seed listings or release cards may appear on the homepage during the sales hold');
console.log('Homepage sales-hold contract passed: no purchasing CTAs or seed listings, visible hold notice.');

const registry = JSON.parse(readFileSync(resolve('data/public-navigation.json'), 'utf8'));
const nav = html.match(/<nav class="dtf-directory-grid" aria-label="Explore DTF Genetics">([\s\S]*?)<\/nav>/)?.[1];
assert.ok(nav, 'Homepage must have a visible directory navigation landmark');
const routes = [...nav.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(routes,registry.directoryPresentation.home.map(t=>t.route),'Homepage must match the canonical directory registry');
assert.equal(new Set(routes).size,6);
assert.match(html, /<form class="thc-lab-search" action="\/learn\/search\/" method="get" role="search">/);
assert.ok(html.indexOf('class="thc-lab-search"') < html.indexOf('<nav class="dtf-directory-grid"'));
assert.doesNotMatch(html, /class="(?:dtf-)?directory-header"/, 'The duplicate DTF Seeds title strip must not render');
assert.doesNotMatch(nav, /<button|onclick=|\bhidden(?:\s|>)/i);
assert.match(html,/a:focus-visible\{outline:3px solid/);
assert.match(html,/\.dtf-directory-tile\{[^}]*min-height:112px/);
assert.doesNotMatch(html,/class="home-promos"|class="resource-directory"|class="home-search"/);
const labRoutes = new Set(registry.directoryPresentation.thcLab.groups.flatMap(g=>g.tiles.map(t=>t.route)));
for(const route of ['/courses/','/tools/','/atlas/','/terpene-atlas/','/applied-learning/','/learn/encyclopedia/','/thc-grow-doc/','/growlens/','/ppfd-chart/','/learn/glossary/','/learn/learning-hub/','/learn/start-here/']) assert.ok(labRoutes.has(route),'THC Lab missing '+route);
console.log('Homepage directory and THC Lab resource coverage contract passed.');
