import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openPrivateStore} from '../src/storage/private-store.mjs';
const now='2026-12-15T12:00:00.000Z';
const c={schemaVersion:1,id:'demo',merchantId:'m',sourceId:'s',title:'Fictional gardening tool',terms:'Fixture only',kind:'exclusive',code:'DEMO',destination:'https://example.org/',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
function setup(t,file=':memory:'){
  let roles=['admin','collector','reviewer','publisher'];const opts={actor:()=>({id:'private-user',roles,sourceIds:['s']}),clock:()=>now};let s=openPrivateStore(file,opts);t.after(()=>s?.close());
  s.putMerchant({id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});s.putSource({schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});
  const revision=s.ingest(c);const evidence={schemaVersion:1,id:'e1',revision,sourceId:'s',verifiedAt:now,url:'https://example.org/terms'};const review={candidateId:'demo',revision,evidenceId:'e1',decision:'approved',affiliate:false};const authorization={revision,merchantId:'m',active:true,validUntil:'2026-12-15T14:00:00.000Z'};
  return {get s(){return s},revision,evidence,review,authorization,setRoles:r=>roles=r,approve(){s.recordEvidence(evidence);s.review(review);s.authorize(authorization)},reopen(){s.close();s=openPrivateStore(file,opts);}};
}
test('unapproved candidate cannot publish',t=>{const x=setup(t);assert.equal(x.s.prepare().release.snapshot.offers.length,0)});
test('collector cannot grant approval or configure merchant',t=>{const x=setup(t);x.setRoles(['collector']);assert.throws(()=>x.s.review(x.review),/forbidden/);assert.throws(()=>x.s.putMerchant({id:'m'}),/forbidden/);assert.throws(()=>x.s.ingest({...c,review:'approved'}),/invalid-candidate-fields/);});
test('review and authorization yield one public offer',t=>{const x=setup(t);x.approve();const r=x.s.prepare();assert.equal(r.release.snapshot.offers[0].code,'DEMO');assert.doesNotMatch(r.release.body,/private-user|e1/);assert.equal(x.s.audit().length,6)});
test('withdrawal generates empty replacement',t=>{const x=setup(t);x.approve();const prior=x.s.prepare().release.snapshot;x.s.review({...x.review,decision:'withdrawn'});const r=x.s.prepare(prior);assert.equal(r.release.changed,true);assert.equal(r.release.snapshot.offers.length,0);});
test('merchant disabling invalidates publication',t=>{const x=setup(t);x.approve();x.s.putMerchant({id:'m',enabled:false,hosts:['example.org'],evidenceHosts:['example.org']});assert.equal(x.s.prepare().release.snapshot.offers.length,0);});
test('changed terms need new evidence and approval',t=>{const x=setup(t);x.approve();x.s.ingest({...c,terms:'Changed'});assert.equal(x.s.prepare().release.snapshot.offers.length,0);});
test('evidence IDs immutable; failed transaction does not append audit',t=>{const x=setup(t);x.s.recordEvidence(x.evidence);const n=x.s.audit().length;assert.throws(()=>x.s.recordEvidence({...x.evidence,url:'https://example.org/other'}));assert.equal(x.s.audit().length,n);});
test('persistence survives close and reopen',t=>{const dir=mkdtempSync(join(tmpdir(),'deals-store-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const x=setup(t,join(dir,'private.sqlite'));x.approve();const prior=x.s.prepare().release.snapshot;x.reopen();assert.deepEqual(x.s.prepare(prior).release.snapshot,prior);assert.equal(x.s.audit().length,6);});
test('publisher cannot access audit or write approvals',t=>{const x=setup(t);x.approve();x.setRoles(['publisher']);assert.equal(x.s.prepare().release.snapshot.offers.length,1);assert.throws(()=>x.s.audit(),/forbidden/);assert.throws(()=>x.s.authorize(x.authorization),/forbidden/);});
test('historical candidate replay cannot revive an old approval',t=>{const x=setup(t);x.approve();x.s.ingest({...c,terms:'Changed'});assert.throws(()=>x.s.ingest(c),/historical-revision-replay/);assert.equal(x.s.prepare().release.snapshot.offers.length,0);});
