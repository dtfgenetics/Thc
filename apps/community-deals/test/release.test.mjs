import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateRevision} from '../src/domain/contracts.mjs';
import {prepareRelease} from '../src/publication/prepare-release.mjs';
import {visibleOffers} from '../src/public/deals.mjs';
const now='2026-12-15T12:00:00.000Z';
const c={schemaVersion:1,id:'demo',merchantId:'example',sourceId:'feed',title:'Fictional garden tool',terms:'Test only',kind:'exclusive',code:'DEMO',destination:'https://example.org/',startsAt:'2026-12-15T00:00:00.000Z',endsAt:null};
const revision=candidateRevision(c);
function context(){return {merchant:{id:'example',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']},source:{schemaVersion:1,id:'feed',merchantId:'example',enabled:true,redistributionAllowed:true,kind:'merchant'},evidence:{schemaVersion:1,id:'e1',sourceId:'feed',revision,verifiedAt:'2026-12-15T10:00:00.000Z',url:'https://example.org/terms'},review:{schemaVersion:1,candidateId:'demo',revision,evidenceId:'e1',decision:'approved',actorId:'private-user',decidedAt:'2026-12-15T11:00:00.000Z',affiliate:false},authorization:{schemaVersion:1,merchantId:'example',revision,active:true,validUntil:'2026-12-15T14:00:00.000Z'}};}
const prepare=(x=context(),previous=null)=>prepareRelease([c],new Map([[c.id,x]]),now,previous);
test('approved candidate reaches page through policy and staging',()=>{const result=prepare();assert.equal(visibleOffers(JSON.parse(result.release.body),now)[0].code,'DEMO');assert.equal(result.rejected.length,0);assert.doesNotMatch(result.release.body,/private-user/);});
test('revoked authorization produces changed empty release',()=>{const first=prepare();const x=context();x.authorization.active=false;const result=prepare(x,first.release.snapshot);assert.equal(result.release.changed,true);assert.equal(result.release.snapshot.offers.length,0);assert.equal(result.rejected[0].reason,'exclusive-not-authorized');});
test('no context means no offers',()=>assert.equal(prepareRelease([c],new Map(),now).release.snapshot.offers.length,0));
test('same approved offers do not require publication',()=>assert.equal(prepare(context(),prepare().release.snapshot).release.changed,false));
