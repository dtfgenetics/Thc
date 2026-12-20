import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const manifestPath = fileURLToPath(new URL('../data/upstream-acquisition-v1.json', import.meta.url));
const hash = (bytes, algorithm = 'sha256', encoding = 'hex') => createHash(algorithm).update(bytes).digest(encoding);
const commit = /^[0-9a-f]{40}$/;
const digest = /^[0-9a-f]{64}$/;
const safePath = p => typeof p === 'string' && !isAbsolute(p) &&
  p.split('/').every(part => /^[a-zA-Z0-9_.@-]+$/.test(part) && part !== '.' && part !== '..');

export function validateManifest(m) {
  if (m?.schemaVersion !== 1 || !Array.isArray(m.candidates) || !m.candidates.length) throw Error('Invalid manifest');
  const ids = new Set(), paths = new Set();
  for (const c of m.candidates) {
    if (!safePath(c.id) || c.id.includes('/') || ids.has(c.id) ||
        !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(c.repository) || !commit.test(c.commit)) throw Error('Invalid or duplicate candidate');
    ids.add(c.id);
    if (!['ACQUIRED_EVALUATION_ONLY', 'QUARANTINED', 'REFERENCE_ONLY', 'LICENSE_HOLD'].includes(c.disposition)) throw Error('Invalid disposition');
    const eligible = ['ACQUIRED_EVALUATION_ONLY', 'QUARANTINED'].includes(c.disposition);
    if (eligible !== Boolean(c.artifact)) throw Error('Artifact/disposition mismatch');
    if (!eligible) continue;
    const a = c.artifact;
    if (!['MIT','Apache-2.0'].includes(c.license) || !safePath(c.licensePath) || !commit.test(c.licenseBlob) ||
        !safePath(a.path) || paths.has(a.path) || !digest.test(a.sha256) ||
        !Number.isSafeInteger(a.sizeBytes) || a.sizeBytes <= 0) throw Error('Invalid artifact identity');
    paths.add(a.path);
    const prefix = c.disposition === 'QUARANTINED' ? 'quarantine/' : 'packages/';
    if (!a.path.startsWith(prefix)) throw Error('Incorrect quarantine boundary');
    if (a.kind === 'npm') {
      if (!/^[a-z0-9][a-z0-9.-]*$/.test(a.package) || !/^\d+\.\d+\.\d+$/.test(a.version) ||
          !/^sha512-[A-Za-z0-9+/]{86}==$/.test(a.integrity) || !a.path.endsWith('/' + a.package + '-' + a.version + '.tgz')) throw Error('Invalid npm pin');
    } else if (a.kind === 'git-archive') {
      if (c.disposition !== 'QUARANTINED' || !commit.test(a.tree) ||
          !digest.test(a.tarSha256) || !safePath(a.prefix.slice(0,-1)) || !a.prefix.endsWith('/') ||
          !Array.isArray(a.paths) || !a.paths.length || !a.paths.every(safePath) ||
          !a.paths.includes(c.licensePath) || !a.path.endsWith('.tar.gz')) throw Error('Invalid source archive pin');
    } else throw Error('Unknown acquisition kind');
  }
  return m;
}

export const selectedCandidates = (manifest, includeQuarantine = false) =>
  validateManifest(manifest).candidates.filter(c => c.disposition === 'ACQUIRED_EVALUATION_ONLY' ||
    (includeQuarantine && c.disposition === 'QUARANTINED'));

export function verifyArtifact(c, bytes) {
  const a = c.artifact;
  if (a.kind === 'npm') {
    if (bytes.length !== a.sizeBytes || hash(bytes) !== a.sha256 || 'sha512-' + hash(bytes, 'sha512', 'base64') !== a.integrity)
      throw Error(c.id + ': npm artifact integrity mismatch');
  } else if (a.kind === 'git-archive') {
    // The unpacked Git tar is deterministic; gzip headers/compression may vary by platform.
    if (hash(gunzipSync(bytes)) !== a.tarSha256) throw Error(c.id + ': source archive integrity mismatch');
  } else throw Error('Unknown artifact kind');
  return true;
}

function run(command, args, options = {}) {
  const r = spawnSync(command, args, { maxBuffer: 128 * 1024 * 1024, ...options });
  if (r.error || r.status !== 0) throw Error(command + ' failed: ' + (r.error?.message ?? String(r.stderr ?? '').slice(0, 2000)));
  return r.stdout;
}

function fetchCandidate(c, directory) {
  const a = c.artifact, destination = join(directory, a.path);
  mkdirSync(dirname(destination), { recursive: true });
  if (a.kind === 'npm') {
    const result = JSON.parse(run('npm', ['pack', '--ignore-scripts', '--json', '--registry=https://registry.npmjs.org',
      '--pack-destination', dirname(destination), a.package + '@' + a.version], { encoding: 'utf8' }));
    if (result.length !== 1 || result[0].filename !== destination.split('/').at(-1) || result[0].integrity !== a.integrity)
      throw Error(c.id + ': unexpected npm pack receipt');
  } else {
    const scratch = mkdtempSync(join(tmpdir(), 'thc-upstream-'));
    try {
      const git = args => run('git', ['-C', scratch, ...args]);
      git(['init', '--quiet', '--template=']);
      git(['config', 'core.hooksPath', '/dev/null']);
      if (process.env.SSL_CERT_FILE && existsSync(process.env.SSL_CERT_FILE)) git(['config', 'http.sslCAInfo', process.env.SSL_CERT_FILE]);
      git(['remote', 'add', 'origin', 'https://github.com/' + c.repository + '.git']);
      git(['fetch', '--depth=1', '--filter=blob:none', 'origin', c.commit]);
      if (String(git(['rev-parse', 'FETCH_HEAD'])).trim() !== c.commit ||
          String(git(['rev-parse', c.commit + '^{tree}'])).trim() !== a.tree ||
          String(git(['rev-parse', c.commit + ':' + c.licensePath])).trim() !== c.licenseBlob) throw Error('Git pin mismatch');
      git(['sparse-checkout', 'set', '--no-cone', ...a.paths.map(p => '/' + p)]);
      git(['checkout', '--detach', c.commit]);
      const tar = git(['archive', '--format=tar', '--prefix=' + a.prefix, c.commit, ...a.paths]);
      if (hash(tar) !== a.tarSha256) throw Error('Source archive differs from reviewed tar');
      writeFileSync(destination, run('gzip', ['-n'], { input: tar }), { flag: 'wx' });
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  verifyArtifact(c, readFileSync(destination));
}

function main() {
  const [mode, folder, flag, ...extra] = process.argv.slice(2);
  if (!['fetch', 'verify'].includes(mode) || !folder || (flag && flag !== '--include-quarantine') || extra.length)
    throw Error('Usage: node scripts/acquire-upstream-candidates.mjs fetch|verify DIRECTORY [--include-quarantine]');
  const directory = resolve(folder);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const selected = selectedCandidates(manifest, flag === '--include-quarantine');
  if (mode === 'fetch') {
    if (process.platform === 'win32') throw Error('Use WSL or a POSIX shell for fetch (Git, npm and gzip required). Verify is portable.');
    // Never overwrite a previous intake or write into a project directory by mistake.
    mkdirSync(directory);
  }
  for (const c of selected) {
    if (mode === 'fetch') fetchCandidate(c, directory);
    else verifyArtifact(c, readFileSync(join(directory, c.artifact.path)));
    console.log(c.id + ': verified (' + c.disposition + ')');
  }
  console.log('Verified ' + selected.length + ' artifacts. No upstream scripts executed or runtime dependencies installed.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
