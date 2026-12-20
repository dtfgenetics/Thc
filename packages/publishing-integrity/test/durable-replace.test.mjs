import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { durableReplace } from '../src/durable-replace.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'publishing-integrity-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
test('creates and replaces complete bytes, including empty content', async t => {
  const dir = await fixture(t);
  const target = join(dir, 'manifest.json');
  for (const bytes of [Buffer.from('first'), Buffer.from('second'), Buffer.alloc(0)]) {
    await durableReplace(target, bytes);
    assert.deepEqual(await readFile(target), bytes);
    assert.deepEqual(await readdir(dir), ['manifest.json']);
  }
});
test('snapshots mutable input before first await', async t => {
  const dir = await fixture(t);
  const target = join(dir, 'manifest.json');
  const bytes = Buffer.from('original');
  const pending = durableReplace(target, bytes);
  bytes.fill(0);
  await pending;
  assert.equal(await readFile(target, 'utf8'), 'original');
});
test('failed replacement cleans up temporary file', async t => {
  const dir = await fixture(t);
  const target = join(dir, 'occupied');
  await mkdir(target);
  await assert.rejects(durableReplace(target, Buffer.from('new')));
  assert.deepEqual(await readdir(dir), ['occupied']);
});
test('missing parent fails rather than claiming persistence', async t => {
  const dir = await fixture(t);
  await assert.rejects(durableReplace(join(dir, 'missing', 'manifest'), Buffer.from('new')), {code:'ENOENT'});
});
