import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve('site/wordpress/pages/home.html'), 'utf8');
const purchaseLinks = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']\/(?:shop|product|cart|checkout)\/[^"']*["']/gi)];
assert.equal(purchaseLinks.length, 0, 'Homepage must not link directly to purchasing routes while seed sales are on hold');
assert.match(html, /Seed sales temporarily on hold/i, 'Homepage must explicitly communicate the sales hold');
assert.match(html, /href="\/seeds\/"/, 'Genetics library must remain accessible');

const releases = html.slice(html.indexOf('<section class="section alt" aria-labelledby="dtf-releases-title">'), html.indexOf('<section class="section light" aria-labelledby="dtf-learn-title">'));
const geneticsLinks = [...releases.matchAll(/<a class="text-link" href="\/seeds\/">Explore genetics/g)];
assert.equal(geneticsLinks.length, 3, 'All three strain-card CTAs must lead to informational genetics');
console.log('Homepage sales-hold contract passed: no purchasing CTAs, three genetics links, visible hold notice.');

const publisher = readFileSync(resolve('scripts/rebuild-wordpress-learning-experience-v3.mjs'), 'utf8');
const routes = ['/seeds/', '/learn/', '/tools/', '/courses/', '/learn/atlas/', '/games/'];
for (const source of [html, publisher]) {
  const start = source.indexOf('data-dtf-home-discovery="six"');
  assert.ok(start >= 0, 'Homepage discovery marker must exist');
  const section = source.slice(start, source.indexOf('</section>', start));
  assert.equal((section.match(/<article class="path(?:-card)?"/g) || []).length, 6);
  for (const route of routes) assert.ok(section.includes(route), 'Missing discovery route: ' + route);
}
console.log('Both homepage sources retain six discovery destinations.');
