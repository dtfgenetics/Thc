import test from 'node:test';
import assert from 'node:assert/strict';
import {openPrivateStore} from '../src/storage/private-store.mjs';
import {normalizeReviewedEmail} from '../src/ingestion/email-intake.mjs';
import {createSessionService} from '../src/admin/session-service.mjs';
const now='2026-12-17T12:00:00.000Z';
const email={schemaVersion:1,provider:'gmail',mailboxAlias:'partnership-inbox',messageId:'fixture-message-123',partner:{id:'p1',name:'Fictional garden tools',domain:'example.org',contactEmail:'contact@example.org'},occurredAt:now,outcome:'terms-received',note:'Reviewed fictional terms. Separate approval required.'};
const offer={title:'Fictional gardening equipment',terms:'Fixture only',kind:'exclusive',code:'PRIVATE-FIXTURE',destination:'https://example.org/tool',startsAt:now,endsAt:null,category:'tools'};
function setup(t){let roles=['admin','collector','reviewer','publisher'],sourceIds=['s'];const store=openPrivateStore(':memory:',{actor:()=>({id:'operator',roles,sourceIds}),clock:()=>now});t.after(()=>store.close());
 store.putMerchant({id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});
 store.putSource({schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});
 const commit=(message=email)=>store.commitEmailIntake({email:message,digest:store.previewEmailIntake(message).digest});
 const input=(eventId)=>({schemaVersion:1,sourceId:'s',eventId,offerSlot:'1',offer:{...offer}});
 return {store,commit,input,setRoles:r=>roles=r,setSources:s=>sourceIds=s};
}
test('reviewed email identity is stable, provider ID is hashed and no raw fields are accepted',()=>{
 const a=normalizeReviewedEmail(email,now),b=normalizeReviewedEmail({...email},now);
 assert.deepEqual(a,b);assert.doesNotMatch(JSON.stringify(a),/fixture-message-123|partnership-inbox/);
 assert.notEqual(a.events[0].id,normalizeReviewedEmail({...email,mailboxAlias:'second-inbox'},now).events[0].id);
 assert.throws(()=>normalizeReviewedEmail({...email,body:'raw message'},now),/invalid-email-intake/);
 assert.throws(()=>normalizeReviewedEmail({...email,provider:'unknown'},now),/invalid-email-intake/);
});
test('email preview is read-only, conflicting revisions fail and replay skips existing history',t=>{
 const x=setup(t),p=x.store.previewEmailIntake(email);
 assert.equal(x.store.partners().length,0);
 assert.throws(()=>x.store.commitEmailIntake({email:{...email,note:'edited'},digest:p.digest}),/stale-import-preview/);
 x.store.commitEmailIntake({email,digest:p.digest});assert.equal(x.store.partners()[0].events.length,1);
 assert.equal(x.store.previewEmailIntake(email).existingEvents,1);
 assert.throws(()=>x.store.previewEmailIntake({...email,note:'changed history'}),/partner-event-conflict/);
});
test('terms email creates a private unapproved lead without public release',t=>{
 const x=setup(t),{eventId}=x.commit(),input=x.input(eventId);
 const first=x.store.ingestEmailCandidate(input);assert.equal(first.changed,true);assert.equal(x.store.queue()[0].review,null);
 assert.equal(x.store.queue()[0].authorization,null);assert.equal(x.store.queue()[0].candidate.kind,'exclusive');
 assert.equal(x.store.ingestEmailCandidate(input).changed,false);
 assert.throws(()=>x.store.ingestEmailCandidate({...input,offer:{...offer,terms:'changed'}}),/email-candidate-conflict/);
 assert.deepEqual(x.store.prepare().release.snapshot.offers,[]);
});
test('lead requires recorded terms email and source matched to partner',t=>{
 const x=setup(t),reply=x.commit({...email,outcome:'reply'}),input=x.input(reply.eventId);
 assert.throws(()=>x.store.ingestEmailCandidate(input),/unverified-email-link/);
 const other=x.commit({...email,messageId:'other',partner:{...email.partner,id:'p2',domain:'other.example.org',contactEmail:null}});
 assert.throws(()=>x.store.ingestEmailCandidate(x.input(other.eventId)),/unverified-email-link/);
 assert.throws(()=>x.store.ingestEmailCandidate(x.input('missing')),/unverified-email-link/);
 assert.deepEqual(x.store.queue(),[]);
});
test('email intake does not grant source authorization or accept public leads',t=>{
 const x=setup(t),{eventId}=x.commit(),input=x.input(eventId);
 assert.throws(()=>x.store.ingestEmailCandidate({...input,offer:{...offer,kind:'public'}}),/email-offer-must-be-restricted/);
 assert.throws(()=>x.store.ingestEmailCandidate({...input,offer:{...offer,destination:'https://example.org.evil.example/tool'}}),/unapproved-destination/);
 assert.throws(()=>x.store.ingestEmailCandidate({...input,offer:{...offer,approved:true}}),/invalid-email-offer-fields/);
 x.store.putSource({schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:false,kind:'merchant'});
 assert.throws(()=>x.store.ingestEmailCandidate(input),/source-not-authorized/);
});
test('admin import, collector scope and reserved email identity are distinct boundaries',t=>{
 const x=setup(t),{eventId}=x.commit(),input=x.input(eventId);
 x.setRoles(['admin']);assert.throws(()=>x.store.ingestEmailCandidate(input),/forbidden/);
 x.setRoles(['collector']);assert.throws(()=>x.store.previewEmailIntake(email),/forbidden/);
 x.setSources([]);assert.throws(()=>x.store.ingestEmailCandidate(input),/source-scope-forbidden/);
 x.setSources(['s']);const result=x.store.ingestEmailCandidate(input);
 assert.throws(()=>x.store.ingest({schemaVersion:1,id:result.id,merchantId:'m',sourceId:'s',...offer}),/reserved-candidate-id/);
});
test('email history and prospect status do not authorize any actual offer',t=>{
 const x=setup(t);x.commit();assert.equal(x.store.partners()[0].partner.status,'negotiating');
 assert.deepEqual(x.store.queue(),[]);assert.doesNotMatch(x.store.prepare().release.body,/contact@example.org|Reviewed fictional/);
});
test('session service enforces collector scope for new email candidate command',async()=>{
 const token='x'.repeat(43);
 const service=createSessionService({clock:()=>now,lookupSession:()=>({actorId:'collector',roles:['collector'],sourceIds:['s'],revoked:false,expiresAt:'2026-12-17T13:00:00.000Z'}),openStore:()=>({ingestEmailCandidate:()=>({ok:true}),close(){}})});
 const input={schemaVersion:1,sourceId:'other',eventId:'event',offerSlot:'1',offer};
 await assert.rejects(service.execute({token,command:'email-candidate',input}),/source-scope-forbidden/);
 await assert.rejects(service.execute({token,command:'email-intake-preview',input:email}),/forbidden/);
 assert.deepEqual(await service.execute({token,command:'email-candidate',input:{...input,sourceId:'s'}}),{ok:true});
});
