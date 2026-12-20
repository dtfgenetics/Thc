import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import test from 'node:test';
import { selectedCandidates, validateManifest, verifyArtifact } from './acquire-upstream-candidates.mjs';

const manifest = JSON.parse(readFileSync(new URL('../data/upstream-acquisition-v1.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(manifest);
const sha = b => createHash('sha256').update(b).digest('hex');
test('all eight candidates have unique immutable identities', () => {
  assert.equal(validateManifest(manifest).candidates.length, 8);
  assert.equal(new Set(manifest.candidates.map(c => c.commit)).size, 8);
});
test('default selection excludes held and quarantined candidates', () => {
  assert.deepEqual(selectedCandidates(manifest).map(c => c.id), ['howler','dexie','phaser']);
  assert.deepEqual(selectedCandidates(manifest, true).map(c => c.id), ['howler','dexie','phaser','boardgameio','human-atlas']);
});
test('invalid paths, mutable pins and duplicate IDs fail closed', () => {
  for (const modify of [
    m => { m.candidates[0].artifact.path = '../outside.tgz'; },
    m => { m.candidates[0].commit = 'main'; },
    m => { m.candidates[1].id = m.candidates[0].id; },
    m => { m.candidates[3].artifact.path = 'packages/boardgame.io-0.50.2.tgz'; },
    m => { m.candidates[0].artifact.version = 'latest'; },
    m => { m.candidates[0].license = null; },
    m => { m.candidates[5].artifact = m.candidates[0].artifact; }
  ]) { const m = clone(); modify(m); assert.throws(() => validateManifest(m)); }
});
test('npm artifacts require byte size plus SHA-256 and registry SRI', () => {
  const bytes = Buffer.from('package test data');
  const artifact = { kind: 'npm', sizeBytes: bytes.length, sha256: sha(bytes), integrity: 'sha512-' + createHash('sha512').update(bytes).digest('base64') };
  assert.equal(verifyArtifact({id:'fixture', artifact}, bytes), true);
  assert.throws(() => verifyArtifact({id:'fixture', artifact}, Buffer.from('package test Data')));
  assert.throws(() => verifyArtifact({id:'fixture', artifact:{...artifact,integrity:'wrong'}}, bytes));
});
test('quarantined Atlas archive hashes unpacked tar, not gzip encoding', () => {
  const bytes = Buffer.from('example tar');
  const candidate = {id:'atlas',artifact:{kind:'git-archive',tarSha256:sha(bytes)}};
  assert.equal(verifyArtifact(candidate, gzipSync(bytes)), true);
  assert.throws(() => verifyArtifact(candidate, gzipSync(Buffer.from('modified tar'))));
  const atlas = manifest.candidates.find(c => c.id === 'human-atlas');
  assert.ok(!atlas.artifact.paths.includes('public'));
  assert.ok(atlas.artifact.paths.includes('LICENSE'));
});
