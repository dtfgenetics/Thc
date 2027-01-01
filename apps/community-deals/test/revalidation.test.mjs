import test from 'node:test';
import assert from 'node:assert/strict';
import {openPrivateStore} from '../src/storage/private-store.mjs';
const initial='2026-12-17T12:00:00.000Z';
function setup(t){
 let now=initial;const clock=()=>now;
 const store=openPrivateStore(':memory:',{actor:()=>({id:'operator',roles:['admin','collector','reviewer','publisher'],sourceIds:['s']}),clock});t.after(()=>store.close());
 store.putMerchant({id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});
 store.putSource({schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});
 const c={schemaVersion:1,id:'candidate',merchantId:'m',sourceId:'s',title:'Fictional garden tool',terms:'Fixture only',kind:'exclusive',code:'PRIVATE-FIXTURE',destination:'https://example.org/',startsAt:initial,endsAt:null,category:'tools'};
 const revision=store.ingest(c);const evidenceId='e';
 const review={candidateId:c.id,revision,evidenceId,decision:'approved',affiliate:false,scopeConfirmed:true};
 const auth={revision,merchantId:'m',active:true,validUntil:'2026-12-18T12:00:00.000Z'};
 function approve(){store.recordEvidence({schemaVersion:1,id:evidenceId,revision,sourceId:'s',verifiedAt:initial,url:'https://example.org/terms'});store.review(review);store.authorize(auth);}
 return {store,review,auth,approve,setTime:v=>now=v};
}
test('pending records require review without exposing code',t=>{
 const {store}=setup(t);const tasks=store.revalidation();assert.equal(tasks.length,1);assert.equal(tasks[0].priority,'now');assert.doesNotMatch(JSON.stringify(tasks),/PRIVATE-FIXTURE/);
});
test('fresh approved offer is not queued until nearing verification deadline',t=>{
 const x=setup(t);x.approve();assert.deepEqual(x.store.revalidation(),[]);x.setTime('2026-12-18T09:00:00.000Z');
 const tasks=x.store.revalidation();assert.equal(tasks[0].reason,'verification-expiring');assert.equal(tasks[0].dueAt,'2026-12-18T12:00:00.000Z');
});
test('expired authorization requires action and queue never renews approval',t=>{
 const x=setup(t);x.approve();x.setTime('2026-12-18T12:00:00.000Z');const audit=x.store.audit().length;
 assert.equal(x.store.revalidation()[0].priority,'now');assert.equal(x.store.prepare().release.snapshot.offers.length,0);assert.equal(x.store.audit().length,audit);
});
test('withdrawn offers stay closed instead of creating repeated tasks',t=>{
 const x=setup(t);x.approve();x.store.review({...x.review,decision:'withdrawn'});assert.deepEqual(x.store.revalidation(),[]);
});
