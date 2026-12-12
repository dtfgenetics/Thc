import { execFileSync as hubExecFileSync } from 'node:child_process';
import { verifyHubContract } from './verify-public-hub-contract.mjs';

export const PACKAGED_HUB_ENTRIES = ['games/index.html', 'tools/index.html', 'projects/index.html'];
const MAX_HUB_BYTES = 1024 * 1024;
const HUB_ZIP_READER = String.raw`
import io, json, sys, zipfile
paths = ['games/index.html', 'tools/index.html', 'projects/index.html']
limit = 1024 * 1024
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read(64 * 1024 * 1024 + 1))) as archive:
    entries = archive.infolist()
    if len(entries) > 5001:
        raise ValueError('Archive entry count exceeds hub inspection limit')
    sources = {}
    for path in paths:
        matches = [entry for entry in entries if entry.filename == path]
        if len(matches) != 1:
            raise ValueError('Expected exactly one packaged hub: ' + path)
        entry = matches[0]
        if entry.is_dir() or entry.file_size < 1 or entry.file_size > limit or entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) or ((entry.external_attr >> 16) & 0o170000) == 0o120000:
            raise ValueError('Invalid or oversized packaged hub: ' + path)
        with archive.open(entry) as stream:
            content = stream.read(limit + 1)
        if len(content) > limit or len(content) != entry.file_size:
            raise ValueError('Packaged hub size differs: ' + path)
        sources[path] = content.decode('utf-8')
    print(json.dumps(sources, ensure_ascii=True))
`;

export function readPackagedHubSources(archive, { exec = hubExecFileSync } = {}) {
  if (!Buffer.isBuffer(archive) || archive.length < 22 || archive.length > 64 * 1024 * 1024) throw new Error('Invalid Public Suite archive bytes for hub preflight');
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const sources = JSON.parse(exec(python, ['-I', '-c', HUB_ZIP_READER], { input: archive, encoding: 'utf8', timeout: 60000, maxBuffer: 20 * 1024 * 1024, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }));
  if (!sources || typeof sources !== 'object' || Array.isArray(sources) || Object.keys(sources).length !== PACKAGED_HUB_ENTRIES.length) throw new Error('Packaged hub source result is incomplete');
  for (const entry of PACKAGED_HUB_ENTRIES) {
    if (typeof sources[entry] !== 'string' || Buffer.byteLength(sources[entry], 'utf8') > MAX_HUB_BYTES) throw new Error(`Missing or oversized packaged hub source: ${entry}`);
    verifyHubContract(sources[entry], sources[entry]);
  }
  return Object.freeze(sources);
}

export async function verifyPackagedHubRoutes(sources, { siteUrl, tag, fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), log = () => {}, attempts = 8 } = {}) {
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 8) throw new Error('Packaged hub verification attempt count is invalid');
  const results = [];
  for (const entry of PACKAGED_HUB_ENTRIES) {
    // Revalidate the frozen archive-derived contract; mutable repository files
    // are never consulted while this release is being verified.
    const source = sources[entry];
    if (typeof source !== 'string') throw new Error(`Missing packaged hub contract: ${entry}`);
    verifyHubContract(source, source);
    const route = '/' + entry.replace(/index\.html$/, '');
    let last;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const url = new URL(`${siteUrl}${route}?dtf_suite_v2=${encodeURIComponent(tag)}-hub-${attempt}`);
        const response = await fetchImpl(url.href, { redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'Cache-Control': 'no-cache, no-store, max-age=0', Pragma: 'no-cache', 'User-Agent': 'DTFSeeds-Suite-Deploy-V2/1.0' } });
        if (!response.ok || response.status !== 200) throw new Error(`HTTP ${response.status}`);
        const actualUrl = new URL(response.url);
        if (actualUrl.origin !== url.origin || actualUrl.pathname !== url.pathname) throw new Error('Hub response came from another origin or route');
        if (!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('content-type') || '')) throw new Error('Hub response is not HTML');
        const lengthHeader = response.headers.get('content-length');
        if (lengthHeader && (!/^\d+$/.test(lengthHeader) || Number(lengthHeader) > MAX_HUB_BYTES * 2)) throw new Error('Hub response declared size exceeds verification bounds');
        const html = await response.text();
        if (html.length <= 400 || Buffer.byteLength(html, 'utf8') > MAX_HUB_BYTES * 2) throw new Error('Hub response size is outside verification bounds');
        const result = verifyHubContract(source, html);
        results.push({ route, ...result });
        log(`Verified ${route} against packaged H1 and ${result.destinations} internal destinations`);
        last = null;
        break;
      } catch (error) {
        last = error;
        if (attempt < attempts) await sleep(1800 + attempt * 700);
      }
    }
    if (last) throw new Error(`Packaged hub verification failed for ${route}: ${last.message}`);
  }
  return results;
}
