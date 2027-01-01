import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFeed} from '../src/ingestion/merchant-feed.mjs';
import {openPrivateStore} from '../src/storage/private-store.mjs';
const now='2026-12-15T12:00:00.000Z';
const source={schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'};
const row={externalId:'one',title:'Fictional gardening tool',terms:'Fixture only',kind:'public',code:null,destination:'https://example.org/tool',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
const batch=rows=>({schemaVersion:1,sourceId:'s',rows});
function setup(t){let sourceIds=['s'];let roles=['admin','collector','reviewer','publisher'];const s=openPrivateStore(':memory:',{actor:()=>({id:'operator',roles,sourceIds}),clock:()=>now});t.after(()=>s.close());s.putMerchant({id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});s.putSource(source);return {s,scope:x=>sourceIds=x,roles:x=>roles=x};}
test('stable IDs depend on source and external ID, not terms',()=>{const a=normalizeFeed(source,[row])[0];assert.equal(a.id,normalizeFeed(source,[{...row,terms:'Changed'}])[0].id);assert.notEqual(a.id,normalizeFeed({...source,id:'other'},[row])[0].id);});
test('provider cannot supply privileged fields or merchant identity',()=>{for(const field of ['review','merchantId','partnerAuthorized','sourceId'])assert.throws(()=>normalizeFeed(source,[{...row,[field]:true}]),/invalid-feed-row/);});
test('duplicate IDs and oversized batches rejected',()=>{assert.throws(()=>normalizeFeed(source,[row,row]),/duplicate-external-id/);assert.throws(()=>normalizeFeed(source,Array(501).fill(row)),/invalid-feed-size/);});
test('batch import is idempotent and never self-approves',t=>{const {s}=setup(t);assert.equal(s.importFeed(batch([row])).changed,1);assert.equal(s.importFeed(batch([row])).changed,0);assert.equal(s.queue().length,1);assert.equal(s.prepare().release.snapshot.offers.length,0);});
test('unauthorized source scope blocks both ingestion paths',t=>{const x=setup(t);x.scope(['other']);assert.throws(()=>x.s.importFeed(batch([row])),/source-scope-forbidden/);assert.throws(()=>x.s.ingest(normalizeFeed(source,[row])[0]),/source-scope-forbidden/);});
test('redistribution permission required',t=>{const {s}=setup(t);s.putSource({...source,redistributionAllowed:false});assert.throws(()=>s.importFeed(batch([row])),/source-not-authorized/);});
test('one bad destination rolls back the entire batch and audit',t=>{const {s}=setup(t);const before=s.audit().length;assert.throws(()=>s.importFeed(batch([row,{...row,externalId:'two',destination:'https://example.org.evil.test/'}])),/unapproved-destination/);assert.equal(s.queue().length,0);assert.equal(s.audit().length,before);});
test('changed terms invalidate approved revision and replay is blocked',t=>{const {s}=setup(t);const r=s.importFeed(batch([row])).records[0];s.recordEvidence({schemaVersion:1,id:'e',revision:r.revision,sourceId:'s',verifiedAt:now,url:'https://example.org/terms'});s.review({candidateId:r.id,revision:r.revision,evidenceId:'e',decision:'approved',affiliate:false});assert.equal(s.prepare().release.snapshot.offers.length,1);assert.equal(s.importFeed(batch([{...row,terms:'Changed'}])).changed,1);assert.equal(s.prepare().release.snapshot.offers.length,0);assert.throws(()=>s.importFeed(batch([row])),/historical-revision-replay/);});
test('empty feed does not imply withdrawal',t=>{const {s}=setup(t);s.importFeed(batch([row]));assert.equal(s.importFeed(batch([])).received,0);assert.equal(s.queue().length,1);});
test('non-collector denied',t=>{const x=setup(t);x.roles(['reviewer']);assert.throws(()=>x.s.importFeed(batch([row])),/forbidden/);});
