import test from 'node:test';
import assert from 'node:assert/strict';
import {categories,isCategory} from '../src/public/categories.mjs';
import {candidateRevision} from '../src/domain/contracts.mjs';
import {normalizeFeed} from '../src/ingestion/merchant-feed.mjs';
import {browseOffers} from '../src/public/deals.mjs';
import {authorizeOffer} from '../src/application/authorize-offer.mjs';
import {stageSnapshot} from '../src/publication/stage.mjs';
const now='2026-12-15T12:00:00.000Z';
const candidate={schemaVersion:1,id:'demo',merchantId:'m',sourceId:'s',title:'Fictional garden container',terms:'Fixture only',kind:'public',category:'containers',code:null,destination:'https://example.org/tool',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
function context(c=candidate){const revision=candidateRevision(c);return {merchant:{id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']},source:{schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'},evidence:{schemaVersion:1,id:'e',revision,sourceId:'s',verifiedAt:now,url:'https://example.org/terms'},review:{schemaVersion:1,candidateId:c.id,revision,evidenceId:'e',decision:'approved',actorId:'operator',decidedAt:now,affiliate:false,scopeConfirmed:true}};}
test('catalog has sixteen distinct supported categories and excludes plant categories',()=>{assert.equal(categories.length,16);assert.equal(new Set(categories.map(x=>x[0])).size,16);for(const x of ['plants','seeds','plant-products','unknown'])assert.equal(isCategory(x),false);});
test('category is part of the approved revision',()=>{assert.notEqual(candidateRevision(candidate),candidateRevision({...candidate,category:'media'}));assert.equal(authorizeOffer({...candidate,category:'media'},context(),now).reason,'evidence-not-bound');});
test('unknown category rejected at candidate boundary',()=>assert.throws(()=>candidateRevision({...candidate,category:'seeds'}),/invalid-category/));
test('classified offer needs independent scope confirmation',()=>{const x=context();delete x.review.scopeConfirmed;assert.equal(authorizeOffer(candidate,x,now).reason,'scope-not-confirmed');});
test('approved category reaches public snapshot and browser filter',()=>{const r=authorizeOffer(candidate,context(),now);assert.equal(r.publish,true);const s=stageSnapshot({schemaVersion:1,generatedAt:now,offers:[r.publicOffer]}).snapshot;assert.equal(s.offers[0].category,'containers');assert.equal(browseOffers(s,now,'','all','containers').shown,1);assert.equal(browseOffers(s,now,'','all','media').shown,0);assert.equal(browseOffers(s,now,'','all','seeds').shown,0);assert.doesNotMatch(JSON.stringify(s),/scopeConfirmed|actorId/);});
test('categorized feed retains category but cannot supply reviewer scope confirmation',()=>{const {schemaVersion,id,merchantId,sourceId,...fields}=candidate;const row={externalId:'x',...fields};assert.equal(normalizeFeed(context().source,[row])[0].category,'containers');assert.throws(()=>normalizeFeed(context().source,[{...row,scopeConfirmed:true}]),/invalid-feed-row/);});
