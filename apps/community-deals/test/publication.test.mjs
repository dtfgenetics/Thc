import test from 'node:test';
import assert from 'node:assert/strict';
import { candidateRevision } from '../src/domain/contracts.mjs';
import { authorizeOffer } from '../src/application/authorize-offer.mjs';
import { activeOffers, buildSnapshot } from '../src/publication/snapshot.mjs';
const now = '2026-12-15T12:00:00.000Z';
const candidate = {schemaVersion:1,id:'offer-1',merchantId:'demo',sourceId:'feed',title:'Synthetic equipment offer',terms:'Fictional terms',kind:'public',code:null,destination:'https://merchant.example/offer',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
function context(c = candidate) {
  const revision = candidateRevision(c);
  return {merchant:{id:'demo',enabled:true,hosts:['merchant.example'],evidenceHosts:['merchant.example']},source:{schemaVersion:1,id:'feed',merchantId:'demo',enabled:true,redistributionAllowed:true,kind:'authorized-feed'},evidence:{schemaVersion:1,id:'evidence-1',sourceId:'feed',revision,verifiedAt:'2026-12-15T10:00:00.000Z',url:'https://merchant.example/terms',privatePayload:'SECRET'},review:{schemaVersion:1,candidateId:c.id,revision,evidenceId:'evidence-1',decision:'approved',actorId:'private-reviewer',decidedAt:'2026-12-15T11:00:00.000Z',affiliate:false}};
}
test('stable revision regardless of input key order',()=>assert.equal(candidateRevision(candidate),candidateRevision(Object.fromEntries(Object.entries(candidate).reverse()))));
test('candidate cannot supply approval or trusted fields',()=>assert.equal(authorizeOffer({...candidate,review:'approved'},context(),now).reason,'invalid-candidate'));
test('schema version is enforced',()=>assert.equal(authorizeOffer({...candidate,schemaVersion:2},context(),now).reason,'invalid-candidate'));
test('material revision change invalidates evidence',()=>assert.equal(authorizeOffer({...candidate,terms:'Changed'},context(),now).reason,'evidence-not-bound'));
test('unauthorized source cannot publish',()=>{const x=context();x.source.redistributionAllowed=false;assert.equal(authorizeOffer(candidate,x,now).reason,'source-not-authorized');});
test('review bound to exact evidence',()=>{const x=context();x.review.evidenceId='another';assert.equal(authorizeOffer(candidate,x,now).reason,'review-not-bound');});
test('review before evidence rejected',()=>{const x=context();x.review.decidedAt='2026-12-15T09:00:00.000Z';assert.equal(authorizeOffer(candidate,x,now).reason,'review-not-bound');});
test('withdrawn decision rejected',()=>{const x=context();x.review.decision='withdrawn';assert.equal(authorizeOffer(candidate,x,now).reason,'review-not-bound');});
test('exclusive candidate requires revision-specific authorization',()=>{const c={...candidate,kind:'exclusive',code:'FICTIONAL'};const x=context(c);assert.equal(authorizeOffer(c,x,now).reason,'exclusive-not-authorized');x.authorization={schemaVersion:1,merchantId:'demo',revision:candidateRevision(c),active:true,validUntil:'2026-12-15T13:00:00.000Z'};assert.equal(authorizeOffer(c,x,now).publicOffer.validUntil,x.authorization.validUntil);});
test('private evidence and reviewer data excluded from public snapshot',()=>{const {snapshot}=buildSnapshot([candidate],new Map([[candidate.id,context()]]),now);assert.equal(snapshot.offers.length,1);assert.doesNotMatch(JSON.stringify(snapshot),/SECRET|private-reviewer|evidence-1/);});
test('read time freshness expires at exact boundary',()=>{const {snapshot}=buildSnapshot([candidate],new Map([[candidate.id,context()]]),now);assert.equal(activeOffers(snapshot,'2026-12-16T09:59:59.999Z').length,1);assert.equal(activeOffers(snapshot,'2026-12-16T10:00:00.000Z').length,0);});
test('explicit offer expiration limits freshness',()=>{const c={...candidate,endsAt:'2026-12-15T13:00:00.000Z'};assert.equal(authorizeOffer(c,context(c),now).publicOffer.validUntil,c.endsAt);});
test('duplicate candidates fail closed',()=>assert.throws(()=>buildSnapshot([candidate,candidate],new Map(),now),/duplicate-candidate-id/));
test('missing trusted context cannot publish',()=>{const r=buildSnapshot([candidate],new Map(),now);assert.equal(r.snapshot.offers.length,0);assert.equal(r.rejected[0].reason,'source-not-authorized');});
test('snapshot sort deterministic',()=>{const c={...candidate,id:'offer-2'},m=new Map([[candidate.id,context()],[c.id,context(c)]]);assert.deepEqual(buildSnapshot([c,candidate],m,now).snapshot,buildSnapshot([candidate,c],m,now).snapshot);});
test('future or invalid snapshot timestamp rejected',()=>assert.deepEqual(activeOffers({schemaVersion:1,generatedAt:'2026-12-16T00:00:00.000Z',offers:[]},now),[]));
