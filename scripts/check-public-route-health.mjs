import { isOnSiteFinalDocument } from './lib/route-health-origin.mjs';
import { readEncyclopediaLessonIdentity } from './lib/public-route-inventory.mjs';
import { firstPartyAssets } from './lib/route-health-assets.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  WEB_QA_ARTIFACT_DIR,
  WEB_QA_BASE_URL,
  WEB_QA_ENFORCE,
  WEB_QA_ROUTE_FILE,
} from '../web-qa.config.mjs';

const routeFile = process.env.WEB_QA_ROUTE_FILE || WEB_QA_ROUTE_FILE;
const artifactDir = process.env.WEB_QA_ARTIFACT_DIR || WEB_QA_ARTIFACT_DIR;
const requireCompleteDiscovery = process.env.WEB_QA_REQUIRE_COMPLETE === '1';
const enforce = requireCompleteDiscovery || process.env.WEB_QA_ENFORCE === '1' || WEB_QA_ENFORCE;
const baseOrigin = new URL(process.env.WEB_QA_BASE_URL || WEB_QA_BASE_URL).origin;
const reportPath = path.join(artifactDir, 'route-health.json');
const ROUTE_CONCURRENCY = Math.max(1, Number(process.env.WEB_QA_ROUTE_CONCURRENCY || 8));
const ASSET_CONCURRENCY = Math.max(1, Number(process.env.WEB_QA_ASSET_CONCURRENCY || 12));
const REQUEST_TIMEOUT_MS = Math.max(1_000, Number(process.env.WEB_QA_REQUEST_TIMEOUT_MS || 12_000));

const assetLimit = Number(process.env.WEB_QA_MAX_ASSETS_PER_ROUTE || (process.env.WEB_QA_REQUIRE_COMPLETE === '1' ? 1000 : 100));
if (!Number.isSafeInteger(assetLimit) || assetLimit < 1) throw new Error('WEB_QA_MAX_ASSETS_PER_ROUTE must be a positive integer');

function stripMarkup(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function request(url, { method = 'GET', readBody = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'DTFSeeds-Deterministic-Web-QA/1.1' },
    });
    const contentType = response.headers.get('content-type') || '';
    const body = readBody ? await response.text() : '';
    if (!readBody) await response.body?.cancel().catch(() => {});
    return {
      ok: response.ok,
      status: response.status,
      finalUrl: response.url,
      contentType,
      body,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      finalUrl: url,
      contentType: '',
      body: '',
      error: String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function expectedAssetFamily(url) {
  let pathname = '';
  try { pathname = new URL(url).pathname.toLowerCase(); } catch { return null; }
  if (/\.(?:avif|gif|ico|jpe?g|png|svg|webp)$/.test(pathname)) return 'image';
  if (/\.css$/.test(pathname)) return 'style';
  if (/\.(?:js|mjs)$/.test(pathname)) return 'script';
  if (/\.json$/.test(pathname)) return 'json';
  if (/\.(?:woff2?|ttf|otf)$/.test(pathname)) return 'font';
  if (/\.(?:mp3|ogg|wav)$/.test(pathname)) return 'audio';
  if (/\.(?:mp4|webm)$/.test(pathname)) return 'video';
  return null;
}

function assetContentTypeMatches(family, contentType) {
  const type = String(contentType || '').toLowerCase();
  if (!family) return true;
  if (family === 'image') return type.startsWith('image/');
  if (family === 'style') return type.includes('text/css');
  if (family === 'script') return /(?:javascript|ecmascript)/.test(type);
  if (family === 'json') return /(?:application|text)\/json/.test(type);
  if (family === 'font') return /^(?:font\/|application\/(?:font|octet-stream))/.test(type);
  if (family === 'audio') return type.startsWith('audio/');
  if (family === 'video') return type.startsWith('video/');
  return true;
}
async function checkAsset(url) {
  let result = await request(url, { method: 'HEAD' });
  if (!result.ok && [0, 403, 405, 501].includes(result.status)) {
    result = await request(url, { method: 'GET' });
  }
  if (!result.ok) {
    return `${result.status || 'fetch-error'} ${url}${result.error ? ` (${result.error})` : ''}`;
  }

  const family = expectedAssetFamily(url);
  if (family && /\btext\/html\b/i.test(result.contentType)) {
    return `HTML fallback for ${family} asset: ${url} (content-type ${result.contentType})`;
  }
  if (family && !assetContentTypeMatches(family, result.contentType)) {
    return `unexpected ${family} asset content-type ${result.contentType || '<missing>'}: ${url}`;
  }

  return null;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runWorker));
  return results;
}

let manifest;
try {
  manifest = JSON.parse(await fs.readFile(routeFile, 'utf8'));
} catch (error) {
  console.error(`Route manifest unavailable: ${routeFile}`);
  console.error(String(error));
  process.exit(1);
}

const routes = Array.isArray(manifest.routes) ? manifest.routes : [];
const coverage = manifest.coverage ?? null;
const discoveryFailureCount = Array.isArray(coverage?.failedRoutes) ? coverage.failedRoutes.length : 0;
const coverageGatePassed = Boolean(coverage?.exhausted===true && routes.length>0 && manifest.count===routes.length && coverage.htmlCount===routes.length);
if (!coverageGatePassed) console.warn('Route discovery coverage is PARTIAL or unknown; do not use this report as whole-site evidence.');


const assetOwners = new Map();
const selectedAssets = new Set();

const results = await mapLimit(routes, ROUTE_CONCURRENCY, async (route) => {
  const findings = [];
  const response = await request(route, { method: 'GET', readBody: true });

  if (!response.ok || response.status >= 400) {
    findings.push(`navigation: ${response.status || 'fetch-error'}${response.error ? ` ${response.error}` : ''}`);
  }

  if (response.ok && !isOnSiteFinalDocument(route, response.finalUrl, baseOrigin)) {
    findings.push('navigation: final document redirected outside the canonical HTTPS origin');
  }

  const isHtml = /\btext\/html\b/i.test(response.contentType)
    || /<!doctype\s+html|<html[\s>]/i.test(response.body.slice(0, 5_000));
  if (!isHtml) findings.push(`content-type: expected HTML, received ${response.contentType || 'unknown'}`);

  if (response.body) {
    const visibleText = stripMarkup(response.body);
    if (visibleText.length <= 20) {
      findings.push(`content: only ${visibleText.length} characters after markup removal`);
    }
    if (!/<(?:main\b|h1\b)|\brole\s*=\s*["']main["']/i.test(response.body)) {
      findings.push('semantics: no main landmark, role=main, or h1 in server HTML');
    }

    const discovered = firstPartyAssets(response.body, response.finalUrl || route, baseOrigin);
    for (const asset of discovered.slice(0, assetLimit)) selectedAssets.add(asset);
    for (const asset of discovered) {
      const owners = assetOwners.get(asset) || new Set();
      owners.add(route);
      assetOwners.set(asset, owners);
    }
  }

  return {
    route,
    finalUrl: response.finalUrl,
    status: response.status,
    ...(new URL(route, baseOrigin).pathname.startsWith('/learn/encyclopedia/')?{lessonIdentity:readEncyclopediaLessonIdentity(response.body)}:{}),
    findings,
  };
});

const resultByRoute = new Map(results.map((result) => [result.route, result]));
const uniqueAssets = [...selectedAssets];
const omittedAssets = [...assetOwners.keys()].filter(asset => !selectedAssets.has(asset));
for (const asset of omittedAssets) {
  for (const route of assetOwners.get(asset) || []) {
    const result = resultByRoute.get(route);
    (result.omittedAssets ??= []).push(asset);
  }
}
for (const result of results) {
  if (result.omittedAssets?.length) result.findings.push('asset coverage: ' + result.omittedAssets.length + ' discovered asset(s) not checked within the configured budget');
}
const assetFailures = await mapLimit(uniqueAssets, ASSET_CONCURRENCY, async (asset) => ({
  asset,
  failure: await checkAsset(asset),
}));

for (const { asset, failure } of assetFailures) {
  if (!failure) continue;
  for (const route of assetOwners.get(asset) || []) {
    resultByRoute.get(route)?.findings.push(`asset: ${failure}`);
  }
}

let findingCount = 0;
for (const result of results) {
  findingCount += result.findings.length;
  if (result.findings.length) {
    console.error(`Route health findings for ${result.route}:`);
    for (const finding of result.findings) console.error(`  - ${finding}`);
  } else {
    console.log(`OK ${result.status} ${result.route}`);
  }
}

await fs.mkdir(artifactDir, { recursive: true });
await fs.writeFile(reportPath, JSON.stringify({
  generatedAt: new Date().toISOString(),
  routeCount: routes.length,
  uniqueAssetCount: uniqueAssets.length,
  discoveredAssetCount: assetOwners.size,
  assetCoverageComplete: omittedAssets.length === 0,
  assetOmittedCount: omittedAssets.length,
  assetLimitPerRoute: assetLimit,
  findingCount,
  enforce,
  requireCompleteDiscovery,
  coverageGatePassed,
  discoveryCoverage: coverage,
  discoveryFailureCount,
  concurrency: {
    routes: ROUTE_CONCURRENCY,
    assets: ASSET_CONCURRENCY,
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
  },
  results,
}, null, 2) + '\n');

console.log(`Checked ${routes.length} routes and ${uniqueAssets.length} unique first-party assets; ${findingCount} finding(s). Report: ${reportPath}`);
if ((requireCompleteDiscovery && !coverageGatePassed) || (enforce && (findingCount > 0 || discoveryFailureCount > 0 || routes.length===0))) process.exit(1);
