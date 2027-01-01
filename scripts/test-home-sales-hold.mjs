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
const nav = html.match(/<nav class="home-destinations" aria-label="Explore DTF Genetics">([\s\S]*?)<\/nav>/)?.[1];
assert.ok(nav, 'Homepage must contain a visible navigation landmark near its heading');
assert.ok(html.indexOf('class="home-search"') < html.indexOf('class="home-destinations"'), 'Search must precede discovery links');
assert.match(html, /<form class="home-search" role="search" method="get" action="\/learn\/search\/"[^>]*>/, 'Homepage search must use the existing education search route');
assert.match(html, /<input id="dtf-home-search-query" name="q" type="search"[^>]*required maxlength="120">/);
assert.match(html, /<label for="dtf-home-search-query">/);
const lab = nav.match(/<section class="lab-group"[^>]*>([\s\S]*?)<\/section>/)?.[1];
assert.ok(lab, 'THC Lab must group the learning, academy, tools, and atlas links');
for (const route of ['/learn/', '/courses/', '/tools/', '/atlas/', '/terpene-atlas/', '/applied-learning/']) {
  assert.ok(lab.includes('href="' + route + '"'), 'THC Lab missing ' + route);
}
const routes = [...nav.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(match => match[1]);
const primary = [...nav.matchAll(/<a class="destination-primary" href="([^"]+)"/g)].map(match => match[1]);
const expectedPrimary = registry.primaryNavigation.filter(item => !['home', 'shop'].includes(item.id)).map(item => item.route);
assert.equal(primary.length, expectedPrimary.length);
assert.deepEqual([...primary].sort(), [...expectedPrimary].sort(), 'Every non-commerce primary destination must be available directly');
const direct = ['/learn/start-here/', '/learn/encyclopedia/', '/learn/glossary/', '/learn/learning-hub/', '/thc-grow-doc/', '/growlens/', '/ppfd-chart/', '/atlas/', '/terpene-atlas/', '/applied-learning/'];
const registered = new Set([...registry.learn.sections, ...registry.courses.sections, ...registry.tools.filter(tool => tool.public === true)].map(item => item.route));
for (const route of direct) {
  assert.ok(registered.has(route), 'Shortcut must be registered and public: ' + route);
  assert.ok(routes.includes(route), 'Missing homepage shortcut: ' + route);
}
assert.equal(new Set(routes).size, routes.length, 'No duplicate navigation shortcuts');
assert.doesNotMatch(nav, /<button|onclick=|\bhidden(?:\s|>)/i, 'Navigation must function without JavaScript');
assert.match(html, /\.home-destinations a:focus-visible\{outline:3px solid/);
assert.match(html, /\.destination-primary\{[^}]*min-height:48px/);
assert.match(html, /\.destination-links a,\.dtf-home-v2 \.home-shortcuts a\{[^}]*min-height:44px/);
console.log('Homepage discovery contract passed: six primary destinations, ten public direct shortcuts, no duplicate links and no JS dependency.');
