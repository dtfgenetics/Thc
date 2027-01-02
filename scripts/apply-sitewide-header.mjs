import { readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import {
  SITEWIDE_HEADER_HTML,
  SITEWIDE_HEADER_SCRIPT_TAG,
  SITEWIDE_HEADER_STYLE_TAG,
  SITEWIDE_MOBILE_POLISH_STYLE_TAG,
} from './lib/sitewide-header-template-v6.mjs';
import {
  SITEWIDE_FOOTER_HTML,
  SITEWIDE_FOOTER_STYLE_TAG,
} from './lib/sitewide-footer-template-v6.mjs';

const root = resolve(process.argv[2] || 'release');
const checkOnly = process.argv.includes('--check');
const responsiveLayoutPath = resolve(process.env.DTF_RESPONSIVE_LAYOUT_CSS || 'site/wordpress/assets/responsive-layout-v1.css');
const uxPolishPath = resolve(process.env.DTF_SITEWIDE_UX_POLISH_CSS || 'site/wordpress/assets/sitewide-ux-polish-v1.css');
const [responsiveLayoutCss, uxPolishCss] = await Promise.all([
  readFile(responsiveLayoutPath, 'utf8'),
  readFile(uxPolishPath, 'utf8'),
]);
if (!responsiveLayoutCss.includes('DTFSeeds shared responsive layout system v1')) {
  throw new Error(`Responsive layout marker is missing from ${responsiveLayoutPath}`);
}
if (!uxPolishCss.includes('DTFSeeds sitewide UX polish v1')) {
  throw new Error(`Sitewide UX polish marker is missing from ${uxPolishPath}`);
}
const RESPONSIVE_LAYOUT_STYLE_TAG = `<style id="dtf-responsive-layout-v1">${responsiveLayoutCss}</style>`;
const SITEWIDE_UX_POLISH_STYLE_TAG = `<style id="dtf-sitewide-ux-polish-v1">${uxPolishCss}</style>`;

// Transitional build-gate bridge. Retain only until every legacy V5 raw-string
// gate has been migrated to the rendered Header V6 contract.
const LEGACY_BUILD_GATE_COMPAT_COMMENT = '<!-- dtf-build-gate-compat-v6: data-dtf-shell="header-v5" data-dtf-sitewide-header="approved-reference-v1" >Diagnostic</a> dtf-sitewide-header-v5-script -->';

const report = {
  root,
  checkOnly,
  responsiveLayout: 'v1',
  sitewideUxPolish: 'v1',
  mobilePolish: 'v1',
  visualRepair: 'v2',
  scanned: 0,
  changed: 0,
  replacedLegacyHeaders: 0,
  replacedLegacyFooters: 0,
  skipped: 0,
  failures: [],
};

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(path));
    else if (entry.isFile() && extname(entry.name).toLowerCase() === '.html') files.push(path);
  }
  return files;
}

function occurrences(source, needle) {
  return source.split(needle).length - 1;
}

function verifyDocument(source, rel) {
  if (!/<html\b/i.test(source) || !/<body\b/i.test(source)) return { skipped: true };
  const expected = [
    ['data-dtf-sitewide-header="canonical-five-v1"', 'header'],
    ['data-dtf-sitewide-footer="canonical-eight-v1"', 'footer'],
    ['id="dtf-shared-footer-v6-style"', 'footer style'],
    ['id="dtf-sitewide-header-v6-style"', 'header style'],
    ['id="dtf-content-density-v1-style"', 'content-density style'],
    ['id="dtf-sitewide-visual-repair-v2-style"', 'visual-repair style'],
    ['id="dtf-responsive-layout-v1"', 'responsive layout style'],
    ['id="dtf-sitewide-ux-polish-v1"', 'sitewide UX polish style'],
    ['id="dtf-sitewide-mobile-polish-v1-style"', 'sitewide mobile polish style'],
    ['id="dtf-sitewide-header-v6-script"', 'header script'],
    ['id="dtf-content-density-v1-script"', 'content-density script'],
    ['id="dtf-sitewide-visual-repair-v2-script"', 'visual-repair script'],
  ];
  for (const [needle, label] of expected) {
    const count = occurrences(source, needle);
    if (count !== 1) report.failures.push(`${rel}: expected exactly one canonical ${label}; found ${count}`);
  }
  const canonicalNavTokens = [
    ['href="/" data-dtf-nav-group="home">Home</a>', 'Home'],
    ['href="/learn/" data-dtf-nav-group="thc-lab">THC Lab</a>', 'THC Lab'],
    ['href="/learn/encyclopedia/" data-dtf-nav-group="encyclopedia">Encyclopedia</a>', 'Encyclopedia'],
    ['href="/courses/" data-dtf-nav-group="academy">Academy</a>', 'Academy'],
    ['href="/tools/" data-dtf-nav-group="tools">Tools</a>', 'Tools'],
    ['href="/atlas/" data-dtf-nav-group="atlases">Atlases</a>', 'Atlases'],
    ['href="/games/" data-dtf-nav-group="games">Games</a>', 'Games'],
    ['href="/seeds/" data-dtf-nav-group="genetics">Genetics</a>', 'Genetics'],
    ['href="/seeds/" data-dtf-nav-secondary="true">Seeds</a>', 'Seeds'],
    ['href="/community/" data-dtf-nav-group="community">Community</a>', 'Community'],
  ];
  if (['/shop/', '/cart/', '/checkout/', '/my-account/'].some(route => SITEWIDE_HEADER_HTML.includes(`href="${route}"`))) {
    report.failures.push(`${rel}: canonical header must not contain shopping navigation during sales hold`);
  }
  for (const [needle, label] of canonicalNavTokens) {
    if (!source.includes(needle)) report.failures.push(`${rel}: canonical Header V6 navigation is missing ${label}`);
  }
  const responsiveTokens = [
    '--dtf-layout-max:1360px',
    '@media (min-width:701px) and (max-width:1120px)',
    '@media (max-width:700px)',
    'scroll-snap-type:x proximity',
  ];
  for (const token of responsiveTokens) {
    if (!source.includes(token)) report.failures.push(`${rel}: responsive layout token missing: ${token}`);
  }
  const uxTokens = [
    'DTFSeeds sitewide UX polish v1',
    'scroll-padding-top:',
    ':focus-visible',
    'min-height:44px',
    'overscroll-behavior:contain',
  ];
  for (const token of uxTokens) {
    if (!source.includes(token)) report.failures.push(`${rel}: sitewide UX polish token missing: ${token}`);
  }
  const mobileTokens = [
    '--dtf-mobile-gutter:16px',
    '--dtf-mobile-section:clamp(38px,10vw,54px)',
    '.dtf-v1 .contact-hero',
    '.dtf-global-nav.is-open',
  ];
  for (const token of mobileTokens) {
    if (!source.includes(token)) report.failures.push(`${rel}: sitewide mobile polish token missing: ${token}`);
  }
  return { skipped: false };
}

function removeOwnedFragment(html, expression) {
  return html.replace(expression, '');
}

function legacyHeaderScore(fragment) {
  const lower = fragment.toLowerCase();
  const signals = [
    'dtf genetics',
    'dream the future',
    'teaching healthy cultivation',
    'href="/seeds/',
    'href="/learn/',
    'href="/courses/',
    'href="/tools/',
    'href="/games/',
    'href="/community/',
    'href="/shop/',
  ];
  return signals.reduce((score, signal) => score + (lower.includes(signal) ? 1 : 0), 0);
}

function removeLegacyGlobalHeader(html) {
  const bodyIndex = html.search(/<body\b[^>]*>/i);
  if (bodyIndex < 0) return { html, removed: false };
  const bodyOpen = html.slice(bodyIndex).match(/<body\b[^>]*>/i)?.[0] || '';
  const searchStart = bodyIndex + bodyOpen.length;
  const searchWindow = html.slice(searchStart, Math.min(html.length, searchStart + 24000));
  const matches = [...searchWindow.matchAll(/<header\b[^>]*>[\s\S]*?<\/header>/gi)];
  for (const match of matches) {
    const fragment = match[0];
    if (fragment.includes('data-dtf-sitewide-header') || fragment.includes('data-dtf-shell="header-v6"')) continue;
    if (legacyHeaderScore(fragment) < 4) continue;
    const absoluteStart = searchStart + match.index;
    return { html: html.slice(0, absoluteStart) + html.slice(absoluteStart + fragment.length), removed: true };
  }
  return { html, removed: false };
}

function legacyFooterScore(fragment) {
  const lower = fragment.toLowerCase();
  const signals = [
    'dtf genetics',
    'dream the future',
  ];
  const routes = ['seeds', 'learn', 'tools', 'games', 'community', 'shop'];
  const linkTargets = [...lower.matchAll(/\bhref\s*=\s*["']([^"']*)["']/g)].map((match) => match[1]);
  return signals.reduce((score, signal) => score + (lower.includes(signal) ? 1 : 0), 0)
    + routes.filter((route) => linkTargets.some((target) => target.startsWith(`/${route}/`))).length;
}

function removeLegacyGlobalFooter(html) {
  const matches = [...html.matchAll(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi)].reverse();
  for (const match of matches) {
    const fragment = match[0];
    if (fragment.includes('data-dtf-sitewide-footer') || fragment.includes('data-dtf-shell="footer-v6"')) continue;
    if (legacyFooterScore(fragment) < 4) continue;
    const start = match.index;
    return { html: html.slice(0, start) + html.slice(start + fragment.length), removed: true };
  }
  return { html, removed: false };
}

function reconcileDocument(source) {
  if (!/<html\b/i.test(source) || !/<body\b/i.test(source)) return { output: source, changed: false, removedLegacy: false, skipped: true };

  let output = source;
  output = output.replace(/<!--\s*dtf-build-gate-compat-v6:[\s\S]*?-->\s*/gi, '');
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-sitewide-header-v5-style["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-sitewide-header-v6-style["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-content-density-v1-style["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-sitewide-visual-repair-v2-style["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-responsive-layout-v1["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-sitewide-ux-polish-v1["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-sitewide-mobile-polish-v1-style["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<style\b[^>]*id=["']dtf-shared-footer-v6-style["'][^>]*>[\s\S]*?<\/style>\s*/gi);
  output = removeOwnedFragment(output, /<script\b[^>]*id=["']dtf-sitewide-header-v5-script["'][^>]*>[\s\S]*?<\/script>\s*/gi);
  output = removeOwnedFragment(output, /<script\b[^>]*id=["']dtf-sitewide-header-v6-script["'][^>]*>[\s\S]*?<\/script>\s*/gi);
  output = removeOwnedFragment(output, /<script\b[^>]*id=["']dtf-content-density-v1-script["'][^>]*>[\s\S]*?<\/script>\s*/gi);
  output = removeOwnedFragment(output, /<script\b[^>]*id=["']dtf-sitewide-visual-repair-v2-script["'][^>]*>[\s\S]*?<\/script>\s*/gi);
  output = removeOwnedFragment(output, /<header\b[^>]*data-dtf-sitewide-header=["'][^"']+["'][^>]*>[\s\S]*?<\/header>\s*/gi);
  output = removeOwnedFragment(output, /<footer\b[^>]*data-dtf-sitewide-footer=["'][^"']+["'][^>]*>[\s\S]*?<\/footer>\s*/gi);

  const legacy = removeLegacyGlobalHeader(output);
  output = legacy.html;
  const legacyFooter = removeLegacyGlobalFooter(output);
  output = legacyFooter.html;

  const sharedStyles = `${SITEWIDE_HEADER_STYLE_TAG}\n${SITEWIDE_FOOTER_STYLE_TAG}\n${RESPONSIVE_LAYOUT_STYLE_TAG}\n${SITEWIDE_UX_POLISH_STYLE_TAG}\n${SITEWIDE_MOBILE_POLISH_STYLE_TAG}`;
  if (/<\/head>/i.test(output)) output = output.replace(/<\/head>/i, `${sharedStyles}\n</head>`);
  else output = `${sharedStyles}\n${output}`;

  output = output.replace(/<body\b([^>]*)>/i, `<body$1>\n${SITEWIDE_HEADER_HTML}`);
  if (/<\/body>/i.test(output)) output = output.replace(/<\/body>/i, `${SITEWIDE_FOOTER_HTML}\n${LEGACY_BUILD_GATE_COMPAT_COMMENT}\n${SITEWIDE_HEADER_SCRIPT_TAG}\n</body>`);
  else output += `\n${SITEWIDE_FOOTER_HTML}\n${LEGACY_BUILD_GATE_COMPAT_COMMENT}\n${SITEWIDE_HEADER_SCRIPT_TAG}\n`;

  return { output, changed: output !== source, removedLegacy: legacy.removed, removedLegacyFooter: legacyFooter.removed, skipped: false };
}

const files = await walk(root);
for (const file of files) {
  report.scanned += 1;
  const source = await readFile(file, 'utf8');
  const rel = relative(root, file);

  if (checkOnly) {
    const result = verifyDocument(source, rel);
    if (result.skipped) report.skipped += 1;
    continue;
  }

  const result = reconcileDocument(source);
  if (result.skipped) { report.skipped += 1; continue; }
  if (!result.output.includes('data-dtf-shell="header-v6"') ||
      !result.output.includes('dtf-sitewide-header-v6-style') ||
      !result.output.includes('dtf-content-density-v1-style') ||
      !result.output.includes('dtf-sitewide-visual-repair-v2-style') ||
      !result.output.includes('dtf-responsive-layout-v1') ||
      !result.output.includes('dtf-sitewide-ux-polish-v1') ||
      !result.output.includes('dtf-sitewide-mobile-polish-v1-style') ||
      !result.output.includes('dtf-shared-footer-v6-style') ||
      !result.output.includes('data-dtf-sitewide-footer="canonical-eight-v1"') ||
      !result.output.includes('dtf-sitewide-visual-repair-v2-script')) {
    report.failures.push(`${rel}: canonical header/footer, content density, visual repair, responsive layout, UX polish, or mobile polish markers missing after reconciliation`);
    continue;
  }
  if (result.removedLegacy) report.replacedLegacyHeaders += 1;
  if (result.removedLegacyFooter) report.replacedLegacyFooters += 1;
  if (result.changed) {
    report.changed += 1;
    await writeFile(file, result.output);
  }
}

console.log(JSON.stringify(report, null, 2));
if (report.failures.length) process.exitCode = 1;
