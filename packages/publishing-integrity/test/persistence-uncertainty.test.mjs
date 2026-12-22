import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {atomicReplace,revision,PersistenceUncertainError,PublishingLock} from '../dist/index.js';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'persist-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
const owner={verify:async()=>true};
test('post-rename sync fault is typed uncertainty and leaves visible new bytes',async t=>{
 const dir=await fixture(t),path=join(dir,'state');await writeFile(path,'old');
 const failure=new Error('simulated parent fsync failure');let cleanups=0;
 await assert.rejects(atomicReplace(path,'new',owner,revision('old'),{syncParent:async()=>{throw failure},removeTemp:async()=>{cleanups++}}),e=>e instanceof PersistenceUncertainError&&e.cause===failure);
 assert.equal(await readFile(path,'utf8'),'new');assert.equal(cleanups,0);
 assert.deepEqual(await readdir(dir),['state']);
 await assert.rejects(atomicReplace(path,'replay',owner,revision('old')),/stale revision/);
 assert.equal(await readFile(path,'utf8'),'new');
});
test('pre-rename ownership failure leaves original bytes and removes temp',async t=>{
 const dir=await fixture(t),path=join(dir,'state');await writeFile(path,'old');
 await assert.rejects(atomicReplace(path,'new',{verify:async()=>false},revision('old')),e=>!(e instanceof PersistenceUncertainError)&&/ownership/.test(e.message));
 assert.equal(await readFile(path,'utf8'),'old');assert.deepEqual(await readdir(dir),['state']);
});
test('temp cleanup failure does not mask original pre-rename failure',async t=>{
 const dir=await fixture(t),path=join(dir,'state');await writeFile(path,'old');
 const cleanup=new Error('cleanup failed');
 await assert.rejects(atomicReplace(path,'new',{verify:async()=>false},revision('old'),{syncParent:async()=>assert.fail('must not sync'),removeTemp:async()=>{throw cleanup}}),e=>e instanceof AggregateError&&/ownership/.test(e.errors[0].message)&&e.errors[1]===cleanup);
 assert.equal(await readFile(path,'utf8'),'old');
});
test('exclusive provider failure after rename is uncertain even after sync',async t=>{
 const dir=await fixture(t),path=join(dir,'state'),cause=new Error('exclusive provider failed');
 await assert.rejects(atomicReplace(path,'new',{...owner,runExclusive:async work=>{await work();throw cause}},revision(null)),e=>e instanceof PersistenceUncertainError&&e.cause===cause);
 assert.equal(await readFile(path,'utf8'),'new');
});
test('an exclusive provider that skips the operation cannot report success',async t=>{
 const dir=await fixture(t),path=join(dir,'state');
 await assert.rejects(atomicReplace(path,'new',{...owner,runExclusive:async()=>{}},revision(null)),/did not execute/);
 assert.deepEqual(await readdir(dir),[]);
});
test('abandoned recovery gate prevents a new publisher and fence allocation',async t=>{
 const dir=await fixture(t),gate=join(dir,'publisher.recovery'),lock=new PublishingLock(dir);
 await writeFile(gate,'');assert.equal((await lock.inspect()).state,'recovery-active');
 await assert.rejects(lock.acquire(),/recovery gate active/);assert.deepEqual(await readdir(dir),['publisher.recovery']);
 await unlink(gate);const lease=await lock.acquire();assert.equal(lease.fence,1);await lease.release();
});
test('no-lock recovery removes gate and permits future acquisition',async t=>{
 const dir=await fixture(t),lock=new PublishingLock(dir);
 assert.equal(await lock.recoverDeadOwner(async()=>assert.fail('no lock to recover')),false);
 assert.deepEqual(await readdir(dir),[]);const lease=await lock.acquire();await lease.release();
});
