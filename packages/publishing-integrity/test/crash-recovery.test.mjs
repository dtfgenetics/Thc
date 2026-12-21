import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CrashRecovery,PublishingLock,AtomicManifestStore,JournalStore,PublishingGuard} from '../dist/index.js';
async function fixture(t,{match=true,legacy=false}={}){const dir=await mkdtemp(join(tmpdir(),'recovery-'));t.after(()=>rm(dir,{recursive:true,force:true}));const lock=new PublishingLock(dir),manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal'));const owner=await lock.acquire();const hash=await new PublishingGuard().hash('a');await journals.write({id:'test',entries:[{route:'/a',hash,size:1,state:'pending',...(legacy?{}:{metadataRecorded:true,contentType:'text/plain'})}]},(await journals.load()).revision,owner);await owner.release();let reads=0;const transport={async get(){reads++;return {ok:true,content:new TextEncoder().encode(match?'a':'b'),metadata:{contentType:'text/plain'}}},async put(){assert.fail('recovery must not write remotely')},async list(){return []}};return {recovery:new CrashRecovery(lock,manifests,journals,transport),manifests,journals,reads:()=>reads};}
const yes=async()=>true;
test('recovery verifies and commits pending write without remote mutation',async t=>{const f=await fixture(t);assert.deepEqual(await f.recovery.recover({assertQuiescent:yes}),{recovered:1,blocked:false});assert.equal((await f.manifests.load()).manifest.entries['/a'].contentType,'text/plain');assert.equal((await f.journals.load()).journal.entries.length,0);assert.equal((await f.recovery.recover({assertQuiescent:yes})).recovered,0)});
test('mismatch remains blocked',async t=>{const f=await fixture(t,{match:false});assert.deepEqual(await f.recovery.recover({assertQuiescent:yes}),{recovered:0,blocked:true});assert.equal((await f.manifests.load()).manifest,null);assert.equal((await f.journals.load()).journal.entries.length,1)});
test('no quiescence means no read or commit',async t=>{const f=await fixture(t);assert.equal((await f.recovery.recover({assertQuiescent:async()=>false})).blocked,true);assert.equal(f.reads(),0)});
test('legacy metadata remains unresolved',async t=>{const f=await fixture(t,{legacy:true});assert.equal((await f.recovery.recover({assertQuiescent:yes})).blocked,true)});
test('quiescence lost before commit blocks recovery',async t=>{const f=await fixture(t);let calls=0;assert.equal((await f.recovery.recover({assertQuiescent:async()=>++calls===1})).blocked,true);assert.equal((await f.manifests.load()).manifest,null)});


test('recovery leaves settled-only journal unchanged',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'settled-recovery-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const lock=new PublishingLock(dir),manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal'));
 const owner=await lock.acquire();const journal={id:'failed-tx',entries:[{route:'/a',hash:'a'.repeat(64),size:1,state:'failed'}]};
 await journals.write(journal,(await journals.load()).revision,owner);await owner.release();
 const before=await journals.load();const recovery=new CrashRecovery(lock,manifests,journals,{get:()=>assert.fail('no reads'),put:()=>assert.fail('no writes')});
 assert.deepEqual(await recovery.recover({assertQuiescent:()=>assert.fail('no quiescence needed')}),{recovered:0,blocked:false});
 assert.deepEqual(await journals.load(),before);
});
