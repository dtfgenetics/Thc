import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRepositorySnapshot,planRepositorySnapshot,assertSnapshotSuccessor,publicDistributionSnapshot} from '../src/publication/repository-snapshot.mjs';
import {visibleOffers} from '../src/public/deals.mjs';
const a='2026-12-15T10:00:00.000Z',b='2026-12-15T12:00:00.000Z',c='2026-12-15T13:00:00.000Z';
const offer={id:'demo',merchantId:'example',title:'Fictional gardening tool',kind:'public',terms:'Fixture only',code:null,destination:'https://example.org/tool',evidenceUrl:'https://example.org/terms',verifiedAt:a,startsAt:a,endsAt:null,affiliate:false,disclosure:null,validUntil:'2026-12-16T10:00:00.000Z',category:'tools'};
const snap=(generatedAt,offers=[])=>({schemaVersion:1,generatedAt,offers});
test('empty initial snapshot and classified successor are valid',()=>{const result=planRepositorySnapshot(snap(a),snap(b,[offer]),b);assert.equal(result.changed,true);assert.equal(visibleOffers(JSON.parse(result.body),b).length,1);assert.doesNotThrow(()=>assertSnapshotSuccessor(snap(a),result.snapshot));});
test('unchanged offer data preserves previous version',()=>{const p=snap(b,[offer]);const r=planRepositorySnapshot(p,snap(c,[offer]),c);assert.equal(r.changed,false);assert.deepEqual(r.snapshot,p);});
test('revocation produces a newer empty snapshot',()=>{const p=snap(b,[offer]);const r=planRepositorySnapshot(p,snap(c),c);assert.equal(r.changed,true);assert.deepEqual(r.snapshot.offers,[]);});
test('same-time change or rollback rejected',()=>{const p=snap(b,[offer]);assert.throws(()=>planRepositorySnapshot(p,snap(b),c),/snapshot-version-not-advanced/);assert.throws(()=>planRepositorySnapshot(p,snap(a),c),/stale-snapshot/);assert.throws(()=>assertSnapshotSuccessor(p,snap(a)),/snapshot-version-not-advanced/);});
test('future data rejected',()=>assert.throws(()=>planRepositorySnapshot(snap(a),snap(c),b),/future-snapshot/));
test('unclassified and excluded categories rejected',()=>{const {category,...legacy}=offer;assert.throws(()=>validateRepositorySnapshot(snap(b,[legacy])),/unclassified-offer/);assert.throws(()=>validateRepositorySnapshot(snap(b,[{...offer,category:'seeds'}])),/invalid-category/);});
test('private or unknown fields are rejected, not silently projected',()=>{assert.throws(()=>validateRepositorySnapshot(snap(b,[{...offer,actorId:'private'}])),/noncanonical-public-snapshot/);assert.throws(()=>validateRepositorySnapshot({...snap(b),privateNotes:'private'}),/noncanonical-public-snapshot/);});
test('expired previous snapshot can be withdrawn without reviving old code',()=>{const later='2026-12-16T11:00:00.000Z';const p=snap(b,[offer]);assert.equal(visibleOffers(p,later).length,0);assert.equal(planRepositorySnapshot(p,snap(later),later).changed,true);});
test('snapshot order and duplicate identity are checked',()=>{assert.throws(()=>validateRepositorySnapshot(snap(b,[{...offer,id:'z'},offer])),/noncanonical-public-snapshot/);assert.throws(()=>validateRepositorySnapshot(snap(b,[offer,offer])),/duplicate-public-id/);});

test('exclusive codes cannot enter public snapshots even when approved',()=>{const restricted={...offer,id:'restricted',kind:'exclusive',code:'PRIVATE-FIXTURE'};assert.throws(()=>validateRepositorySnapshot(snap(b,[restricted])),/restricted-offer-in-public-snapshot/);const projected=publicDistributionSnapshot(snap(b,[offer,restricted]));assert.deepEqual(projected.offers,[offer]);assert.doesNotMatch(JSON.stringify(projected),/PRIVATE-FIXTURE/);});
