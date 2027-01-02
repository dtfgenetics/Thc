#!/usr/bin/env node
// Deterministic checks for the THC Lab design system.
// - source file exists and carries its marker
// - embedded copy in sitewide-ux-polish-v1.css matches the source (sitewide delivery)
// - the shared shell still inlines sitewide-ux-polish-v1.css
// - required tokens and component classes exist
// - component rules stay opt-in (scoped to the botanical theme or tl- classes)
// - core palette matches the approved THC Lab homepage tokens
// - text/background token pairs meet WCAG AA contrast (4.5:1)
import fs from 'node:fs';
import { SOURCE, HOST, extractEmbedded } from './sync-thc-lab-design-system.mjs';

const failures = [];
const fail = m => failures.push(m);
const read = p => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : (fail('missing ' + p), ''));

const source = read(SOURCE);
const host = read(HOST);
const home = read('site/wordpress/pages/home.html');
const shell = read('scripts/apply-sitewide-header.mjs');

if (!source.includes('THC Lab design system v1')) fail('design system marker missing from ' + SOURCE);
if (/<\/style/i.test(source)) fail(SOURCE + ' must not contain </style (it is inlined into a <style> block)');
// The shell injector locates the first body tag by regex, so tag text in a CSS
// comment would swallow the shared header into the style block.
if (/<\/?[a-z]/i.test(source) || /<\/?[a-z]/i.test(host)) fail('inlined CSS must not contain HTML tag text, even in comments');
if (/@import/i.test(source)) fail(SOURCE + ' must not use @import (it is inlined into a <style> block)');

let embedded = null;
try { embedded = extractEmbedded(host); } catch (e) { fail(e.message); }
if (embedded === null) fail('design system block is not embedded in ' + HOST);
else if (embedded !== source.replace(/\n$/, '')) fail('embedded design system differs from ' + SOURCE + '; run node scripts/sync-thc-lab-design-system.mjs');

if (!shell.includes('sitewide-ux-polish-v1.css') || !shell.includes('dtf-sitewide-ux-polish-v1')) {
  fail('shared shell no longer inlines sitewide-ux-polish-v1.css; re-wire design system delivery');
}

for (const token of [
  '--dtf-brand-bg-deep:', '--dtf-brand-gold-line:', '--dtf-brand-silver:', '--dtf-brand-radius-card:',
  '--dtf-brand-radius-pill:', '--dtf-brand-shadow:', '--dtf-brand-tabbar-h:', '--dtf-brand-display:',
]) if (!source.includes(token)) fail('missing token ' + token);

for (const cls of [
  '.tl-wrap', '.tl-hero', '.tl-section-head', '.tl-search', '.tl-chip', '.tl-btn--primary', '.tl-btn--secondary',
  '.tl-card', '.tl-tool', '.tl-panel', '.tl-crumbs', '.tl-prose', '.tl-table-wrap', '.tl-tabbar', '.tl-grid--cards',
]) if (!source.includes(cls)) fail('missing component ' + cls);

for (const token of ['--dtf-layout-touch', '--dtf-brand-bg', '--dtf-brand-gold', '--dtf-brand-accent']) {
  if (!source.includes('var(' + token)) fail('design system should reuse existing token ' + token);
}

// Opt-in: every selector must be scoped to the botanical theme or use a tl- class,
// so unmigrated pages are not recolored.
const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
function splitTopLevel(sel) {
  const parts = []; let depth = 0; let cur = '';
  for (const ch of sel) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}
const selectorBlocks = [...css.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)].map(m => m[2].trim());
for (const sel of selectorBlocks) {
  if (/^(from|to|\d+%)$/.test(sel)) continue;
  for (const part of splitTopLevel(sel)) {
    if (part === ':root') continue;
    if (part.includes('[data-dtf-theme="botanical"]') || /\.tl-[a-z]/.test(part)) continue;
    fail('unscoped selector (would affect non-opt-in pages): ' + part);
  }
}

// Palette parity with the approved homepage tokens.
const pairs = [
  ['--lab-bg', '--dtf-brand-bg'],
  ['--lab-panel', '--dtf-brand-panel'],
  ['--lab-text', '--dtf-brand-text'],
  ['--lab-muted', '--dtf-brand-muted'],
  ['--lab-accent', '--dtf-brand-accent'],
  ['--lab-gold', '--dtf-brand-gold'],
];
const val = (text, name) => (text.match(new RegExp(name + '\\s*:\\s*(#[0-9a-fA-F]{3,8})')) || [])[1]?.toLowerCase();
for (const [lab, brand] of pairs) {
  const a = val(home, lab);
  const b = val(host, brand);
  if (!a) { fail('homepage token ' + lab + ' not found'); continue; }
  if (!b) { fail('brand token ' + brand + ' not found'); continue; }
  if (a !== b) fail('palette drift: homepage ' + lab + '=' + a + ' but ' + brand + '=' + b);
}

// Contrast checks on token pairs (WCAG AA, normal text >= 4.5).
const lum = hex => {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const tok = name => val(host + source, name);
const contrastPairs = [
  ['--dtf-brand-text', '--dtf-brand-bg'],
  ['--dtf-brand-text', '--dtf-brand-panel'],
  ['--dtf-brand-muted', '--dtf-brand-bg'],
  ['--dtf-brand-muted', '--dtf-brand-panel'],
  ['--dtf-brand-gold', '--dtf-brand-bg'],
  ['--dtf-brand-gold', '--dtf-brand-panel'],
  ['--dtf-brand-accent', '--dtf-brand-bg'],
  ['--dtf-brand-silver', '--dtf-brand-bg'],
  ['--dtf-brand-chip-text', '--dtf-brand-panel'],
  ['--dtf-brand-on-action', '--dtf-brand-action-hi'],
  ['--dtf-brand-on-action', '--dtf-brand-action-lo'],
];
const contrastReport = [];
for (const [fg, bg] of contrastPairs) {
  const a = tok(fg), b = tok(bg);
  if (!a || !b) { fail('contrast token missing: ' + fg + ' / ' + bg); continue; }
  const r = ratio(a, b);
  contrastReport.push(fg + ' on ' + bg + ': ' + r.toFixed(2));
  if (r < 4.5) fail('contrast below 4.5: ' + fg + ' (' + a + ') on ' + bg + ' (' + b + ') = ' + r.toFixed(2));
}

// Canonical pages already migrated to the theme must stay opted in.
for (const page of ['about', 'blog', 'community', 'contact', 'gallery', 'journal', 'learn', 'seeds', 'shop']) {
  if (!/<(?:main|div)\b[^>]*data-dtf-theme="botanical"/.test(read('site/wordpress/pages/' + page + '.html'))) fail(page + '.html no longer opts in to the botanical theme');
}

if (!/@media \(max-width:700px\)/.test(source)) fail('mobile tab bar must use the shared 700px phone band');
if (!/prefers-reduced-motion:reduce/.test(source)) fail('reduced-motion rule missing');
if (!/min-height:var\(--dtf-layout-touch,44px\)/.test(source)) fail('44px touch target token not used');

if (failures.length) {
  console.error('THC Lab design system check FAILED');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('THC Lab design system check passed (' + selectorBlocks.length + ' selector blocks, ' + contrastPairs.length + ' contrast pairs).');
for (const line of contrastReport) console.log('  ' + line);
