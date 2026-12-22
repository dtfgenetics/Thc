import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FailureReporter,TransactionalCoordinator,CrashRecovery,RemoteStateReconciler,PublishingLock,AtomicManifestStore,JournalStore,ArtifactStore,SnapshotCatalog,PublishingGuard} from '../dist/index.js';

const secret='secret-credential-EXAMPLE-12345';
const route='/private/'+secret;
const key=new Uint8Array(32).fill(7);
const reporter=()=>new FailureReporter({correlationKey:key});
const bytes=s=>new TextEncoder().encode(s);
async function fixture(t,mode='ok'){
 const dir=await mkdtemp(join(tmpdir(),'report-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const lock=new PublishingLock(dir),manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal'));
 const map=new Map();let writes=0;let currentMode=mode;
 const transport={async put(r,b,m){writes++;if(currentMode==='refused')return {ok:false,uncertain:false,error:Error(secret)};if(currentMode==='uncertain')throw Error(secret);map.set(r,{ok:true,content:currentMode==='mismatch'?bytes('different'):b,metadata:m.contentType===undefined?{}:{contentType:m.contentType}});return {ok:true};},async get(r){return map.get(r)??{ok:false,notFound:true,error:Error(secret)};},async list(){return [...map.keys()].map(route=>({route,hash:'x',size:0}));}};
 const safety={artifacts:new ArtifactStore(join(dir,'artifacts')),catalog:new SnapshotCatalog(join(dir,'catalog')),assertQuiescent:async()=>true};
 const c=new TransactionalCoordinator(lock,manifests,journals,transport,safety,100);
 return {dir,lock,manifests,journals,map,transport,safety,c,writes:()=>writes,mode:m=>currentMode=m};
}
const input=[{route,content:secret,contentType:'text/plain'}];
const assertPrivate=r=>{const json=JSON.stringify(r);assert.ok(!json.includes(secret));assert.ok(!json.includes(route));assert.ok(!json.includes('stack'));assert.ok(!json.includes('cause'));};
test('successful publishing report is safe and no extra writes',async t=>{
 const f=await fixture(t);const r=await reporter().publish(f.c,input);
 assert.equal(r.status,'success');assert.equal(r.totalIncidents,0);assert.equal(r.counts.published,1);assert.equal(f.writes(),1);assertPrivate(r);
});
test('definite refusal does not become uncertain or expose server response',async t=>{
 const f=await fixture(t,'refused');const r=await reporter().publish(f.c,input);
 assert.equal(r.status,'failed');assert.equal(r.incidents[0].code,'REMOTE_WRITE_REFUSED');assert.equal(r.incidents[0].remoteMutationPossible,false);assert.equal(f.writes(),1);assertPrivate(r);
});
test('uncertain write blocks and calls for reconciliation, no retry',async t=>{
 const f=await fixture(t,'uncertain');const rep=reporter();const r=await rep.publish(f.c,input);
 assert.equal(r.status,'blocked');assert.equal(r.severity,'critical');assert.equal(r.incidents[0].code,'REMOTE_WRITE_UNCERTAIN');assert.equal(r.incidents[0].action,'reconcile-before-write');assert.equal(f.writes(),1);assertPrivate(r);
 const next=await rep.publish(f.c,input);assert.equal(next.incidents[0].code,'JOURNAL_UNRESOLVED');assert.equal(next.incidents[0].transactionRef,r.incidents[0].transactionRef);assert.equal(f.writes(),1);
});
test('mismatched readback identifies verification failure',async t=>{
 const f=await fixture(t,'mismatch');const r=await reporter().publish(f.c,input);
 assert.equal(r.incidents[0].code,'REMOTE_VERIFICATION_FAILED');assert.equal(r.status,'blocked');assertPrivate(r);
});
test('backup failure tagged before any remote writes',async t=>{
 const f=await fixture(t);const c=new TransactionalCoordinator(f.lock,f.manifests,f.journals,f.transport,{...f.safety,artifacts:new ArtifactStore(join(f.dir,'tiny'),1)},100);
 const r=await reporter().publish(c,input);assert.equal(r.incidents[0].code,'BACKUP_FAILURE');assert.equal(r.status,'failed');assert.equal(f.writes(),0);assertPrivate(r);
});
test('lock contention has stable code without raw lock path',async t=>{
 const f=await fixture(t);const owner=await f.lock.acquire();try{const r=await reporter().publish(f.c,input);assert.equal(r.incidents[0].code,'LOCK_UNAVAILABLE');assert.equal(f.writes(),0);assert.ok(!JSON.stringify(r).includes(f.dir));}finally{await owner.release();}
});
test('failed quiescence is identified before dispatch',async t=>{
 const f=await fixture(t);const c=new TransactionalCoordinator(f.lock,f.manifests,f.journals,f.transport,{...f.safety,assertQuiescent:async()=>false},100);
 const r=await reporter().publish(c,input);assert.equal(r.incidents[0].code,'QUIESCENCE_UNVERIFIED');assert.equal(f.writes(),0);
});
test('drift identified by typed provenance, not message matching',async t=>{
 const f=await fixture(t);await f.c.publish(input);f.map.delete(route);const r=await reporter().publish(f.c,input);
 assert.equal(r.incidents[0].code,'REMOTE_DRIFT');assert.equal(r.status,'failed');assert.equal(f.writes(),1);assertPrivate(r);
});
test('stale rollback classified without exposing supplied ID',async t=>{
 const f=await fixture(t);await f.c.publish(input);const r=await reporter().rollback(f.c,secret,'bad');
 assert.equal(r.incidents[0].code,'STALE_PLAN');assertPrivate(r);
});
test('pre-aborted publication has explicit cancellation',async t=>{
 const f=await fixture(t);const c=new AbortController();c.abort(secret);const r=await reporter().publish(f.c,input,c.signal);
 assert.equal(r.incidents[0].code,'CANCELLED');assert.equal(f.writes(),0);assertPrivate(r);
});
test('unknown exceptions are conservative and arbitrary thrown objects never serialized',()=>{
 const rep=reporter();const raw={message:secret,name:'REMOTE_DRIFT',stack:secret,cause:{token:secret},toJSON(){throw Error('must not serialize');}};
 const r=rep.fromError(raw,'publish');assert.equal(r.incidents[0].code,'UNEXPECTED_FAILURE');assert.equal(r.status,'blocked');assertPrivate(r);
});
test('message spoofing cannot trigger trusted failure classification',()=>{
 const r=reporter().fromError(Error('remote drift: '+secret),'publish');assert.equal(r.incidents[0].code,'UNEXPECTED_FAILURE');assertPrivate(r);
});
test('retry failure diagnostics never include raw error or success payload',()=>{
 const rep=reporter();
 const read=rep.fromRetry({ok:false,error:Error(secret),attempts:1,reason:'timeout'},'read-only');assert.equal(read.incidents[0].code,'READ_TIMEOUT');assertPrivate(read);
 const write=rep.fromRetry({ok:false,error:secret,attempts:1,reason:'non-retriable-error'},'remote-write');assert.equal(write.incidents[0].code,'REMOTE_WRITE_UNCERTAIN');assert.equal(write.status,'blocked');assertPrivate(write);
 assertPrivate(rep.fromRetry({ok:true,value:secret,attempts:1},'read-only'));
});
test('recovery blocked report does not advertise retry',async t=>{
 const f=await fixture(t,'uncertain');await f.c.publish(input);
 const r=await reporter().recover(new CrashRecovery(f.lock,f.manifests,f.journals,f.transport,100),{assertQuiescent:async()=>true});
 assert.equal(r.status,'blocked');assert.equal(r.incidents[0].code,'RECOVERY_BLOCKED');assertPrivate(r);
});
test('reconciliation reports route pseudonyms consistently across instances with same key',async t=>{
 const f=await fixture(t);await f.c.publish(input);f.map.set(route,{ok:true,content:bytes('other'),metadata:{contentType:secret}});
 const audit=await new RemoteStateReconciler(f.manifests,f.journals,f.transport,{inventory:async()=>({routes:[route],complete:true}),assertQuiescent:async()=>true}).audit();
 const a=reporter().fromReconciliation(audit),b=reporter().fromReconciliation(audit);
 assert.equal(a.status,'blocked');assert.equal(a.incidents[0].routeRef,b.incidents[0].routeRef);assert.match(a.incidents[0].routeRef,/^[a-f0-9]{64}$/);assertPrivate(a);
 const different=new FailureReporter({correlationKey:new Uint8Array(32).fill(9)}).fromReconciliation(audit);assert.notEqual(a.incidents[0].routeRef,different.incidents[0].routeRef);
});
test('redaction also omits arbitrary audit metadata, transaction ids, hashes and counts',()=>{
 const audit={status:'drift',complete:true,manifestFingerprint:secret,counts:{matchedRoutes:1,[secret]:99},findings:[{code:'unresolved-publication',route,transactionId:secret,expected:{hash:secret,contentType:secret}}]};
 const r=reporter().fromReconciliation(audit);assertPrivate(r);assert.match(r.incidents[0].transactionRef,/^[a-f0-9]{64}$/);assert.equal(r.severity,'critical');
});
test('incident cap preserves severity of omitted critical findings',()=>{
 const audit={status:'inconclusive',counts:{},findings:[{code:'duplicate-content',routes:[route]},{code:'unresolved-publication',route}]};
 const r=new FailureReporter({maxIncidents:1}).fromReconciliation(audit);
 assert.equal(r.incidents.length,1);assert.equal(r.omittedIncidents,1);assert.equal(r.totalIncidents,2);assert.equal(r.severity,'critical');assert.equal(r.requiresHumanReview,true);assertPrivate(r);
});
test('unrecognized audit code is never emitted as raw text',()=>{
 const r=reporter().fromReconciliation({status:'clean',complete:true,manifestFingerprint:'x',counts:{},findings:[{code:secret}]});assert.equal(r.status,'inconclusive');assert.equal(r.incidents[0].code,'UNKNOWN_AUDIT_FINDING');assertPrivate(r);
});
test('reporter rejects weak key and invalid limits; snapshots mutable key',()=>{
 assert.throws(()=>new FailureReporter({correlationKey:new Uint8Array(1)}));assert.throws(()=>new FailureReporter({maxIncidents:0}));
 const k=new Uint8Array(32).fill(7),rep=new FailureReporter({correlationKey:k});const a={status:'inconclusive',counts:{},findings:[{code:'missing-remote',route}]};const first=rep.fromReconciliation(a).incidents[0].routeRef;k.fill(0);assert.equal(rep.fromReconciliation(a).incidents[0].routeRef,first);
});
test('partial confirmed publication followed by refusal keeps review requirement',async t=>{
 const f=await fixture(t);const put=f.transport.put;
 f.transport.put=async(r,b,m,s)=>{if(r==='/second')f.mode('refused');return put.call(f.transport,r,b,m,s);};
 const result=await reporter().publish(f.c,[...input,{route:'/second',content:'two'}]);
 assert.equal(result.status,'partial');assert.equal(result.counts.published,1);assert.equal(result.incidents[0].code,'REMOTE_WRITE_REFUSED');assert.equal(result.incidents[0].action,'reconcile-before-write');assert.equal(f.writes(),2);assertPrivate(result);
});
test('unknown thrown proxy is not inspected',()=>{
 const raw=new Proxy({}, {get(){throw Error('must not inspect arbitrary errors');},ownKeys(){throw Error('must not enumerate errors');}});
 const result=reporter().fromError(raw,'publish');assert.equal(result.status,'blocked');assert.equal(result.incidents[0].code,'UNEXPECTED_FAILURE');
});
test('same string has separate route and transaction pseudonym domains',()=>{
 const r=reporter().fromReconciliation({status:'drift',complete:true,counts:{},findings:[{code:'unresolved-publication',route:secret,transactionId:secret}]});
 assert.notEqual(r.incidents[0].routeRef,r.incidents[0].transactionRef);assertPrivate(r);
});


test('release failure preserves uncertain write classification and releases exactly once',async t=>{
 const f=await fixture(t,'uncertain');let released=0;
 const lock={async acquire(){const owner=await f.lock.acquire();return {fence:owner.fence,verify:()=>owner.verify(),runExclusive:fn=>owner.runExclusive(fn),release:async()=>{released++;await owner.release();throw Error(secret);}};}};
 const c=new TransactionalCoordinator(lock,f.manifests,f.journals,f.transport,f.safety,100);
 const r=await reporter().publish(c,input);
 assert.equal(r.status,'blocked');assert.equal(r.incidents[0].code,'REMOTE_WRITE_UNCERTAIN');assert.equal(released,1);assertPrivate(r);
});
