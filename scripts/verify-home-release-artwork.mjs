import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { stripNonRenderedMarkup, getHtmlAttribute } from './lib/html-audit-markup.mjs';
export const HOME_RELEASE_HEADING = 'Current releases, shown with the real strain cards.';

export function verifyHomeReleaseArtwork(html, cards, attempt = 1) {
  const rendered = stripNonRenderedMarkup(html).replace(/<!--[\s\S]*?-->/g, '');
  // Match the actual release section, never CSS comments or generated content.
  const sections = [...rendered.matchAll(/<section\b[^>]*>[\s\S]*?<\/section>/gi)]
    .map(m => m[0]).filter(s => /<div\b[^>]*\sclass=["'][^"']*\brelease-grid\b[^"']*["']/i.test(s));
  const section = sections.length === 1 ? sections[0] : '';
  const images = section.match(/<img\b[^>]*>/gi) || [];
  const classCount = images.filter(s => /\sclass=["'][^"']*\bdtf-release-card-image\b[^"']*["']/i.test(s)).length;
  const hrefs = [...section.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/gi)].map(m=>m[1]);
  const routesOk = cards.every(card => hrefs.includes(card.canonicalName === 'Blue Bubblegum' ? '/seeds/blue-bubblegum/' : '/seeds/blue-mango/')) && !hrefs.some(href => href.startsWith('/product/'));
  const altOk = cards.every(card => images.some(s => s.includes(`alt="${card.altText}"`) || s.includes(`alt='${card.altText}'`)));
  const portraitOk = images.length === cards.length && images.every(s => /aspect-ratio:\s*2\/3/.test(s) && /object-fit:\s*contain/.test(s));
  const headingOk = [...section.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].some(m => /Current genetics stay simple and direct\.|Current releases, shown with the real strain cards\./.test(m[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()));
  const ok = cards.length > 0 && classCount === cards.length && routesOk && altOk && portraitOk && headingOk;
  return {attempt, bytes:html.length, sectionBytes:section.length, classCount, routesOk, altOk, portraitOk, headingOk, ok};
}

/** Current public Home contract: no product listings, preserve navigation. */
export function verifyHomeSalesHold(html, attempt = 1) {
  const rendered = stripNonRenderedMarkup(html);
  const roots = [...rendered.matchAll(/<main\b[^>]*>/gi)].filter(m => getHtmlAttribute(m[0], 'data-dtf-home-design') === 'thc-lab-v1');
  const root = roots.length === 1 ? roots[0] : null;
  const end = root ? rendered.indexOf('</main>', root.index) : -1;
  const section = end >= 0 ? rendered.slice(root.index, end) : '';
  const links = [...section.matchAll(/<a\b[^>]*>/gi)].map(m => getHtmlAttribute(m[0], 'href')).filter(Boolean);
  const directory = [...section.matchAll(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi)].filter(m => getHtmlAttribute(m[0].match(/^<nav\b[^>]*>/i)[0], 'aria-label') === 'Explore DTF Genetics');
  const destinations = directory.length === 1 ? [...directory[0][0].matchAll(/<a\b[^>]*>/gi)].map(m => getHtmlAttribute(m[0], 'href')) : [];
  const expected = ['/learn/', '/games/', '/seeds/', '/community/', '/gallery/', '/about/'];
  const routesOk = destinations.length === expected.length && new Set(destinations).size === expected.length && expected.every(route => destinations.includes(route));
  const hold = /Seed sales temporarily on hold/i.test(section);
  const noPurchases = !links.some(href => /^(?:https?:\/\/[^/]+)?\/(?:shop|product|cart|checkout)(?:\/|\?|$)|[?&]add-to-cart=/i.test(href));
  const noListings = !/(?:release-grid|release-card|dtf-release-card-image|Current releases|Featured genetics)/i.test(section);
  const lab = directory.length === 1 && /THC Lab/.test(directory[0][0]);
  // Search lives in the hero search form (and the shared header); the old directory title-strip search icon was removed.
  const search = [...section.matchAll(/<form\b[^>]*>/gi)].some(m => getHtmlAttribute(m[0], 'action') === '/learn/search/' && /\bthc-lab-search\b/.test(getHtmlAttribute(m[0], 'class') || ''));
  return {attempt, bytes:html.length, sectionBytes:section.length, routesOk, hold, noPurchases, noListings, lab, search, ok:Boolean(section)&&routesOk&&hold&&noPurchases&&noListings&&lab&&search};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = readFileSync(process.argv[2], 'utf8');
  const result = verifyHomeSalesHold(html, Number(process.argv[3] || 1));
  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}
