import {renderDirectoryGrid,directoryCSS} from './lib/directory-presentation.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { assertPublicHeaderNavigation } from './lib/wordpress-shared-shell-reconcile.mjs';
import {
  SITEWIDE_HEADER_HTML,
  SITEWIDE_HEADER_SCRIPT_TAG,
  SITEWIDE_HEADER_STYLE_TAG,
  SITEWIDE_MOBILE_POLISH_STYLE_TAG,
} from './lib/sitewide-header-template-v6.mjs';

const suiteRoot = resolve(process.argv[2] || 'release');
const responsiveLayoutPath = resolve(process.env.DTF_RESPONSIVE_LAYOUT_CSS || 'site/wordpress/assets/responsive-layout-v1.css');
const uxPolishPath = resolve(process.env.DTF_SITEWIDE_UX_POLISH_CSS || 'site/wordpress/assets/sitewide-ux-polish-v1.css');

const [responsiveLayoutCss, uxPolishCss] = await Promise.all([
  readFile(responsiveLayoutPath, 'utf8'),
  readFile(uxPolishPath, 'utf8'),
]);
if (!responsiveLayoutCss.includes('DTFSeeds shared responsive layout system v1')) throw new Error('Responsive layout stylesheet marker missing');
if (!uxPolishCss.includes('DTFSeeds sitewide UX polish v1')) throw new Error('Sitewide UX polish stylesheet marker missing');

const sharedStyles = `${SITEWIDE_HEADER_STYLE_TAG}\n<style id="dtf-responsive-layout-v1">${responsiveLayoutCss}</style>\n<style id="dtf-sitewide-ux-polish-v1">${uxPolishCss}</style>\n${SITEWIDE_MOBILE_POLISH_STYLE_TAG}`;
const targets = ['tools/index.html', 'games/index.html', 'projects/index.html'];

function stripOwnedShell(source) {
  let html = source
    .replace(/<style\b[^>]*id=["']dtf-sitewide-header-v[56]-style["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<style\b[^>]*id=["']dtf-content-density-v1-style["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<style\b[^>]*id=["']dtf-sitewide-visual-repair-v2-style["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<style\b[^>]*id=["']dtf-responsive-layout-v1["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<style\b[^>]*id=["']dtf-sitewide-ux-polish-v1["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<style\b[^>]*id=["']dtf-sitewide-mobile-polish-v1-style["'][^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<script\b[^>]*id=["']dtf-sitewide-header-v[56]-script["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<script\b[^>]*id=["']dtf-content-density-v1-script["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<script\b[^>]*id=["']dtf-sitewide-visual-repair-v2-script["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<header\b[^>]*data-dtf-sitewide-header=["'][^"']+["'][^>]*>[\s\S]*?<\/header>\s*/gi, '');

  const body = html.match(/<body\b[^>]*>/i);
  if (!body || body.index == null) return html;
  const start = body.index + body[0].length;
  const window = html.slice(start, Math.min(html.length, start + 26000));
  const headers = [...window.matchAll(/<header\b[^>]*>[\s\S]*?<\/header>/gi)];
  for (const match of headers) {
    const fragment = match[0].toLowerCase();
    const signals = [
      'dtf genetics', 'dream the future', 'primary navigation',
      'href="/seeds/', 'href="/learn/', 'href="/courses/', 'href="/tools/',
      'href="/games/', 'href="/community/', 'href="/shop/',
    ];
    const score = signals.reduce((total, token) => total + (fragment.includes(token) ? 1 : 0), 0);
    if (score < 4) continue;
    const absolute = start + match.index;
    html = html.slice(0, absolute) + html.slice(absolute + match[0].length);
    break;
  }
  return html;
}

function normalize(source, rel) {
  if (!/<html\b/i.test(source) || !/<body\b/i.test(source)) throw new Error(`${rel}: expected complete HTML document`);
  let html = stripOwnedShell(source);
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `${sharedStyles}\n</head>`);
  else throw new Error(`${rel}: closing head tag missing`);
  html = html.replace(/<body\b([^>]*)>/i, `<body$1>\n${SITEWIDE_HEADER_HTML}`);
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, `${SITEWIDE_HEADER_SCRIPT_TAG}\n</body>`);
  else throw new Error(`${rel}: closing body tag missing`);

  const header = html.match(/<header\b[^>]*data-dtf-shell=["']header-v6["'][^>]*>[\s\S]*?<\/header>/i)?.[0] || '';
  if (!header.includes('data-dtf-sitewide-header="canonical-five-v1"')) throw new Error(`${rel}: canonical V6 marker missing after normalization`);
  if (!html.includes('id="dtf-sitewide-mobile-polish-v1-style"')) throw new Error(`${rel}: mobile polish marker missing after normalization`);
  for (const marker of ['dtf-content-density-v1-style', 'dtf-content-density-v1-script', 'dtf-sitewide-visual-repair-v2-style', 'dtf-sitewide-visual-repair-v2-script']) {
    const count = html.split(marker).length - 1;
    if (count !== 1) throw new Error(`${rel}: expected one ${marker} after normalization, found ${count}`);
  }
  try { assertPublicHeaderNavigation(header); }
  catch (error) { throw new Error(rel + ': ' + error.message); }
  return html;
}

const registry = JSON.parse(await readFile('data/public-navigation.json','utf8'));
let artwork = {};
try { artwork = JSON.parse(await readFile('data/directory-artwork.json','utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const report = [];
for (const rel of targets) {
  const file = resolve(suiteRoot, rel);
  let source;
  try { source = await readFile(file, 'utf8'); }
  catch (error) {
    if (error?.code === 'ENOENT') { report.push({ rel, skipped: true, reason: 'missing from this suite' }); continue; }
    throw error;
  }
  if (rel === 'games/index.html') {
    const grid = renderDirectoryGrid(registry.directoryPresentation.gameHub.tiles, artwork).replace('aria-label="Directory"','aria-label="Game Hub"');
    const pattern = /<section class="dtf-hub-directory" aria-label="Game Hub directory">[\s\S]*?<\/section>/;
    const section = '<section class="dtf-hub-directory" aria-label="Game Hub directory"><style>'+directoryCSS+'</style><h2>Game Hub directory</h2>'+grid+'</section>';
    if (pattern.test(source)) source = source.replace(pattern, () => section);
    else if (/<main\b[^>]*>/i.test(source)) source = source.replace(/<main\b[^>]*>/i, match => match + section);
    else throw new Error('Packaged Game Hub missing main landmark');
  }
  const output = normalize(source, rel);
  await writeFile(file, output);
  report.push({ rel, changed: output !== source, bytes: Buffer.byteLength(output) });
}

console.log(JSON.stringify({ ok: true, suiteRoot, shell: 'header-v6', navigation: 'canonical-five-v1', mobilePolish: 'v1', targets: report }, null, 2));
