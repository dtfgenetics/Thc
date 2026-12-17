import test from 'node:test';
import assert from 'node:assert/strict';
import {openPrivateStore} from '../src/storage/private-store.mjs';
const now='2026-12-17T12:00:00.000Z';
const p={schemaVersion:1,id:'p1',name:'Fictional garden tools',domain:'Example.org',contactEmail:'contact@example.org',status:'contacted',nextFollowUpAt:null};
const e={schemaVersion:1,id:'e1',partnerId:'p1',occurredAt:now,channel:'email',outcome:'reply',externalRef:'fixture-1',note:'Fictional reply'};
const batch=()=>({schemaVersion:1,batchId:'batch1',partners:[{...p}],events:[{...e}]});
function setup(t){let role='admin';const store=openPrivateStore(':memory:',{actor:()=>({id:'operator',roles:[role],sourceIds:[]}),clock:()=>now});t.after(()=>store.close());return {store,setRole:r=>role=r};}
test('preview is read-only; matching receipt commits all records in one transaction',t=>{
 const {store}=setup(t),b=batch(),receipt=store.previewPartnerImport(b);
 assert.equal(receipt.partnersToCreate,1);assert.equal(receipt.eventsToCreate,1);assert.equal(store.partners().length,0);assert.equal(store.audit().length,0);
 assert.deepEqual(store.commitPartnerImport({batch:b,digest:receipt.digest}),receipt);
 assert.equal(store.partners()[0].events[0].id,'e1');assert.equal(store.audit().length,1);
});
test('fresh preview of repeated batch deduplicates all records',t=>{
 const {store}=setup(t),b=batch();store.commitPartnerImport({batch:b,digest:store.previewPartnerImport(b).digest});
 const receipt=store.previewPartnerImport(b);assert.equal(receipt.partnersToCreate+receipt.eventsToCreate,0);assert.equal(receipt.existingPartners+receipt.existingEvents,2);
 store.commitPartnerImport({batch:b,digest:receipt.digest});assert.equal(store.partners()[0].events.length,1);
});
test('edited payload invalidates receipt and creates no records',t=>{
 const {store}=setup(t),b=batch(),receipt=store.previewPartnerImport(b);b.events[0].note='changed';
 assert.throws(()=>store.commitPartnerImport({batch:b,digest:receipt.digest}),/stale-import-preview/);assert.deepEqual(store.partners(),[]);assert.deepEqual(store.audit(),[]);
});
test('state changes invalidate receipt; current CRM status is preserved on fresh import',t=>{
 const {store}=setup(t),b=batch(),receipt=store.previewPartnerImport(b);
 store.putPartner({...p,status:'declined'});assert.throws(()=>store.commitPartnerImport({batch:b,digest:receipt.digest}),/stale-import-preview/);
 store.commitPartnerImport({batch:b,digest:store.previewPartnerImport(b).digest});assert.equal(store.partners()[0].partner.status,'declined');
});
test('duplicate domain, changed historical message and conflicting references fail closed',t=>{
 const {store}=setup(t),b=batch();store.commitPartnerImport({batch:b,digest:store.previewPartnerImport(b).digest});
 for(const bad of [{...b,partners:[{...p,id:'p2'}],events:[]},{...b,events:[{...e,note:'changed'}]},{...b,events:[{...e,id:'e2'}]}])assert.throws(()=>store.previewPartnerImport(bad),/conflict/);
 assert.equal(store.partners()[0].events.length,1);
});
test('invalid event rolls back whole batch; batch size and authorization enforced',t=>{
 const {store,setRole}=setup(t),b=batch();
 assert.throws(()=>store.previewPartnerImport({...b,events:[{...e,partnerId:'unknown'}]}),/unknown-partner/);
 assert.throws(()=>store.previewPartnerImport({...b,events:Array(101).fill(e)}),/size/);
 assert.deepEqual(store.partners(),[]);setRole('reviewer');assert.throws(()=>store.previewPartnerImport(b),/forbidden/);
});
test('partner imports grant no merchant authorization and never publish records',t=>{
 const {store,setRole}=setup(t),b=batch();store.commitPartnerImport({batch:b,digest:store.previewPartnerImport(b).digest});setRole('publisher');
 assert.deepEqual(store.prepare().release.snapshot.offers,[]);assert.doesNotMatch(store.prepare().release.body,/contact@example.org|Fictional reply/);
});
