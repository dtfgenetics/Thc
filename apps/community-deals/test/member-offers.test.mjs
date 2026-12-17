import test from 'node:test';
import assert from 'node:assert/strict';
import {openPrivateStore} from '../src/storage/private-store.mjs';
import {createMemberOffersService} from '../src/application/member-offers.mjs';
import {publicDistributionSnapshot} from '../src/publication/repository-snapshot.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const now='2026-12-17T12:00:00.000Z',later='2026-12-17T13:00:00.000Z';
const credential='x'.repeat(43);
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'member-offers-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'offers.sqlite');let time=now,member={active:true,memberId:'member-1',validUntil:later};let opened=0;
  const clock=()=>time;
  const provision=openPrivateStore(file,{actor:()=>({id:'operator',roles:['admin','reviewer','collector','publisher'],sourceIds:['s']}),clock});t.after(()=>provision.close());
  provision.putMerchant({id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});
  provision.putSource({schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});
  const candidate={schemaVersion:1,id:'restricted',merchantId:'m',sourceId:'s',title:'Fictional garden tool',terms:'Fixture only',kind:'exclusive',category:'tools',code:'PRIVATE-FIXTURE',destination:'https://example.org/tool',startsAt:now,endsAt:null};
  function approve(c){
    const revision=provision.ingest(c),evidenceId='e-'+c.id;
    provision.recordEvidence({schemaVersion:1,id:evidenceId,revision,sourceId:'s',verifiedAt:now,url:'https://example.org/terms'});
    provision.review({candidateId:c.id,revision,evidenceId,decision:'approved',affiliate:false,scopeConfirmed:true});
    if(c.kind==='exclusive')provision.authorize({revision,merchantId:'m',active:true,validUntil:later});
    return revision;
  }
  const revision=approve(candidate);
  approve({...candidate,id:'public',kind:'public',code:null});
  const {category,...legacy}=candidate;approve({...legacy,id:'uncategorized',code:'NOT-CLASSIFIED'});
  const service=createMemberOffersService({resolveMembership:async c=>c===credential?member:null,openStore:ctx=>{opened++;return openPrivateStore(file,ctx);},clock});
  return {service,provision,revision,opened:()=>opened,setMember:m=>member=m,setTime:v=>time=v};
}
test('only approved classified exclusive offers are returned to verified members',async t=>{
  const x=setup(t),result=await x.service.read({credential});assert.deepEqual(result.offers.map(o=>o.code),['PRIVATE-FIXTURE']);
  assert.doesNotMatch(JSON.stringify(result),/member-1|operator|NOT-CLASSIFIED/);
  const publicSnapshot=publicDistributionSnapshot(x.provision.prepare().release.snapshot);
  assert.equal(publicSnapshot.offers.length,1);assert.doesNotMatch(JSON.stringify(publicSnapshot),/PRIVATE-FIXTURE/);
});
test('missing, forged, expired or inactive membership cannot open offer database',async t=>{
  const x=setup(t);await assert.rejects(x.service.read({credential:'short'}),/unauthenticated/);
  await assert.rejects(x.service.read({credential:'z'.repeat(43),active:true,memberId:'forged'}),/membership-required/);
  x.setMember({active:false,memberId:'member-1',validUntil:later});await assert.rejects(x.service.read({credential}),/membership-required/);
  x.setMember({active:true,memberId:'member-1',validUntil:now});await assert.rejects(x.service.read({credential}),/membership-required/);assert.equal(x.opened(),0);
});
test('revocation is visible immediately on next member read',async t=>{
  const x=setup(t);assert.equal((await x.service.read({credential})).offers.length,1);
  x.provision.authorize({revision:x.revision,merchantId:'m',active:false,validUntil:now});
  assert.deepEqual((await x.service.read({credential})).offers,[]);
});
test('expired exclusive authorization does not return offer',async t=>{
  const x=setup(t);x.setMember({active:true,memberId:'member-1',validUntil:'2026-12-17T14:00:00.000Z'});x.setTime(later);
  assert.deepEqual((await x.service.read({credential})).offers,[]);
});
