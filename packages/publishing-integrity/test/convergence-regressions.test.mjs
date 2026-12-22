import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PublishingGuard,DefaultContentVerifier,VerifiedRemoteReader,TransactionalCoordinator,PublishingLock,AtomicManifestStore,JournalStore,ArtifactStore,SnapshotCatalog,classifyPutOutcome,routeValid,validateManifest} from '../dist/index.js';
const guard=new PublishingGuard(), bytes=new Uint8Array([1]), hash=await guard.hash(bytes);
const shared=new Uint8Array(new SharedArrayBuffer(1));shared[0]=1;
test('route safety applies consistently to manifests, planning and readers',async()=>{
 let reads=0;const transport={get:async()=>{reads++;return {ok:true,content:bytes,metadata:{}}}};
 const verifier=new DefaultContentVerifier(transport,guard),reader=new VerifiedRemoteReader(transport);
 for(const route of ['relative','/a\x7f','/a\x00','/a?x','/a/../b','/a\\b']){
  assert.equal(routeValid(route),false);
  assert.equal((await verifier.verify(route,hash,1)).reason,'invalid-input');
  await assert.rejects(reader.read(route),/invalid remote route/);
  await assert.rejects(guard.plan([{route,content:bytes}],null));
 }
 assert.equal(reads,0);
});
test('shared memory cannot masquerade as verified bytes',async()=>{
 const transport={get:async()=>({ok:true,content:shared,metadata:{}})};
 assert.equal((await new DefaultContentVerifier(transport,guard).verify('/a',hash,1)).uncertain,true);
 await assert.rejects(new VerifiedRemoteReader(transport).read('/a'),/remote read not verified/);
 await assert.rejects(guard.hash(shared),/shared/);
 await assert.rejects(guard.plan([{route:'/a',content:shared}],null),/invalid bytes/);
});
test('malformed missing response is uncertain rather than confirmed absence',async()=>{
 const transport={get:async()=>({ok:false,notFound:true})};
 assert.equal((await new DefaultContentVerifier(transport,guard).verify('/a',hash,1)).uncertain,true);
 await assert.rejects(new VerifiedRemoteReader(transport).read('/a'),/remote read not verified/);
});
test('only explicitly attested refusal is definitive',()=>{
 for(const x of [null,{}, {ok:false},{ok:false,uncertain:false},{ok:false,uncertain:true,error:'x'}])assert.equal(classifyPutOutcome(x),'uncertain');
 assert.equal(classifyPutOutcome({ok:false,uncertain:false,error:'refused'}),'definitive-failure');
 assert.equal(classifyPutOutcome({ok:true}),'transport-confirmed');
});
async function fixture(t,transport){
 const dir=await mkdtemp(join(tmpdir(),'converge-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal')),lock=new PublishingLock(dir);
 const c=new TransactionalCoordinator(lock,manifests,journals,transport,{artifacts:new ArtifactStore(join(dir,'artifacts')),catalog:new SnapshotCatalog(join(dir,'catalog')),assertQuiescent:async()=>true},1000);
 return {c,manifests,journals,lock};
}
test('malformed refusal leaves durable uncertain journal; no replay',async t=>{
 let writes=0;const transport={get:async()=>({ok:false,notFound:true,error:'absent'}),put:async()=>{writes++;return {ok:false,uncertain:false}}};
 const f=await fixture(t,transport);const r=await f.c.publish([{route:'/a',content:bytes}]);
 assert.equal(r.blocked,true);assert.equal(r.published,0);assert.equal((await f.journals.load()).journal.entries[0].state,'uncertain');
 await assert.rejects(f.c.publish([{route:'/a',content:bytes}]),/reconciliation/);assert.equal(writes,1);
});
test('malformed absence prevents all publication writes',async t=>{
 let writes=0;const f=await fixture(t,{get:async()=>({ok:false,notFound:true}),put:async()=>{writes++;return {ok:true}}});
 await assert.rejects(f.c.publish([{route:'/a',content:bytes}]));assert.equal(writes,0);
 await assert.rejects(f.c.publish([{route:'/a',content:shared}]),/invalid bytes/);assert.equal(writes,0);
});
test('journal intent cannot skip pending or reopen a terminal attempt',async t=>{
 const f=await fixture(t,{}),owner=await f.lock.acquire();
 try {
  let j={id:'test',version:2,fence:owner.fence,entries:[{route:'/a',hash,size:1,state:'planned',metadataRecorded:true,prior:null}]};
  let rev=(await f.journals.load()).revision;
  await f.journals.write(j,rev,owner);rev=(await f.journals.load()).revision;
  for(const state of ['confirmed','failed','uncertain'])await assert.rejects(f.journals.write({...j,entries:[{...j.entries[0],state}]},rev,owner),/invalid journal transition/);
  j.entries[0].state='pending';await f.journals.write(j,rev,owner);rev=(await f.journals.load()).revision;
  j.entries[0].state='uncertain';await f.journals.write(j,rev,owner);rev=(await f.journals.load()).revision;
  for(const state of ['planned','pending','confirmed','failed'])await assert.rejects(f.journals.write({...j,entries:[{...j.entries[0],state}]},rev,owner),/invalid journal transition/);
  const stamp=new Date().toISOString();
  const m={version:1,updatedAt:stamp,entries:{'/a':{route:'/a',hash,size:1,publishedAt:stamp}}};
  assert.equal(validateManifest(m),true);assert.equal(validateManifest({...m,updatedAt:'invalid'}),false);
  await assert.rejects(f.journals.settle('test',[],{...m,updatedAt:'invalid'},rev,owner),/committed manifest evidence/);
  assert.equal((await f.journals.load()).journal.entries[0].state,'uncertain');
 }finally{await owner.release();}
});
