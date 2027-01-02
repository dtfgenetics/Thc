import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PACKAGED_HUB_ENTRIES, readPackagedHubSources, verifyPackagedHubRoutes } from './public-suite-packaged-hubs.mjs';
import { verifyHubContract } from './verify-public-hub-contract.mjs';
import { readPackagedAtlas } from './verify-atlas-runtime-live.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const python = process.platform === 'win32' ? 'python' : 'python3';
const source = Object.fromEntries(PACKAGED_HUB_ENTRIES.map(entry => [entry, fs.readFileSync(path.join(root, 'site/public-route-patch', entry), 'utf8')]));
const zipScript = `import io,json,sys,zipfile
out=io.BytesIO()
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as archive:
    for name,html in json.loads(sys.stdin.buffer.read().decode('utf-8')): archive.writestr(name,html)
sys.stdout.buffer.write(out.getvalue())
`;
const zip = entries => execFileSync(python, ['-I', '-c', zipScript], { input: JSON.stringify(entries), maxBuffer: 20 * 1024 * 1024, windowsHide: true, stdio: ['pipe','pipe','pipe'] });
const archive = zip(Object.entries(source));
const fetched = (pages = source, alteration = {}) => async url => {
  const entry = new URL(url).pathname.slice(1) + 'index.html';
  return { ok: true, status: 200, url, headers: { get: name => name === 'content-type' ? 'text/html; charset=utf-8' : null }, text: async () => pages[entry], ...alteration };
};
const options = fetchImpl => ({ siteUrl: 'https://fixture.invalid', tag: 'fixture', attempts: 1, sleep: async () => {}, fetchImpl });

test('current archive supplies all three hub headings and destinations including canonical Tools', async () => {
  const sources = readPackagedHubSources(archive);
  const toolsHeading = verifyHubContract(sources['tools/index.html'], sources['tools/index.html']).heading;
  assert.ok(toolsHeading, 'Tools hub source must expose an H1');
  const results = await verifyPackagedHubRoutes(sources, options(async (url, settings) => {
    assert.equal(settings.redirect, 'error');
    assert.ok(settings.signal instanceof AbortSignal);
    assert.equal(settings.headers['Cache-Control'], 'no-cache, no-store, max-age=0');
    return fetched()(url);
  }));
  assert.equal(results.length, 3);
  assert.ok(results.every(result => result.destinations > 0));
});
test('stale Tools heading and any missing packaged main destination fail', async () => {
  const sources = readPackagedHubSources(archive);
  const tools = source['tools/index.html'];
  const stale = tools.replace(/(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/i, '$1Old tools hub$2');
  await assert.rejects(verifyPackagedHubRoutes(sources, options(fetched({ ...source, 'tools/index.html': stale }))), /tools.*H1/);
  const main = tools.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)[1];
  const destination = [...main.matchAll(/href=["']([^"']+)["']/g)].map(match => match[1]).find(href => href.startsWith('/') && href.length > 2 && !href.startsWith('//') && !href.includes('#'));
  assert.ok(destination);
  const missing = tools.replaceAll(destination, '/removed-destination/');
  await assert.rejects(verifyPackagedHubRoutes(sources, options(fetched({ ...source, 'tools/index.html': missing }))), /missing packaged destinations/);
});
test('archive identity is independent of mutable repository copy and response transport cannot redirect', async () => {
  const altered = { ...source, 'tools/index.html': source['tools/index.html'].replace(/(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/i, '$1Archived release heading$2') };
  const archivedSources = readPackagedHubSources(zip(Object.entries(altered)));
  assert.equal((await verifyPackagedHubRoutes(archivedSources, options(fetched(altered))))[1].heading, 'Archived release heading');
  for (const alteration of [{ status: 404, ok: false }, { url: 'https://other.invalid/tools/' }, { headers: { get: () => 'application/json' } }]) await assert.rejects(verifyPackagedHubRoutes(archivedSources, options(fetched(altered, alteration))), /HTTP|another origin|not HTML/);
});
test('missing, duplicate, oversized and malformed archive inputs fail closed', () => {
  const missing = zip(Object.entries(source).filter(([name]) => name !== 'tools/index.html'));
  const duplicate = zip([...Object.entries(source), ['tools/index.html', source['tools/index.html']]]);
  const oversized = zip(Object.entries({ ...source, 'tools/index.html': 'x'.repeat(1024 * 1024 + 1) }));
  for (const bad of [missing, duplicate, oversized, Buffer.alloc(30)]) assert.throws(() => readPackagedHubSources(bad));
});
test('ZIP inspection consumes the exact already-hashed bytes with bounded isolated child IO', () => {
  assert.deepEqual(readPackagedHubSources(archive, { exec: (file, args, settings) => {
    assert.strictEqual(settings.input, archive);
    assert.deepEqual(args.slice(0,2), ['-I','-c']);
    assert.equal(settings.maxBuffer, 20 * 1024 * 1024);
    assert.equal(settings.timeout, 60000);
    return JSON.stringify(source);
  } }), source);
});

const atlasRoot = path.join(root, 'site/public-route-patch');
const atlasEntries = [
  'atlas/.htaccess', 'atlas/index.html', 'atlas/atlas-3d-bootstrap.js',
  'atlas/atlas-3d-v4.js', 'atlas/atlas-performance-governor.js', 'atlas/atlas-leaf-geometry.mjs',
  ...['index.html', 'leaf-inspector.mjs', 'leaf-section-viewer.mjs', 'cell-explorer.mjs',
    'atlas-tap-tracker.mjs', 'leaf-regions.mjs', 'leaf-section-geometry.mjs', 'cell-surface.mjs',
    'cell-parts.mjs', 'vendor/cellbook/material-policy.mjs'].map(name => 'atlas/anatomy-explorer/' + name),
].map(entry => [entry, fs.readFileSync(path.join(atlasRoot, entry), 'utf8')]);
const floralPath = 'atlas/atlas-flower-geometry.mjs';
if (fs.existsSync(path.join(atlasRoot, floralPath))) atlasEntries.push([floralPath, fs.readFileSync(path.join(atlasRoot, floralPath), 'utf8')]);
const productionArchive = zip([...Object.entries(source), ...atlasEntries]);
const originalFiles = [
  ['/atlas/.htaccess', 'previous policy'],
  ['/atlas/anatomy-explorer/cell-explorer.mjs', 'previous module'],
  ['/unrelated/index.html', 'unrelated content'],
];
const hubArt = '/games/assets/high-land-board-hub-720.webp';
const hubArtBytes = fs.readFileSync(path.join(root, 'site/public-route-patch', hubArt.slice(1)));
const atlasAsset = '/assets/education/infographics/chlorosis-pattern-check.svg';
const atlasBytes = fs.readFileSync(path.join(root, 'site/public-route-patch', atlasAsset.slice(1)));
const directoryArtwork = new Map(Object.values(JSON.parse(fs.readFileSync(path.join(root, 'data/directory-artwork.json'), 'utf8'))).map(entry => [entry, fs.readFileSync(path.join(root, 'site/public-route-patch', entry.slice(1)))]));
let assembled, resourceAssembled, productionAssembled;
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'dtf-hub-transaction-'));
try {
  const output = path.join(temporary, 'publisher.mjs');
  // Reproduce Git's LF checkout used by Linux CI without touching pinned fragments.
  const fixtureScripts = path.join(temporary, 'scripts');
  fs.mkdirSync(path.join(fixtureScripts, 'wordpress-suite-v2'), { recursive: true });
  for (const name of ['assemble-wordpress-suite-v2.py', 'assemble-wordpress-resource-v2.py', 'public-suite-packaged-hubs.mjs', 'verify-public-hub-contract.mjs']) fs.writeFileSync(path.join(fixtureScripts, name), fs.readFileSync(path.join(root, 'scripts', name), 'utf8').replaceAll('\r\n', '\n'));
  for (let index = 0; index < 7; index++) {
    const name = `part-${String(index).padStart(2, '0')}.jsfrag`;
    fs.writeFileSync(path.join(fixtureScripts, 'wordpress-suite-v2', name), fs.readFileSync(path.join(root, 'scripts/wordpress-suite-v2', name), 'utf8').replaceAll('\r\n', '\n'));
  }
  fs.copyFileSync(path.join(root, 'scripts/wordpress_suite_registry_patch.py'), path.join(fixtureScripts, 'wordpress_suite_registry_patch.py'));
  fs.cpSync(path.join(root, 'site/deployment'), path.join(temporary, 'site/deployment'), { recursive: true });
  // The assembler validates exact artwork bytes against its own repository root.
  fs.copyFileSync(path.join(root, 'scripts/directory_artwork_scope.py'), path.join(fixtureScripts, 'directory_artwork_scope.py'));
  fs.mkdirSync(path.join(temporary, 'data'), { recursive: true });
  fs.copyFileSync(path.join(root, 'data/directory-artwork.json'), path.join(temporary, 'data/directory-artwork.json'));
  fs.cpSync(path.join(root, 'site/public-route-patch/directory-artwork'), path.join(temporary, 'site/public-route-patch/directory-artwork'), { recursive: true });
  const report = execFileSync(python, [path.join(fixtureScripts, 'assemble-wordpress-suite-v2.py'), output], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.match(report, /base_sha256=479252d39c24435f69d56daede14bf91a91532dd150b392b89bdad9df700b95c/);
  execFileSync(process.execPath, ['--check', output], { windowsHide: true, timeout: 60000 });
  assembled = fs.readFileSync(output, 'utf8');
  const resourceOutput = path.join(temporary, 'resource-publisher.mjs');
  execFileSync(python, [path.join(fixtureScripts, 'assemble-wordpress-resource-v2.py'), resourceOutput, 'high-iq'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 120000 });
  execFileSync(process.execPath, ['--check', resourceOutput], { windowsHide: true, timeout: 60000 });
  resourceAssembled = fs.readFileSync(resourceOutput, 'utf8');
  const productionOutput = path.join(temporary, 'production-publisher.mjs');
  execFileSync(python, [path.join(root, 'scripts/assemble-wordpress-suite-resource-aware.py'), productionOutput], { cwd: root, timeout: 120000 });
  productionAssembled = fs.readFileSync(productionOutput, 'utf8');
} finally { fs.rmSync(temporary, { recursive: true, force: true }); }

async function publisherHarness(bytes, { stale = false, publisherText = assembled, atlasResponse = {}, hubArtResponse = {}, moduleMime = 'text/javascript', staleModule = false, modulePath = '/atlas/anatomy-explorer/cell-explorer.mjs', candidateEntries = atlasEntries } = {}) {
  const calls = [], messages = [];
  const publicFiles = new Map(originalFiles);
  const candidateFiles = new Map(candidateEntries.map(([entry, text]) => ['/' + entry, text]));
  let code = publisherText.replaceAll('\r\n', '\n');
  for (const line of ["import fs from 'node:fs';\n", "import crypto from 'node:crypto';\n", "import { execFileSync as hubExecFileSync } from 'node:child_process';\n", "import { execFileSync as atlasExecFileSync } from 'node:child_process';\n"]) code = code.replace(line, '');
  const anchor = '\ntry {\n  const pre = await queryCodeSnippetsPlugin();';
  assert.equal(code.split(anchor).length, 2);
  code = code.replace(anchor, `
queryCodeSnippetsPlugin = async () => ({ plugin: 'fixture/plugin', status: 'active' });
wpGetRetry = async () => ({ ok: true });
wpRequest = async () => { calls.push('wordpress-write'); return { ok: true, body: { id: 1 } }; };
uploadArchive = async () => { calls.push('upload'); };
commitWithRecovery = async () => { calls.push('commit'); for (const [entry, text] of candidateFiles) publicFiles.set(entry, text); };
flushHostingerCacheBestEffort = async () => true;
verifyRoute = async route => { calls.push('verify-route:' + route); return true; };
getState = async () => ({ status: 'deployed', applied: ['tools'] });
postSuite = async operation => { calls.push(operation);
  if (operation === 'rollback') {
    for (const entry of candidateFiles.keys()) publicFiles.delete(entry);
    for (const [entry, text] of originalFiles) publicFiles.set(entry, text);
  }
  return { body: { ok: true } }; };
cleanupTemporaryTools = async () => {};
${anchor}`);
  const pages = { ...source, ...(stale ? { 'tools/index.html': source['tools/index.html'].replace(/(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/i, '$1Old tools hub$2') } : {}) };
  const run = vm.runInNewContext(`(async () => {${code}\n})()`, {
    process: { platform: process.platform, argv: ['node','publisher','fixture.zip'], env: { WP_API_USERNAME: 'fixture', WP_API_PASSWORD: 'fixture', WP_SITE_URL: 'https://fixture.invalid' } },
    fs: { existsSync: () => true, readFileSync: () => bytes }, crypto, hubExecFileSync: execFileSync, atlasExecFileSync: execFileSync,
    candidateFiles, publicFiles, originalFiles,
    Buffer, URL, AbortSignal, setTimeout: callback => { callback(); return 1; }, calls,
    console: { log: message => messages.push(String(message)), warn() {}, error() {} },
    fetch: async (url, settings) => {
      calls.push('fetch:' + new URL(url).pathname);
      if (directoryArtwork.has(new URL(url).pathname)) {
        assert.equal(settings.redirect, 'error');
        return { status: 200, url, headers: { get: name => name === 'content-type' ? 'image/webp' : null }, body: [directoryArtwork.get(new URL(url).pathname)] };
      }
      if (new URL(url).pathname === hubArt) {
        return { status: 200, url, headers: { get: () => 'image/webp' }, body: [hubArtBytes], ...hubArtResponse };
      }
      if (new URL(url).pathname === atlasAsset) {
        return { ok: true, status: 200, url, headers: { get: () => 'image/svg+xml; charset=UTF-8' }, body: [atlasBytes], ...atlasResponse };
      }
      if (new URL(url).pathname === '/puzzles/current.json') return { ok: true, text: async () => '{}' };
      if (new URL(url).pathname.endsWith('/api.php')) return { ok: true, json: async () => ({ game: null }) };
      const parsed = new URL(url);
      if (parsed.pathname.startsWith('/atlas/')) {
        const entry = parsed.pathname.endsWith('/') ? parsed.pathname + 'index.html' : parsed.pathname;
        const module = entry === modulePath;
        const contentType = entry.endsWith('.html') ? 'text/html' : module ? moduleMime : 'application/x-javascript';
        const content = module && staleModule ? String(publicFiles.get(entry)).replace(/./, 'X') : publicFiles.get(entry);
        if (!content) throw new Error('Unserved Atlas fixture path: ' + entry);
        assert.equal(settings.redirect, 'manual');
        assert.equal(parsed.searchParams.has('dtf_atlas_verify'), false, 'must not bypass browser cache key');
        return { status: 200, url, headers: {get: () => contentType}, body: [Buffer.from(content)] };
      }
      return fetched(pages)(url, settings);
    },
  });
  return { calls, messages, publicFiles, run };
}
test('assembled publisher rejects malformed ZIP before any fetch or WordPress mutation', async () => {
  const harness = await publisherHarness(Buffer.alloc(30));
  await assert.rejects(harness.run);
  assert.deepEqual(harness.calls, []);
});
test('assembled publisher verifies current packaged hubs before finalizing and rolls stale content back', async () => {
  const current = await publisherHarness(archive);
  await current.run;
  assert.ok(current.calls.indexOf('fetch:/tools/') < current.calls.indexOf('finalize'));
  assert.equal(current.calls.includes('rollback'), false);
  assert.ok(current.messages.some(message => message.includes('"ok":true')));
  const stale = await publisherHarness(archive, { stale: true });
  await assert.rejects(stale.run, /Packaged hub verification failed/);
  assert.ok(stale.calls.indexOf('rollback') > stale.calls.indexOf('commit'));
  assert.ok(stale.calls.indexOf('finalize') > stale.calls.indexOf('rollback'), 'only rollback cleanup finalizes after failure');
  assert.equal(stale.messages.some(message => message.includes('"ok":true')), false);
});


test('independent High IQ publisher accepts its resource-only archive without requiring suite hubs', async () => {
  assert.doesNotMatch(resourceAssembled, /packagedHubVerifier|packagedHubSources|HUB_ZIP_READER/);
  assert.match(resourceAssembled, /Resource manifest identity does not match the fixed publisher/);
  assert.match(resourceAssembled, /dtf_resource_high_iq_deploy_lock/);
  const resource = JSON.parse(fs.readFileSync(path.join(root,'site/deployment/release-resources.json'),'utf8')).resources['high-iq'];
  const resourceArchive = zip([
    ...resource.requiredFiles.map(entry => [entry, entry.endsWith('index.html') ? '<!doctype html><html><body><h1>High IQ</h1></body></html>' : 'fixture']),
    ['.dtf-resource-manifest.json', JSON.stringify({ schemaVersion:1, purpose:'dtfseeds-public-resource',resourceId:'high-iq',route:resource.route,artifactRoot:resource.artifactRoot,productionTarget:resource.productionTarget,checkpointTag:resource.checkpointTag })],
  ]);
  const result = await publisherHarness(resourceArchive, { publisherText: resourceAssembled });
  await result.run;
  assert.deepEqual(result.calls.filter(call => call.startsWith('verify-route:')), ['verify-route:/games/high-iq/']);
  assert.equal(result.calls.includes('rollback'),false);
  assert.ok(result.calls.includes('finalize'));
  assert.ok(result.messages.some(message=>message.includes('"verifiedRoutes":1')));
});

test('production suite confirms exact Atlas SVG while rollback remains available', async () => {
  const candidate = await publisherHarness(productionArchive, { publisherText: productionAssembled });
  await candidate.run;
  const fetchedAt = candidate.calls.indexOf('fetch:' + atlasAsset);
  assert.ok(fetchedAt > candidate.calls.indexOf('commit') && fetchedAt < candidate.calls.indexOf('finalize'),
    'production must check the illustration after commit and before finalization');
  assert.equal(candidate.calls.includes('rollback'), false);
  for (const atlasResponse of [
    { status: 404, ok: false },
    { headers: { get: () => 'text/html' } },
    { body: [Buffer.alloc(atlasBytes.length, 32)] },
    { body: [Buffer.alloc(atlasBytes.length + 1)] },
    { url: 'https://other.invalid' + atlasAsset }
  ]) {
    const bad = await publisherHarness(productionArchive, { publisherText: productionAssembled, atlasResponse });
    await assert.rejects(bad.run, /Atlas illustration/);
    assert.ok(bad.calls.indexOf('rollback') > bad.calls.indexOf('commit'));
    assert.ok(bad.calls.indexOf('finalize') > bad.calls.indexOf('rollback'));
    assert.equal(bad.messages.some(message => message.includes('"ok":true')), false);
  }
});

test('protected suite refuses missing and duplicate Atlas archive entries before WordPress mutation', async () => {
  const atlasPolicy = atlasEntries[0];
  assert.equal(atlasPolicy[0], 'atlas/.htaccess');
  for (const entries of [atlasEntries.slice(1), [...atlasEntries, atlasPolicy]]) {
    const bad = await publisherHarness(zip([...Object.entries(source), ...entries]), { publisherText: productionAssembled });
    await assert.rejects(bad.run, /Command failed/);
    assert.deepEqual(bad.calls, []);
  }
});

test('right Atlas module bytes with HTTP 200 text/plain or stale bytes roll back before cleanup', async () => {
  const success = await publisherHarness(productionArchive, { publisherText: productionAssembled });
  await success.run;
  const module = '/atlas/anatomy-explorer/cell-explorer.mjs';
  assert.ok(success.calls.indexOf('fetch:' + module) > success.calls.indexOf('commit'));
  assert.ok(success.calls.indexOf('fetch:' + module) < success.calls.indexOf('finalize'));
  assert.ok(success.messages.some(message => message.includes('Verified '+readPackagedAtlas(productionArchive,'https://fixture.invalid').urls.size+' exact Atlas runtime URLs')));
  for (const opts of [{moduleMime: 'text/plain'}, {staleModule: true}]) {
    const broken = await publisherHarness(productionArchive, {publisherText: productionAssembled, ...opts});
    await assert.rejects(broken.run, /Atlas runtime URLs failed verification/);
    assert.ok(broken.calls.indexOf('rollback') > broken.calls.indexOf('fetch:' + module));
    assert.ok(broken.calls.indexOf('finalize') > broken.calls.indexOf('rollback'));
    assert.deepEqual([...broken.publicFiles].sort(), [...originalFiles].sort());
    assert.equal(broken.messages.some(message => message.includes('"ok":true')), false);
  }
});

test('floral helper is verified before finalization and rolls back bad MIME or stale bytes', async () => {
  // Qualify the next generation even when main still mirrors the previous renderer.
  // Use the exact current imports and change only the version and extra dependency.
  const entries = atlasEntries.filter(([name]) => name !== floralPath).map(([name, content]) => [
    name,
    name === 'atlas/atlas-3d-v4.js'
      ? content.replace(/PLANT_ATLAS_V4_VERSION\s*=\s*['"][^'"]+['"]/, "PLANT_ATLAS_V4_VERSION = '4.2.3'")
        .replace(/^import .*atlas-flower-geometry\.mjs.*\n/gm, '') + "\nimport './atlas-flower-geometry.mjs?v=1';\n"
      : content
  ]);
  entries.push([floralPath, 'export const bractFixture=1;']);
  const candidateArchive = zip([...Object.entries(source), ...entries]);
  const baseOptions = {publisherText: productionAssembled, candidateEntries: entries, modulePath: '/'+floralPath};
  const success = await publisherHarness(candidateArchive, baseOptions);
  await success.run;
  assert.ok(success.calls.indexOf('fetch:/'+floralPath)>success.calls.indexOf('commit'));
  assert.ok(success.calls.indexOf('fetch:/'+floralPath)<success.calls.indexOf('finalize'));
  assert.ok(success.messages.some(message=>message.includes('Verified 14 exact Atlas runtime URLs')));
  for (const fault of [{moduleMime:'text/plain'}, {staleModule:true}]) {
    const failed=await publisherHarness(candidateArchive,{...baseOptions,...fault});
    await assert.rejects(failed.run,/1 of 14 Atlas runtime URLs failed verification/);
    assert.ok(failed.calls.indexOf('rollback')>failed.calls.indexOf('fetch:/'+floralPath));
    assert.ok(failed.calls.indexOf('finalize')>failed.calls.indexOf('rollback'));
    assert.deepEqual([...failed.publicFiles].sort(),[...originalFiles].sort());
    assert.equal(failed.messages.some(message=>message.includes('"ok":true')),false);
  }
  const missing=await publisherHarness(zip([...Object.entries(source),...entries.filter(([name])=>name!==floralPath)]),baseOptions);
  await assert.rejects(missing.run,/Missing Atlas runtime source/);
  assert.deepEqual(missing.calls,[]);
});

test('production publishes only the exact hub artwork and verifies it before closing rollback', async () => {
  const exactFile = hubArt.slice(1);
  for (const key of ['targets','required','exact_files']) {
    const list = productionAssembled.match(new RegExp('\\$' + key + ' = \\[([^\\]]+)\\]'))?.[1];
    assert.ok(list?.includes("'" + exactFile + "'"), key + ' must contain the exact WebP');
  }
  const prefixes = productionAssembled.match(/\$prefixes = \[([^\]]+)\]/)?.[1];
  assert.ok(prefixes && !prefixes.includes("'games/assets/'"), 'must not allow unrelated games assets');
  const good = await publisherHarness(productionArchive, { publisherText: productionAssembled });
  await good.run;
  assert.ok(good.calls.indexOf('fetch:' + hubArt) > good.calls.indexOf('commit'));
  assert.ok(good.calls.indexOf('fetch:' + hubArt) < good.calls.indexOf('finalize'));
  for (const hubArtResponse of [{status:404}, {headers:{get:()=> 'text/html'}}, {body:[Buffer.alloc(hubArtBytes.length)]}]) {
    const bad = await publisherHarness(productionArchive, { publisherText: productionAssembled, hubArtResponse });
    await assert.rejects(bad.run, /Games Hub artwork/);
    assert.ok(bad.calls.includes('rollback'));
  }
});
