import { execFileSync as atlasExecFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Verify the browser's actual import URLs, including their existing cache versions.
// Do not append a cache-buster: that could conceal a stale asset visitors receive.
const links = [
  ['atlas/index.html','atlas/atlas-3d-bootstrap.js'],
  ['atlas/atlas-3d-bootstrap.js','atlas/atlas-3d-v4.js'],
  ['atlas/atlas-3d-bootstrap.js','atlas/atlas-performance-governor.js'],
  ['atlas/atlas-3d-v4.js','atlas/atlas-leaf-geometry.mjs'],
  ['atlas/anatomy-explorer/index.html','atlas/anatomy-explorer/leaf-inspector.mjs'],
  ['atlas/anatomy-explorer/index.html','atlas/anatomy-explorer/leaf-section-viewer.mjs'],
  ['atlas/anatomy-explorer/index.html','atlas/anatomy-explorer/cell-explorer.mjs'],
  ['atlas/anatomy-explorer/leaf-section-viewer.mjs','atlas/anatomy-explorer/atlas-tap-tracker.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/atlas-tap-tracker.mjs'],
  ['atlas/anatomy-explorer/leaf-section-viewer.mjs','atlas/anatomy-explorer/leaf-regions.mjs'],
  ['atlas/anatomy-explorer/leaf-section-viewer.mjs','atlas/anatomy-explorer/leaf-section-geometry.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/cell-surface.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/cell-parts.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/vendor/cellbook/material-policy.mjs']
];
const expandedLinks = [["atlas/atlas-3d-v4.js","atlas/atlas-specimen-controller-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-sectioning-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-annotation-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-material-library-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-microscopy-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-context-recovery-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-specimen-ui-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-glb-loader-v1.js"],["atlas/atlas-3d-v4.js","atlas/atlas-perf-monitor-v1.js"]];
const floralLink = ['atlas/atlas-3d-v4.js','atlas/atlas-flower-geometry.mjs'];

// V4.2.2 has no floral helper. Require it from V4.2.3 onward, or
// whenever a renderer explicitly imports it (including a backport).
function requiresFloralHelper(source) {
  const version = source.match(/PLANT_ATLAS_V4_VERSION\s*=\s*['"](\d+)\.(\d+)\.(\d+)['"]/);
  const newer = version && (+version[1]>4 || (+version[1]===4 && (+version[2]>2 || (+version[2]===2 && +version[3]>=3))));
  return Boolean(newer || source.includes('atlas-flower-geometry.mjs'));
}
// Inspect only the declared Atlas files, from the same archive uploaded by the
// transaction. Reject duplicate entries, encrypted files and unbounded reads.
const atlasArchiveReader = String.raw`
import base64, io, json, sys, zipfile
paths = json.loads(sys.argv[1])
optional = json.loads(sys.argv[2])
limit = 512 * 1024
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read(64 * 1024 * 1024 + 1))) as archive:
    entries = archive.infolist()
    if len(entries) > 5001:
        raise ValueError('Atlas archive entry count exceeds deployment limit')
    sources = {}
    for path in paths + optional:
        matches = [entry for entry in entries if entry.filename == path]
        if not matches and path in optional:
            continue
        if len(matches) != 1:
            raise ValueError('Expected exactly one Atlas entry: ' + path)
        entry = matches[0]
        if entry.is_dir() or entry.file_size < 1 or entry.file_size > limit or entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) or ((entry.external_attr >> 16) & 0o170000) == 0o120000:
            raise ValueError('Invalid Atlas archive entry: ' + path)
        with archive.open(entry) as stream:
            content = stream.read(limit + 1)
        if len(content) != entry.file_size:
            raise ValueError('Atlas archive entry size differs: ' + path)
        sources[path] = base64.b64encode(content).decode('ascii')
    print(json.dumps(sources))
`;

export function readPackagedAtlas(archive, base) {
  if (!Buffer.isBuffer(archive) || archive.length < 22 || archive.length > 64 * 1024 * 1024) throw Error('Invalid Atlas archive bytes');
  const paths = [...new Set([...links.flat(), 'atlas/.htaccess'])];
  const sources = JSON.parse(atlasExecFileSync('python3', ['-I', '-c', atlasArchiveReader, JSON.stringify(paths), JSON.stringify([floralLink[1], ...expandedLinks.map(([, target]) => target), 'atlas/data/evidence-registry-v1.json'])], {
    input: archive, encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024, stdio: ['pipe','pipe','pipe']
  }));
  const files = new Map(Object.entries(sources).map(([path, bytes]) => [path, Buffer.from(bytes, 'base64')]));
  return atlasRuntimeContract(path => files.get(path), base);
}

export function importUrl(source,parent,target,base){
  const parentUrl=new URL(parent,base);
  const expected=new URL(target,base);
  const matches=new Set();
  for(const match of source.matchAll(/["']([^"'\s]+\.(?:mjs|js)(?:\?[^"'\s]*)?)["']/g)){
    const url=new URL(match[1],parentUrl);
    if(url.origin===expected.origin && url.pathname===expected.pathname && !url.hash)matches.add(url.href);
  }
  if(matches.size!==1)throw Error(`Expected exactly one import URL for ${target} in ${parent}; found ${matches.size}`);
  return [...matches][0];
}
// WHATWG MIME Sniffing Standard: JavaScript MIME type essence match.
// Legacy aliases are browser-compatible; text/javascript remains preferred.
const jsMimeTypes=new Set([
  'application/ecmascript','application/javascript','application/x-ecmascript','application/x-javascript',
  'text/ecmascript','text/javascript','text/javascript1.0','text/javascript1.1','text/javascript1.2',
  'text/javascript1.3','text/javascript1.4','text/javascript1.5','text/jscript','text/livescript',
  'text/x-ecmascript','text/x-javascript'
]);
export async function verifyAsset(url,expected,fetcher=fetch){
  const json = new URL(url).pathname.endsWith('.json');
  const response=await fetcher(url,{redirect:'manual',headers:{'Cache-Control':'no-cache',Accept:json?'application/json':'text/javascript, application/javascript'},signal:AbortSignal.timeout(20000)});
  if(response.url && response.url!==url)throw Error(`${url}: response came from another URL`);
  if(response.status!==200)throw Error(`${url}: expected HTTP 200, got ${response.status}`);
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(json ? mime !== 'application/json' : !jsMimeTypes.has(mime))throw Error(`${url}: unexpected JavaScript MIME ${mime}`);
  if (!(await readBounded(response, expected.length)).equals(expected)) throw Error(`${url}: deployed bytes differ from source`);
}

async function readBounded(response, limit) {
  if (!response.body) throw Error('Atlas response body is absent');
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > limit) throw Error('Atlas response exceeds verification byte limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function atlasRuntimeContract(read, base) {
  base = new URL('/', base).href;
  const urls = new Map();
  const pages = new Map();
  const renderer = read(floralLink[0]).toString('utf8');
  const runtimeLinks = [...links, ...(requiresFloralHelper(renderer) ? [floralLink] : []), ...expandedLinks.filter(([, target]) => renderer.includes(target.split('/').pop()))];
  for (const [parent, target] of runtimeLinks) {
    const url = importUrl(read(parent).toString('utf8'), parent, target, base);
    if (parent.endsWith('/index.html')) {
      if (!pages.has(parent)) pages.set(parent, []);
      pages.get(parent).push({ target, url });
    }
    const expected = read(target);
    if (!Buffer.isBuffer(expected) || !expected.length) throw Error(`Missing Atlas runtime source: ${target}`);
    urls.set(url, expected);
  }
  if (renderer.includes('/atlas/data/evidence-registry-v1.json')) {
    const target = 'atlas/data/evidence-registry-v1.json';
    const expected = read(target);
    if (!Buffer.isBuffer(expected) || !expected.length) throw Error(`Missing Atlas runtime source: ${target}`);
    JSON.parse(expected.toString('utf8'));
    urls.set(new URL(target, base).href, expected);
  }
  return { base, pages, urls };
}

export async function verifyAtlasContract({base, pages, urls}, fetcher = fetch) {
  for (const [parent, imports] of pages) {
    const page = new URL(parent.replace(/index\.html$/, ''), base);
    const response = await fetcher(page.href, {redirect:'manual',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
    if (response.status !== 200 || (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'text/html') throw Error(`${page}: invalid page response`);
    if (response.url && response.url !== page.href) throw Error(`${page}: response came from another URL`);
    const source = (await readBounded(response, 1024 * 1024)).toString('utf8');
    for (const {target, url} of imports) {
      const actual = importUrl(source, parent, target, base);
      if (actual !== url) throw Error(`${page}: stale import URL ${actual}`);
    }
  }

  // Bound concurrency so a failing origin cannot leave a transaction waiting
  // for thirteen serial timeouts. Check each actual browser URL unchanged.
  let failures = 0;
  const assets = [...urls];
  for (let offset = 0; offset < assets.length; offset += 4) {
    const results = await Promise.allSettled(assets.slice(offset, offset + 4).map(async ([url, expected]) => {
      await verifyAsset(url, expected, fetcher);
      console.log('PASS',url);
    }));
    for (const result of results) {
      if (result.status === 'fulfilled') continue;
      failures += 1;
      console.error('FAIL',result.reason.message);
    }
  }
  if (failures) throw Error(`${failures} of ${urls.size} Atlas runtime URLs failed verification`);
  console.log(`Verified ${urls.size} exact Atlas runtime URLs.`);
}

export async function verifyAtlas({base='https://dtfseeds.com/',root='site/public-route-patch',fetcher=fetch}={}){
  const contract = atlasRuntimeContract(path => readFileSync(resolve(root,path)), base);
  await verifyAtlasContract(contract, fetcher);
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  await verifyAtlas({base:process.env.DTF_SITE_URL||'https://dtfseeds.com/',root:process.env.DTF_ATLAS_SOURCE_ROOT||'site/public-route-patch'});
}
