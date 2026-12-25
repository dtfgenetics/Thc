import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ProductionHealth,PublishingLock,AtomicManifestStore,JournalStore,ArtifactStore,SnapshotCatalog,RemoteStateReconciler,TransactionalCoordinator,PublishingGuard} from '../dist/index.js';
const head='a'.repeat(40),secret='sensitive-route-example-839';
const route='/private/'+secret;
const evidence=()=>({head,verifiedAt:new Date().toISOString(),requiredChecksPassed:true,stagingVerified:true,transportVerified:true,writerIsolationVerified:true,backupDurabilityVerified:true});
const release=(overrides={})=>({expectedHead:head,loadEvidence:async()=>({...evidence(),...overrides})});
const check=(r,id)=>r.checks.find(x=>x.id===id);
async function fixture(t,{publishes=2}={}){
 const dir=await mkdtemp(join(tmpdir(),'health-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const lock=new PublishingLock(dir),manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal')),artifacts=new ArtifactStore(join(dir,'artifacts')),catalog=new SnapshotCatalog(join(dir,'catalog'));
 const remote=new Map();let writes=0;
 const transport={async put(route,content,meta){writes++;remote.set(route,{ok:true,content:new Uint8Array(content),metadata:meta.contentType===undefined?{}:{contentType:meta.contentType}});return {ok:true};},async get(r){return remote.get(r)??{ok:false,notFound:true,error:Error(secret)};},async list(){return [...remote.keys()].map(route=>({route,hash:'untrusted',size:0}));}};
 const c=new TransactionalCoordinator(lock,manifests,journals,transport,{artifacts,catalog,assertQuiescent:async()=>true},200);
 for(let i=0;i<publishes;i++)await c.publish([{route,content:'content-'+i,contentType:'text/plain'}]);
 const reconciler=new RemoteStateReconciler(manifests,journals,transport,{inventory:async()=>({routes:[...remote.keys()],complete:true}),assertQuiescent:async()=>true});
 const deps={lock,manifests,journals,artifacts,catalog,reconciler};
 const inspect=(options={},override={},signal)=>new ProductionHealth({...deps,...override},options).inspect(signal);
 return {dir,lock,manifests,journals,artifacts,catalog,remote,transport,c,deps,inspect,writes:()=>writes};
}
test('healthy observation, exact-head evidence yields review eligibility, not deployment',async t=>{
 const f=await fixture(t);const r=await f.inspect({release:release()});
 assert.equal(r.status,'healthy');assert.equal(r.releaseReadiness,'eligible-for-review');assert.equal(r.counts.compatibleSnapshots,1);assert.ok(r.checks.every(c=>c.state==='pass'));assert.equal(f.writes(),2);
 assert.ok(!JSON.stringify(r).includes(secret));assert.ok(!JSON.stringify(r).includes(f.dir));
});
test('health without release request does not advertise eligibility',async t=>{
 const f=await fixture(t);const r=await f.inspect();assert.equal(r.status,'healthy');assert.equal(r.releaseReadiness,'not-requested');
});
test('health probe does not mutate lock, epoch, journal, manifest or catalog',async t=>{
 const f=await fixture(t);const names=['manifest','journal','publisher.epoch'];const before=await Promise.all(names.map(n=>readFile(join(f.dir,n),'utf8')));
 const catalogBefore=await readdir(join(f.dir,'catalog'));await f.inspect();
 assert.deepEqual(await Promise.all(names.map(n=>readFile(join(f.dir,n),'utf8'))),before);assert.deepEqual(await readdir(join(f.dir,'catalog')),catalogBefore);await assert.rejects(readFile(join(f.dir,'publisher.lock')),{code:'ENOENT'});
});
test('active lock blocks review even with clean remote',async t=>{
 const f=await fixture(t);const owner=await f.lock.acquire();try{const r=await f.inspect({release:release()});assert.equal(check(r,'ownership').code,'LOCK_ACTIVE');assert.equal(r.releaseReadiness,'blocked');}finally{await owner.release();}
});
test('malformed lock and corrupt epoch fail health',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'publisher.lock'),'broken');let r=await f.inspect();assert.equal(check(r,'ownership').code,'LOCK_INVALID');assert.equal(r.status,'unhealthy');
 await rm(join(f.dir,'publisher.lock'));await writeFile(join(f.dir,'publisher.epoch'),'broken');r=await f.inspect();assert.equal(check(r,'ownership').code,'LOCK_INVALID');
});
test('recoverer gate is not removed or treated as idle',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'publisher.recovery'),'');const r=await f.inspect();assert.equal(check(r,'ownership').code,'LOCK_RECOVERY_ACTIVE');assert.equal(await readFile(join(f.dir,'publisher.recovery'),'utf8'),'');
});
test('uninitialized manifest cannot be healthy',async t=>{
 const f=await fixture(t,{publishes:0});const r=await f.inspect({release:release()});
 assert.equal(check(r,'manifest').code,'MANIFEST_MISSING');assert.equal(check(r,'ownership').code,'LOCK_UNINITIALIZED');assert.equal(r.releaseReadiness,'blocked');
});
test('first publication has no compatible rollback snapshot',async t=>{
 const f=await fixture(t,{publishes:1});const r=await f.inspect({release:release()});
 assert.equal(r.status,'degraded');assert.equal(check(r,'rollback-readiness').code,'ROLLBACK_UNAVAILABLE');assert.equal(r.releaseReadiness,'blocked');
});
test('missing current bytes block readiness',async t=>{
 const f=await fixture(t);const m=(await f.manifests.load()).manifest;await rm(join(f.dir,'artifacts',m.entries[route].hash));
 const r=await f.inspect({release:release()});assert.equal(check(r,'current-backups').code,'BACKUP_INVALID');assert.equal(r.status,'unhealthy');
});
test('corrupt historical bytes fail catalog integrity even when current backup valid',async t=>{
 const f=await fixture(t);const old=await new PublishingGuard().hash('content-0');await writeFile(join(f.dir,'artifacts',old),'different');
 const r=await f.inspect({release:release()});assert.equal(check(r,'current-backups').state,'pass');assert.equal(check(r,'snapshot-catalog').code,'CATALOG_INVALID');assert.equal(r.releaseReadiness,'blocked');
});
test('artifact budget prevents optimistic readiness',async t=>{
 const f=await fixture(t);const r=await f.inspect({release:release(),maxArtifacts:1});assert.equal(check(r,'snapshot-catalog').code,'CATALOG_LIMIT');assert.equal(r.releaseReadiness,'blocked');
});
test('snapshot budget prevents optimistic readiness',async t=>{
 const f=await fixture(t);const r=await f.inspect({release:release(),maxSnapshots:1});assert.equal(check(r,'snapshot-catalog').code,'CATALOG_LIMIT');assert.equal(r.releaseReadiness,'blocked');
});
test('health snapshot budget limits actual catalog reads, not merely verification',async t=>{
 const f=await fixture(t,{publishes:8});const original=f.catalog.load.bind(f.catalog);let reads=0;
 f.catalog.load=async id=>{reads++;return original(id);};
 const r=await f.inspect({release:release(),maxSnapshots:2});
 assert.equal(reads,2);assert.equal(check(r,'snapshot-catalog').code,'CATALOG_LIMIT');assert.equal(r.releaseReadiness,'blocked');
});
test('remote drift fails health and embeds only sanitized incidents',async t=>{
 const f=await fixture(t);f.remote.delete(route);const r=await f.inspect({release:release()});
 assert.equal(check(r,'remote-reconciliation').code,'REMOTE_DRIFT');assert.equal(r.status,'unhealthy');assert.ok(!JSON.stringify(r).includes(secret));
});
test('incomplete reconciliation blocks health without declaring drift',async t=>{
 const f=await fixture(t);const reconciler=new RemoteStateReconciler(f.manifests,f.journals,f.transport,{assertQuiescent:async()=>true});
 const r=await f.inspect({release:release()},{reconciler});assert.equal(check(r,'remote-reconciliation').code,'REMOTE_INCONCLUSIVE');assert.equal(r.releaseReadiness,'blocked');
});
test('pending journal blocks even after confirmed remote read',async t=>{
 const f=await fixture(t);const o=await f.lock.acquire();const m=(await f.manifests.load()).manifest;await f.journals.write({id:'legacy',entries:[{...m.entries[route],state:'pending',metadataRecorded:true}]},(await f.journals.load()).revision,o);await o.release();
 const r=await f.inspect({release:release()});assert.equal(check(r,'journal').code,'JOURNAL_UNRESOLVED');assert.equal(r.counts.unresolvedEntries,1);assert.equal(r.releaseReadiness,'blocked');
});
test('exact-head mismatch blocks release without redefining operational health',async t=>{
 const f=await fixture(t);const r=await f.inspect({release:release({head:'b'.repeat(40)})});
 assert.equal(r.status,'healthy');assert.equal(check(r,'release-evidence').code,'EVIDENCE_HEAD_MISMATCH');assert.equal(r.releaseReadiness,'blocked');
});
test('stale or future evidence blocks review',async t=>{
 const f=await fixture(t);for(const verifiedAt of ['2000-01-01T00:00:00.000Z','2999-01-01T00:00:00.000Z']){const r=await f.inspect({release:release({verifiedAt})});assert.equal(check(r,'release-evidence').code,'EVIDENCE_STALE');assert.equal(r.releaseReadiness,'blocked');}
});
test('every release evidence assertion must be explicitly true',async t=>{
 const f=await fixture(t);for(const field of ['requiredChecksPassed','stagingVerified','transportVerified','writerIsolationVerified','backupDurabilityVerified']){const r=await f.inspect({release:release({[field]:false})});assert.equal(check(r,'release-evidence').code,'EVIDENCE_CHECK_FAILED');assert.equal(r.releaseReadiness,'blocked');}
});
test('missing or hung evidence is not success',async t=>{
 const f=await fixture(t);const r=await f.inspect({timeoutMs:30,release:{expectedHead:head,loadEvidence:()=>new Promise(()=>{})}});assert.equal(check(r,'release-evidence').code,'EVIDENCE_MISSING');assert.equal(r.releaseReadiness,'blocked');
});
test('read timeout is unknown rather than verified corrupt manifest',async t=>{
 const f=await fixture(t);const r=await f.inspect({timeoutMs:20},{manifests:{load:()=>new Promise(()=>{})}});assert.equal(check(r,'manifest').state,'unknown');assert.equal(check(r,'manifest').code,'BUDGET_OR_CANCELLED');assert.notEqual(r.status,'healthy');
});
test('lock epoch change during health audit blocks observation stability',async t=>{
 const f=await fixture(t);const r=await f.inspect({release:{expectedHead:head,loadEvidence:async()=>{const owner=await f.lock.acquire();await owner.release();return evidence();}}});
 assert.equal(check(r,'observation-stability').code,'STATE_CHANGED');assert.equal(r.releaseReadiness,'blocked');
});
test('pre-aborted audit never starts remote reads or release evidence callback',async t=>{
 const f=await fixture(t);let calls=0;const ctrl=new AbortController();ctrl.abort(secret);
 const r=await f.inspect({release:{expectedHead:head,loadEvidence:async()=>{calls++;return evidence();}}},{reconciler:{audit(){calls++;throw Error('never');}}},ctrl.signal);assert.equal(calls,0);assert.equal(r.releaseReadiness,'blocked');assert.ok(!JSON.stringify(r).includes(secret));
});
test('invalid evidence format is not accepted as canonical timestamp',async t=>{
 const f=await fixture(t);const r=await f.inspect({release:release({verifiedAt:new Date().toISOString().slice(0,-1)})});
 assert.equal(check(r,'release-evidence').code,'EVIDENCE_INVALID');assert.equal(r.releaseReadiness,'blocked');assert.equal(r.releaseHead,head);
});
test('rollback requiring deletion is not compatible with existing put-only transport',async t=>{
 const f=await fixture(t,{publishes:1});await f.c.publish([{route,content:'content-1'},{route:'/new',content:'new'}]);
 const r=await f.inspect({release:release()});assert.equal(r.counts.compatibleSnapshots,0);assert.equal(check(r,'rollback-readiness').code,'ROLLBACK_UNAVAILABLE');assert.equal(r.releaseReadiness,'blocked');
});
test('health configuration rejects malformed head and invalid limits',async t=>{
 const f=await fixture(t);assert.throws(()=>new ProductionHealth(f.deps,{release:{expectedHead:'not-a-sha',loadEvidence:async()=>evidence()}}));assert.throws(()=>new ProductionHealth(f.deps,{maxSnapshots:0}));
});
