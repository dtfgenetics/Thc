import fs from 'node:fs/promises';
import path from 'node:path';
import { loadPublicRouteInventory } from './lib/public-route-inventory.mjs';
import {
  WEB_QA_BASE_URL,
  WEB_QA_ROUTE_FILE,
  WEB_QA_MAX_ROUTES,
  destructivePathFragments,
  ignoredExtensions,
} from '../web-qa.config.mjs';

const base = new URL(process.env.WEB_QA_BASE_URL || WEB_QA_BASE_URL);
const output = process.env.WEB_QA_ROUTE_FILE || WEB_QA_ROUTE_FILE;
const maxRoutes = Number(process.env.WEB_QA_MAX_ROUTES || WEB_QA_MAX_ROUTES);
if (!Number.isSafeInteger(maxRoutes) || maxRoutes < 1) throw new Error('WEB_QA_MAX_ROUTES must be a positive integer');
const seen = new Set();
const validHtmlRoutes = new Set();
const queued = [];
const sitemapVisited = new Set();
const omitted = new Set();
const sitemapOmitted = new Set();
const failedRoutes = [];
const nonHtmlRoutes = [];
const sitemapFailures = [];
const sitemapSuccesses = new Set();
const rootSitemapUrls = new Set([new URL('/sitemap.xml', base).toString(), new URL('/sitemap_index.xml', base).toString()]);

function normalize(raw) {
  try {
    const url = new URL(raw, base);
    if (url.origin !== base.origin) return null;
    url.hash = '';
    if ([...destructivePathFragments].some((fragment) => url.pathname.toLowerCase().includes(fragment))) return null;
    const lower = url.pathname.toLowerCase();
    if ([...ignoredExtensions].some((ext) => lower.endsWith(ext))) return null;
    const params = new URLSearchParams(url.search);
    for (const key of [...params.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|ref$)/i.test(key)) params.delete(key);
    }
    const query = params.toString();
    url.search = query ? `?${query}` : '';
    if (url.pathname !== '/' && url.pathname.endsWith('/')) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString();
  } catch {
    return null;
  }
}

function add(raw) {
  const normalized = normalize(raw);
  if (!normalized || seen.has(normalized)) return;
  if (seen.size >= maxRoutes) { omitted.add(normalized); return; }
  seen.add(normalized);
  queued.push(normalized);
}

function extractLocs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((match) => match[1].replace(/&amp;/g, '&'));
}

function extractLinks(html, currentUrl) {
  const links = [];
  for (const match of html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)) {
    const href = match[1].trim();
    if (!href || /^(mailto:|tel:|javascript:|data:)/i.test(href)) continue;
    try { links.push(new URL(href, currentUrl).toString()); } catch {}
  }
  return links;
}

async function fetchText(url, accept = '*/*') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'DTFSeeds-Web-QA/1.0', accept },
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok) {
      return { ok: false, status: response.status, url: response.url, contentType, text: '' };
    }
    return {
      ok: true,
      status: response.status,
      url: response.url,
      contentType,
      text: await response.text(),
    };
  } catch (error) {
    return { ok: false, status: 0, url, contentType: '', text: '', error: String(error) };
  } finally {
    clearTimeout(timer);
  }
}

function isHtmlDocument(result) {
  if (!result.ok) return false;
  if (/\btext\/html\b/i.test(result.contentType)) return true;
  return /<!doctype\s+html|<html[\s>]/i.test(result.text.slice(0, 5000));
}

async function readSitemap(url) {
  const normalized = new URL(url, base).toString();
  if (sitemapVisited.has(normalized)) return;
  if (new URL(normalized).origin !== base.origin) { sitemapOmitted.add(normalized); return; }
  if (sitemapVisited.size >= 40) { sitemapOmitted.add(normalized); return; }
  sitemapVisited.add(normalized);
  const result = await fetchText(normalized, 'application/xml,text/xml,*/*');
  const locations = result.ok ? extractLocs(result.text) : [];
  const root = rootSitemapUrls.has(normalized);
  if (!result.ok || !locations.length || new URL(result.url,base).origin !== base.origin) {
    sitemapFailures.push({ url: normalized, root, status: result.status, reason: !result.ok ? (result.error || 'HTTP error') : 'empty/invalid or off-origin sitemap' });
    return;
  }
  sitemapSuccesses.add(normalized);
  for (const loc of locations) {
    if (/\.xml($|\?)/i.test(loc)) await readSitemap(loc);
    else add(loc);
  }
}

add(base.toString());
// Only the explicit strict production audit seeds known registered pages.
// Ordinary PR/scheduled samples retain their existing bounded network scope.
let registeredSeedCount=0;
if (process.env.WEB_QA_REQUIRE_COMPLETE==='1' && base.origin==='https://dtfseeds.com') {
  const inventory=await loadPublicRouteInventory();
  registeredSeedCount=inventory.expected.length;
  for (const {route} of inventory.expected) add(route);
}
await readSitemap(new URL('/sitemap.xml', base));
await readSitemap(new URL('/sitemap_index.xml', base));

for (let index = 0; index < queued.length && index < maxRoutes; index += 1) {
  const current = queued[index];
  const result = await fetchText(current, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1');
  if (!result.ok) {
    failedRoutes.push({ url: current, finalUrl: result.url, status: result.status, reason: result.error || 'HTTP error' });
    console.log(`Unverified route: ${current} (${result.status || 'fetch-error'})`);
    continue;
  }
  if (new URL(result.url || current,base).origin !== base.origin) {
    failedRoutes.push({url:current,finalUrl:result.url,status:result.status,reason:'off-origin final document'});
    continue;
  }
  if (!isHtmlDocument(result)) {
    nonHtmlRoutes.push({url:current,finalUrl:result.url,status:result.status,contentType:result.contentType||'unknown'});
    console.log(`Non-HTML candidate: ${current} (${result.status} ${result.contentType || 'unknown-type'})`);
    continue;
  }
  const finalUrl = normalize(result.url || current);
  if (!finalUrl) {
    failedRoutes.push({url:current,finalUrl:result.url,status:result.status,reason:'final document is excluded'});
    continue;
  }
  validHtmlRoutes.add(finalUrl);
  for (const link of extractLinks(result.text, result.url || current)) add(link);
}

const routes = [...validHtmlRoutes].sort();
await fs.mkdir(path.dirname(output), { recursive: true });
// Report what this bounded discovery could not establish. "Exhausted" refers
// only to the discovered same-origin sitemap/link graph, not every page or
// visitor workflow in production.
const rootSitemapAvailable = [...rootSitemapUrls].some(url=>sitemapSuccesses.has(url));
const blockingSitemapFailures = sitemapFailures.filter(item=>!item.root||!rootSitemapAvailable||item.status!==404);
const coverage = {
  exhausted: rootSitemapAvailable && omitted.size===0 && sitemapOmitted.size===0 && failedRoutes.length===0 && nonHtmlRoutes.length===0 && blockingSitemapFailures.length===0,
  routeLimit: maxRoutes, registeredSeedCount, attempted: queued.length, htmlCount: routes.length, rootSitemapAvailable,
  omittedCount: omitted.size, omitted: [...omitted].sort(),
  failedRoutes, nonHtmlRoutes, sitemapFailures, sitemapOmitted: [...sitemapOmitted].sort(),
  scope: 'discovered same-origin sitemap/link graph; not rendered or interactive verification'
};
await fs.writeFile(output, JSON.stringify({ baseUrl: base.origin, generatedAt: new Date().toISOString(), count: routes.length, routes, coverage }, null, 2) + '\n');
console.log(`Discovery coverage: ${coverage.exhausted?'graph exhausted':'PARTIAL'}; ${coverage.omittedCount} omitted, ${failedRoutes.length} failed candidate(s), ${nonHtmlRoutes.length} non-HTML response(s).`);
console.log(`Discovered ${routes.length} public first-party HTML routes for ${base.origin}`);
for (const route of routes) console.log(route);

