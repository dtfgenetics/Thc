import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LocalPublishingLock, LockAcquisitionError, LockOwnershipLostError } from '../src/local-publishing-lock.mjs';
const exec = promisify(execFile);
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'publishing-lock-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return join(dir,'lock');
}
test('only one simultaneous acquisition succeeds', async t => {
  const path = await fixture(t);
  const locks = [new LocalPublishingLock(path),new LocalPublishingLock(path)];
  const results = await Promise.allSettled(locks.map(l=>l.acquire()));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const winner = results.findIndex(r=>r.status==='fulfilled');
  assert.ok(results[1-winner].reason instanceof LockAcquisitionError);
  await locks[winner].release(results[winner].value);
  const next = await locks[1-winner].acquire();
  await locks[1-winner].release(next);
});
test('forged handle and duplicate release are rejected', async t => {
  const lock = new LocalPublishingLock(await fixture(t));
  const handle = await lock.acquire();
  await assert.rejects(lock.assertOwned({...handle}), LockOwnershipLostError);
  const results = await Promise.allSettled([lock.release(handle),lock.release(handle)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await assert.rejects(lock.release(handle), LockOwnershipLostError);
});
test('corrupted lock blocks ownership and new acquisition', async t => {
  const path = await fixture(t);
  const lock = new LocalPublishingLock(path);
  const handle = await lock.acquire();
  await writeFile(path,'invalid');
  await assert.rejects(lock.assertOwned(handle),LockOwnershipLostError);
  await assert.rejects(new LocalPublishingLock(path).acquire(),LockAcquisitionError);
});
test('separate process cannot acquire held lock; exited owner is not stolen', async t => {
  const path = await fixture(t);
  const moduleUrl = new URL('../src/local-publishing-lock.mjs',import.meta.url).href;
  const child = "import {LocalPublishingLock} from "+JSON.stringify(moduleUrl)+"; await new LocalPublishingLock(process.argv[1]).acquire();";
  const lock = new LocalPublishingLock(path);
  const handle = await lock.acquire();
  await assert.rejects(exec(process.execPath,['--input-type=module','-e',child,path]));
  await lock.release(handle);
  await exec(process.execPath,['--input-type=module','-e',child,path]);
  await assert.rejects(lock.acquire(),LockAcquisitionError);
});
