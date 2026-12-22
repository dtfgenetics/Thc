import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TransactionalCoordinator,PublishingLock,AtomicManifestStore,JournalStore,ArtifactStore,SnapshotCatalog,PublishingGuard,RollbackSnapshots,CrashRecovery} from '../dist/index.js';

const bytes=s=>new TextEncoder().encode(s);
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'mandatory-backup-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const lock=new PublishingLock(dir),manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal'));
 const artifacts=new ArtifactStore(join(dir,'artifacts')),catalog=new SnapshotCatalog(join(dir,'catalog'));
 const remote=new Map();let writes=0,quiet=true,afterWrite,readOverride,beforeWrite;
 const transport={async put(route,content,meta){writes++;await beforeWrite?.(route,content,meta);remote.set(route,{content:new Uint8Array(content),metadata:meta.contentType===undefined?{}:{contentType:meta.contentType}});await afterWrite?.(route);return {ok:true};},async get(route){const override=readOverride?.(route);if(override!==undefined)return override;return remote.has(route)?{ok:true,...remote.get(route)}:{ok:false,notFound:true,error:Error('absent')};},async list(){return []}};
 const safety={artifacts,catalog,assertQuiescent:async()=>quiet};
 const c=new TransactionalCoordinator(lock,manifests,journals,transport,safety,100);
 return {dir,lock,manifests,journals,artifacts,catalog,remote,transport,safety,c,writes:()=>writes,setQuiet:v=>quiet=v,after:f=>afterWrite=f,before:f=>beforeWrite=f,override:f=>readOverride=f};
}
const candidate=(content,contentType='text/plain')=>[{route:'/a',content,contentType}];
const fingerprint=async f=>new PublishingGuard().computeManifestFingerprint((await f.manifests.load()).manifest);
test('constructor refuses missing safety configuration',async t=>{
 const f=await fixture(t);assert.throws(()=>new TransactionalCoordinator(f.lock,f.manifests,f.journals,f.transport),/mandatory/);
});
test('archives verified baseline and stores catalog before overwriting route',async t=>{
 const f=await fixture(t);const first=await f.c.publish(candidate('old'));assert.equal(first.backupSnapshot,null);
 f.before(async()=>{const j=(await f.journals.load()).journal;const entry=await f.catalog.load(j.id);assert.ok(entry.snapshot);const old=await new RollbackSnapshots(f.artifacts).load(entry.snapshot);assert.deepEqual(await f.artifacts.get(old.entries['/a']),bytes('old'));});
 const second=await f.c.publish(candidate('new'));assert.equal(second.complete,true);assert.ok(second.backupSnapshot);
 assert.deepEqual(await f.artifacts.get({hash:await new PublishingGuard().hash('new'),size:3}),bytes('new'));
 assert.equal((await readdir(join(f.dir,'catalog'))).length,2);
});
test('verified rollback restores historical bytes and metadata through normal transaction',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old','text/html'));const next=await f.c.publish(candidate('new'));
 const result=await f.c.rollback(next.transactionId,await fingerprint(f));assert.equal(result.complete,true);
 assert.deepEqual(f.remote.get('/a').content,bytes('old'));assert.equal(f.remote.get('/a').metadata.contentType,'text/html');
 const live=(await f.manifests.load()).manifest;assert.equal(live.entries['/a'].hash,await new PublishingGuard().hash('old'));assert.equal(live.entries['/a'].contentType,'text/html');
 assert.ok(result.backupSnapshot); // rollback is itself backed up
});
test('stale rollback request sends no writes',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));const next=await f.c.publish(candidate('new'));const oldFp=await fingerprint(f);await f.c.publish(candidate('later'));
 await assert.rejects(f.c.rollback(next.transactionId,oldFp),/stale rollback/);assert.equal(f.writes(),3);
});
test('untracked remote route cannot be overwritten',async t=>{
 const f=await fixture(t);f.remote.set('/a',{content:bytes('owned elsewhere'),metadata:{}});await assert.rejects(f.c.publish(candidate('new')),/remote drift/);assert.equal(f.writes(),0);
});
test('existing remote content drift blocks all writes',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));f.remote.get('/a').content=bytes('drift');
 await assert.rejects(f.c.publish(candidate('new')),/remote drift/);assert.equal(f.writes(),1);
});
test('metadata drift independently blocks backup',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));f.remote.get('/a').metadata={contentType:'text/html'};
 await assert.rejects(f.c.publish(candidate('new')),/remote drift/);assert.equal(f.writes(),1);
});
test('metadata missing in authoritative read blocks overwrite',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));f.override(()=>({ok:true,content:bytes('old')}));
 await assert.rejects(f.c.publish(candidate('new')),/not verified/);assert.equal(f.writes(),1);
});
test('backup archive failure prevents remote writes',async t=>{
 const f=await fixture(t);const fail={...f.safety,artifacts:new ArtifactStore(join(f.dir,'limited'),1)};
 const c=new TransactionalCoordinator(f.lock,f.manifests,f.journals,f.transport,fail,100);
 await assert.rejects(c.publish(candidate('large')),/oversized/);assert.equal(f.writes(),0);
});
test('catalog failure prevents remote writes',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'broken'),'not directory');
 const c=new TransactionalCoordinator(f.lock,f.manifests,f.journals,f.transport,{...f.safety,catalog:new SnapshotCatalog(join(f.dir,'broken'))},100);
 await assert.rejects(c.publish(candidate('new')));assert.equal(f.writes(),0);
});
test('missing historical artifact prohibits rollback',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));const next=await f.c.publish(candidate('new'));
 const old=await new RollbackSnapshots(f.artifacts).load(next.backupSnapshot);await rm(join(f.dir,'artifacts',old.entries['/a'].hash));
 await assert.rejects(f.c.rollback(next.transactionId,await fingerprint(f)),{code:'ENOENT'});assert.equal(f.writes(),2);
});
test('rollback requiring deletion is blocked',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));const next=await f.c.publish([...candidate('new'),{route:'/b',content:'new'}]);
 await assert.rejects(f.c.rollback(next.transactionId,await fingerprint(f)),/unsupported deletion/);assert.equal(f.writes(),3);
});
test('post-write metadata mismatch is uncertain; recovery does not bless it',async t=>{
 const f=await fixture(t);f.after(()=>{f.remote.get('/a').metadata={contentType:'wrong'};});
 const r=await f.c.publish(candidate('new'));assert.equal(r.blocked,true);assert.equal(r.published,0);assert.equal((await f.manifests.load()).manifest,null);
 const recovery=new CrashRecovery(f.lock,f.manifests,f.journals,f.transport,100);
 assert.deepEqual(await recovery.recover({assertQuiescent:async()=>true}),{recovered:0,blocked:true});
 assert.equal((await f.catalog.load(r.transactionId)).snapshot,null);
});
test('missing quiescence blocks publishing',async t=>{
 const f=await fixture(t);f.setQuiet(false);await assert.rejects(f.c.publish(candidate('new')),/quiescence/);assert.equal(f.writes(),0);
});
test('rollback to first-publish null baseline blocked',async t=>{
 const f=await fixture(t);const first=await f.c.publish(candidate('new'));await assert.rejects(f.c.rollback(first.transactionId,await fingerprint(f)),/unsupported deletion/);assert.equal(f.writes(),1);
});
test('unchanged route with remote drift cannot report successful skip',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));f.remote.delete('/a');await assert.rejects(f.c.publish(candidate('old')),/remote drift/);assert.equal(f.writes(),1);
});
test('catalog discovers durable snapshots after coordinator restart',async t=>{
 const f=await fixture(t);assert.deepEqual(await f.catalog.list(),[]);
 const first=await f.c.publish(candidate('old')),second=await f.c.publish(candidate('new'));
 const reopened=new SnapshotCatalog(join(f.dir,'catalog'));const entries=await reopened.list();
 assert.deepEqual(new Set(entries.map(e=>e.transactionId)),new Set([first.transactionId,second.transactionId]));
 assert.ok((await reopened.load(second.transactionId)).snapshot);
});
test('catalog refuses malformed transaction ids',async t=>{
 const f=await fixture(t);await assert.rejects(f.catalog.load('../manifest'),/invalid transaction id/);
});
test('hung quiescence check fails closed without sending writes',async t=>{
 const f=await fixture(t);const c=new TransactionalCoordinator(f.lock,f.manifests,f.journals,f.transport,{...f.safety,assertQuiescent:()=>new Promise(()=>{})},20);
 await assert.rejects(c.publish(candidate('new')),/quiescence/);assert.equal(f.writes(),0);
});
test('lost response after actual write preserves catalog and can be recovered by verified readback',async t=>{
 const f=await fixture(t);await f.c.publish(candidate('old'));f.after(()=>{throw Error('lost write response')});
 const result=await f.c.publish(candidate('new'));assert.equal(result.blocked,true);assert.equal(result.published,0);
 assert.ok((await f.catalog.load(result.transactionId)).snapshot);
 await assert.rejects(f.c.publish(candidate('other')),/reconciliation/);assert.equal(f.writes(),2);
 const recovery=new CrashRecovery(f.lock,f.manifests,f.journals,f.transport,100);
 assert.deepEqual(await recovery.recover({assertQuiescent:async()=>true}),{recovered:1,blocked:false});
 assert.equal((await f.manifests.load()).manifest.entries['/a'].hash,await new PublishingGuard().hash('new'));
 assert.ok((await f.catalog.load(result.transactionId)).snapshot);
});
