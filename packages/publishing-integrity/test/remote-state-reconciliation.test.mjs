import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RemoteStateReconciler,AtomicManifestStore,JournalStore,PublishingLock,PublishingGuard} from '../dist/index.js';

const bytes=x=>new TextEncoder().encode(x);
const guard=new PublishingGuard();
const record=async(route,text,contentType='text/plain')=>({route,hash:await guard.hash(text),size:bytes(text).length,contentType,publishedAt:'2026-12-21T00:00:00.000Z'});
const state=(text,contentType='text/plain')=>({ok:true,content:bytes(text),metadata:{contentType}});
async function fixture(t,records){
 records??=[await record('/a','old')];
 const dir=await mkdtemp(join(tmpdir(),'reconcile-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const manifests=new AtomicManifestStore(join(dir,'manifest')),journals=new JournalStore(join(dir,'journal'));
 const lock=new PublishingLock(dir);
 const owner=await lock.acquire();
 await manifests.write({version:1,updatedAt:'2026-12-21T00:00:00.000Z',entries:Object.fromEntries(records.map(r=>[r.route,r]))},(await manifests.load()).revision,owner);await owner.release();
 const remote=new Map([['/a',state('old')]]);const reads=[];
 const transport={async get(route){reads.push(route);return remote.get(route)??{ok:false,error:Error('absent'),notFound:true};},async put(){assert.fail('audit cannot write');},async list(){return [...remote.keys()].map(route=>({route,hash:'untrusted',size:0}));}};
 const opts={inventory:async()=>({routes:[...remote.keys()],complete:true}),assertQuiescent:async()=>true};
 const audit=(overrides={},signal)=>new RemoteStateReconciler(manifests,journals,transport,{...opts,...overrides}).audit(signal);
 const journal=async(entries)=>{const o=await lock.acquire();try{await journals.write({id:'legacy',entries},(await journals.load()).revision,o);}finally{await o.release();}};
 return {dir,manifests,journals,transport,remote,reads,opts,audit,journal,lock};
}
const codes=r=>r.findings.map(f=>f.code);
test('verified complete inventory and stable state are clean; no local files changed',async t=>{
 const f=await fixture(t);const old=await readFile(join(f.dir,'manifest'),'utf8');
 const r=await f.audit();assert.equal(r.status,'clean');assert.equal(r.complete,true);assert.equal(r.counts.matchedRoutes,1);assert.equal(r.manifestFingerprint,await guard.computeManifestFingerprint((await f.manifests.load()).manifest));
 assert.equal(await readFile(join(f.dir,'manifest'),'utf8'),old);await assert.rejects(readFile(join(f.dir,'journal')),{code:'ENOENT'});
});
test('missing tracked route is drift only when authoritative get says absent',async t=>{
 const f=await fixture(t);f.remote.clear();const r=await f.audit();
 assert.equal(r.status,'drift');assert.equal(r.counts.missingRoutes,1);assert.ok(codes(r).includes('missing-remote'));
});
test('detects content hash, size and metadata independently',async t=>{
 const f=await fixture(t);f.remote.set('/a',state('longer','text/html'));const r=await f.audit();
 assert.equal(r.status,'drift');for(const code of ['content-hash-mismatch','size-mismatch','metadata-mismatch'])assert.ok(codes(r).includes(code));
});
test('metadata-only drift does not report hash mismatch',async t=>{
 const f=await fixture(t);f.remote.set('/a',state('old','text/html'));const r=await f.audit();
 assert.ok(codes(r).includes('metadata-mismatch'));assert.ok(!codes(r).includes('content-hash-mismatch'));
});
test('untracked remote and duplicate content independently verified',async t=>{
 const f=await fixture(t);f.remote.set('/b',state('old'));const r=await f.audit();
 assert.equal(r.status,'drift');assert.equal(r.counts.untrackedRoutes,1);assert.equal(r.counts.duplicateGroups,1);
 assert.deepEqual(r.findings.find(x=>x.code==='duplicate-content').routes,['/a','/b']);
});
test('legitimate duplicate tracked bytes are informational, not drift',async t=>{
 const f=await fixture(t,[await record('/a','old'),await record('/b','old')]);f.remote.set('/b',state('old'));const r=await f.audit();
 assert.equal(r.status,'clean');assert.equal(r.counts.duplicateGroups,1);
});
test('legacy list is never treated as exhaustive',async t=>{
 const f=await fixture(t);const r=await new RemoteStateReconciler(f.manifests,f.journals,f.transport,{assertQuiescent:async()=>true}).audit();
 assert.equal(r.status,'inconclusive');assert.equal(r.inventoryComplete,false);assert.equal(r.counts.matchedRoutes,1);
});
test('partial inventory still verifies known manifest routes',async t=>{
 const f=await fixture(t);const r=await f.audit({inventory:async()=>({routes:[],complete:false})});
 assert.equal(r.status,'inconclusive');assert.deepEqual(f.reads,['/a']);assert.equal(r.counts.matchedRoutes,1);
});
test('claimed exhaustive list omitting a verified route is inconsistent',async t=>{
 const f=await fixture(t);const r=await f.audit({inventory:async()=>({routes:[],complete:true})});
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('inventory-omission'));
});
test('listed but missing route is stale inventory, not untracked content',async t=>{
 const f=await fixture(t);const r=await f.audit({inventory:async()=>({routes:['/a','/b'],complete:true})});
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('inventory-stale-entry'));assert.equal(r.counts.untrackedRoutes,0);
});
test('failed read is indeterminate and does not fabricate missing content',async t=>{
 const f=await fixture(t);f.remote.set('/a',{ok:false,error:Error('secret token')});const r=await f.audit();
 assert.equal(r.status,'inconclusive');assert.equal(r.counts.missingRoutes,0);assert.ok(codes(r).includes('read-unverified'));assert.ok(!JSON.stringify(r).includes('secret token'));
});
test('missing metadata fails closed',async t=>{
 const f=await fixture(t);f.remote.set('/a',{ok:true,content:bytes('old')});const r=await f.audit();
 assert.equal(r.status,'inconclusive');assert.equal(r.counts.matchedRoutes,0);
});
test('duplicate inventory entries and unsafe URLs are rejected without fetching',async t=>{
 const f=await fixture(t);const r=await f.audit({inventory:async()=>({routes:['/a','/a','//otherhost/path','/%2e%2e/x'],complete:true})});
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('inventory-invalid-route'));assert.ok(codes(r).includes('inventory-duplicate-route'));assert.deepEqual(f.reads,['/a']);
});
test('unknown quiescence means observations only',async t=>{
 const f=await fixture(t);const r=await f.audit({assertQuiescent:async()=>false});
 assert.equal(r.status,'inconclusive');assert.equal(r.quiescenceVerified,false);assert.equal(r.counts.matchedRoutes,1);
});
test('quiescence lost at end prevents clean',async t=>{
 const f=await fixture(t);let n=0;const r=await f.audit({assertQuiescent:async()=>++n===1});
 assert.equal(r.status,'inconclusive');assert.equal(r.quiescenceVerified,false);
});
test('manifest changed during scan invalidates evidence',async t=>{
 const f=await fixture(t);const get=f.transport.get;
 f.transport.get=async route=>{const m=(await f.manifests.load()).manifest;const owner=await f.lock.acquire();await f.manifests.write({...m,updatedAt:'2026-12-22T00:00:00.000Z'},(await f.manifests.load()).revision,owner);await owner.release();return get(route);};
 const r=await f.audit();assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('local-state-changed'));
});
test('invalid manifest cannot produce fabricated untracked findings',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'manifest'),'{}');const r=await f.audit();
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('manifest-invalid'));assert.equal(r.counts.untrackedRoutes,0);
});
test('invalid journal blocks a clean report',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'journal'),'{}');const r=await f.audit();
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('journal-invalid'));
});
test('pending intent observed but never settled by audit',async t=>{
 const f=await fixture(t);const wanted=await record('/a','new');await f.journal([{...wanted,state:'pending',metadataRecorded:true}]);f.remote.set('/a',state('new'));
 const before=await readFile(join(f.dir,'journal'),'utf8');const r=await f.audit();
 assert.equal(r.counts.unresolvedPublications,1);assert.equal(r.findings.find(x=>x.code==='unresolved-publication').observation,'matches-intent');assert.equal(await readFile(join(f.dir,'journal'),'utf8'),before);
});
test('route budget explicitly limits audit',async t=>{
 const f=await fixture(t);f.remote.set('/b',state('new'));const r=await f.audit({maxRoutes:1});
 assert.equal(r.status,'inconclusive');assert.equal(r.counts.attemptedRoutes,1);assert.equal(r.counts.scheduledRoutes,2);assert.ok(codes(r).includes('scan-limit'));
});
test('hung inventory bounded while known routes still inspected',async t=>{
 const f=await fixture(t);const r=await f.audit({inventory:()=>new Promise(()=>{}),timeoutMs:20,maxElapsedMs:1000});
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('inventory-unavailable'));assert.equal(r.counts.matchedRoutes,1);
});
test('hung remote get bounded and reported unverified',async t=>{
 const f=await fixture(t);f.transport.get=()=>new Promise(()=>{});const r=await f.audit({timeoutMs:20,maxElapsedMs:1000});
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('read-unverified'));
});
test('pre-aborted scan performs no remote reads',async t=>{
 const f=await fixture(t);const c=new AbortController();c.abort();const r=await f.audit({},c.signal);
 assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('cancelled'));assert.equal(f.reads.length,0);
});
test('v2 journal prior and current conflict is identified without changing state',async t=>{
 const f=await fixture(t);const desired=await record('/a','new');const prior=await record('/a','different');
 const owner=await f.lock.acquire();
 const entry={...desired,state:'planned',metadataRecorded:true,prior};
 const j={id:'tx',version:2,fence:owner.fence,entries:[entry]};
 await f.journals.write(j,(await f.journals.load()).revision,owner);
 entry.state='pending';await f.journals.write(j,(await f.journals.load()).revision,owner);await owner.release();
 f.remote.set('/a',state('new'));const r=await f.audit();
 assert.ok(codes(r).includes('manifest-conflict'));assert.equal(r.findings.find(x=>x.code==='unresolved-publication').observation,'matches-intent');assert.equal((await f.journals.load()).journal.entries[0].state,'pending');
});
test('journal changes during scan invalidate stable local evidence',async t=>{
 const f=await fixture(t);const get=f.transport.get;
 f.transport.get=async route=>{await f.journal([{...await record('/a','new'),state:'pending',metadataRecorded:true}]);return get(route);};
 const r=await f.audit();assert.equal(r.status,'inconclusive');assert.ok(codes(r).includes('local-state-changed'));
});

test('inventory entry budget counts duplicate and invalid items, never reads beyond limit',async t=>{
 const f=await fixture(t);let accessed=0;const routes=['/a','/a','//invalid','/b'];
 Object.defineProperty(routes,3,{get(){accessed++;return '/b';}});
 const r=await f.audit({maxInventoryEntries:3,inventory:async()=>({routes,complete:true})});
 assert.equal(accessed,0);assert.equal(r.complete,false);assert.equal(r.inventoryComplete,false);
 assert.ok(codes(r).includes('scan-limit'));assert.deepEqual(f.reads,['/a']);
});
test('legacy list does not eagerly map beyond the raw inventory budget',async t=>{
 const f=await fixture(t);let accessed=0;const entries=[{route:'/a'},{route:'/b'}];
 Object.defineProperty(entries,1,{get(){accessed++;return {route:'/b'};}});f.transport.list=async()=>entries;
 const r=await new RemoteStateReconciler(f.manifests,f.journals,f.transport,{assertQuiescent:async()=>true,maxInventoryEntries:1}).audit();
 assert.equal(accessed,0);assert.equal(r.complete,false);assert.ok(codes(r).includes('scan-limit'));
});
test('finding overflow keeps an explicit limit marker and never claims clean',async t=>{
 const f=await fixture(t);const r=await f.audit({maxFindings:1,inventory:async()=>({routes:['/a','/a','//invalid'],complete:true})});
 assert.equal(r.findings.length,1);assert.equal(r.findings[0].code,'scan-limit');assert.equal(r.status,'inconclusive');
});
test('local manifest enumeration exceeds budget without claiming full fingerprint',async t=>{
 const f=await fixture(t,[await record('/a','old'),await record('/b','new')]);f.remote.set('/b',state('new'));
 const r=await f.audit({maxLocalEntries:1,inventory:async()=>({routes:['/a','/b'],complete:true})});
 assert.equal(r.status,'inconclusive');assert.equal(r.manifestFingerprint,null);assert.equal(r.counts.manifestRoutes,1);assert.ok(codes(r).includes('scan-limit'));
});
test('local journal budget counts non-unresolved entries too',async t=>{
 const f=await fixture(t);await f.journal([{...await record('/a','x'),state:'failed'},{...await record('/b','y'),state:'pending',metadataRecorded:true}]);
 const r=await f.audit({maxLocalEntries:1});assert.equal(r.complete,false);assert.ok(codes(r).includes('scan-limit'));
});
test('invalid enumeration and output limits fail before audit',async t=>{
 const f=await fixture(t);for(const option of ['maxInventoryEntries','maxLocalEntries','maxFindings']){
  for(const value of [0,-1,NaN,Infinity,1.5])assert.throws(()=>new RemoteStateReconciler(f.manifests,f.journals,f.transport,{[option]:value}));
 }
});
test('exact inventory and local entry budgets are not treated as truncation',async t=>{
 const f=await fixture(t);const r=await f.audit({maxInventoryEntries:1,maxLocalEntries:1,maxFindings:1});
 assert.equal(r.complete,true);assert.equal(r.status,'clean');assert.equal(r.inventoryComplete,true);assert.deepEqual(r.findings,[]);
});
test('inventory enumeration exception invalidates an initial completeness claim',async t=>{
 const f=await fixture(t);const routes=['/a','/b'];Object.defineProperty(routes,1,{get(){throw Error('broken inventory');}});
 const r=await f.audit({inventory:async()=>({routes,complete:true})});
 assert.equal(r.complete,false);assert.equal(r.inventoryComplete,false);assert.ok(codes(r).includes('inventory-unavailable'));
});
