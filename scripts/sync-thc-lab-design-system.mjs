#!/usr/bin/env node
// Syncs site/wordpress/assets/thc-lab-design-system.css into the sitewide UX polish
// stylesheet, which the shared shell already inlines on every public route.
// Usage: node scripts/sync-thc-lab-design-system.mjs [--check]
import fs from 'node:fs';

export const SOURCE = 'site/wordpress/assets/thc-lab-design-system.css';
export const HOST = 'site/wordpress/assets/sitewide-ux-polish-v1.css';
export const BEGIN = '/* BEGIN THC LAB DESIGN SYSTEM v1 (generated from site/wordpress/assets/thc-lab-design-system.css; do not edit here) */';
export const END = '/* END THC LAB DESIGN SYSTEM v1 */';

export function extractEmbedded(host) {
  const start = host.indexOf(BEGIN);
  const end = host.indexOf(END);
  if (start === -1 || end === -1 || end < start) return null;
  if (host.indexOf(BEGIN, start + 1) !== -1) throw new Error('THC Lab design system block appears more than once');
  return host.slice(start + BEGIN.length, end).replace(/^\n/, '').replace(/\n$/, '');
}

export function embed(host, source) {
  const block = BEGIN + '\n' + source.replace(/\n$/, '') + '\n' + END + '\n';
  const start = host.indexOf(BEGIN);
  if (start === -1) return host.replace(/\n*$/, '\n\n') + block;
  const end = host.indexOf(END, start);
  if (end === -1) throw new Error('BEGIN marker without END marker in ' + HOST);
  return host.slice(0, start) + block + host.slice(end + END.length).replace(/^\n/, '');
}

const isMain = process.argv[1] && process.argv[1].endsWith('sync-thc-lab-design-system.mjs');
if (isMain) {
  const check = process.argv.includes('--check');
  const source = fs.readFileSync(SOURCE, 'utf8');
  const host = fs.readFileSync(HOST, 'utf8');
  const embedded = extractEmbedded(host);
  const same = embedded !== null && embedded === source.replace(/\n$/, '');
  if (check) {
    if (!same) {
      console.error('THC Lab design system is not in sync with ' + HOST + '. Run: node scripts/sync-thc-lab-design-system.mjs');
      process.exit(1);
    }
    console.log('THC Lab design system is in sync with ' + HOST + '.');
  } else if (!same) {
    fs.writeFileSync(HOST, embed(host, source));
    console.log('Embedded ' + SOURCE + ' into ' + HOST + '.');
  } else {
    console.log('Already in sync.');
  }
}
