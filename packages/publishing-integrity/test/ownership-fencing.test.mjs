import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {PublishingLock,AtomicManifestStore,JournalStore,ArtifactStore,SnapshotCatalog,TransactionalCoordinator,CrashRecovery,PublishingGuard} from '../dist/index.js';
const exec=promisify(execFile);
const bytes=s=>new TextEncoder().encode(s);
const payload={hash:'a'.repeat(64),size:1};
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'fencing-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 return {dir,lock:new PublishingLock(dir),manifest:new AtomicManifestStore(join(dir,'manifest')),journal:new JournalStore(join(dir,'journal')),safety:{artifacts:new ArtifactStore(join(dir,'artifacts')),catalog:new SnapshotCatalog(join(dir,'catalog')),assertQuiescent:async()=>true,requireRemoteFencing:true}};
}
async function abandoned(f){
 const url=new URL('../dist/publishing-lock.js',import.meta.url).href;
 await exec(process.execPath,['--input-type=module','-e',`import {PublishingLock} from ${JSON.stringify(url)}; await new PublishingLock(${JSON.stringify(f.dir)}).acquire();`]);
}
function remote(){
 let active=0,writes=0;const data=new Map();let delay;
 return {async activateFence(f){if(f<=active)return false;active=f;return true;},
 async put(){assert.fail('unfenced put must never be called');},
 async putFenced(f,route,content,meta){if(delay)await delay; if(f!==active)return {ok:false,uncertain:false,error:Error('stale fence')};writes++;data.set(route,{content:new Uint8Array(content),metadata:meta.contentType===undefined?{}:{contentType:meta.contentType}});return {ok:true};},
 async get(route){return data.has(route)?{ok:true,...data.get(route)}:{ok:false,notFound:true,error:Error('absent')};},async list(){return [];},
 writes:()=>writes,setDelay:p=>delay=p,data};
}
const make=(f,r,options={})=>new TransactionalCoordinator(f.lock,f.manifest,f.journal,r,{...f.safety,...options},500);
test('monotonic ownership epochs survive reopening and release',async t=>{
 const f=await fixture(t);const a=await f.lock.acquire();assert.equal(a.fence,1);await a.release();
 const b=await new PublishingLock(f.dir).acquire();assert.equal(b.fence,2);assert.equal(await a.verify(),false);await b.release();
});
test('concurrent lock acquisition has exactly one winner',async t=>{
 const f=await fixture(t);const results=await Promise.allSettled(Array.from({length:8},()=>f.lock.acquire()));
 const wins=results.filter(x=>x.status==='fulfilled');assert.equal(wins.length,1);assert.equal(wins[0].value.fence,1);await wins[0].value.release();
});
test('local release waits for protected commit',async t=>{
 const f=await fixture(t);const a=await f.lock.acquire();let unblock;const barrier=new Promise(r=>unblock=r);let entered;
 const start=new Promise(r=>entered=r);const job=a.runExclusive(async()=>{entered();await barrier;assert.equal(await a.verify(),true);});
 await start;let released=false;const release=a.release().then(()=>released=true);
 await new Promise(r=>setImmediate(r));assert.equal(released,false);unblock();await job;await release;assert.equal(await a.verify(),false);
});
test('live owner cannot be recovered',async t=>{
 const f=await fixture(t);const a=await f.lock.acquire();await assert.rejects(f.lock.recoverDeadOwner(async()=>true),/still alive/);assert.equal(await a.verify(),true);await a.release();
});
test('actual dead child owner requires quiescence and retains epoch',async t=>{
 const f=await fixture(t);await abandoned(f);await assert.rejects(f.lock.acquire(),{code:'EEXIST'});
 await assert.rejects(f.lock.recoverDeadOwner(async()=>false),/quiescence/);
 assert.equal(await f.lock.recoverDeadOwner(async()=>true),true);
 const next=await f.lock.acquire();assert.equal(next.fence,2);await next.release();
});
test('concurrent recovery is serialized',async t=>{
 const f=await fixture(t);await abandoned(f);let resume,entered;const ready=new Promise(r=>entered=r);const barrier=new Promise(r=>resume=r);
 const first=f.lock.recoverDeadOwner(async()=>{entered();await barrier;return true;});await ready;
 await assert.rejects(f.lock.recoverDeadOwner(async()=>true),{code:'EEXIST'});resume();assert.equal(await first,true);
});
test('malformed lock never auto recovered',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'publisher.lock'),'invalid');await assert.rejects(f.lock.recoverDeadOwner(async()=>true));assert.equal(await readFile(join(f.dir,'publisher.lock'),'utf8'),'invalid');
});
test('corrupt epoch fails closed',async t=>{
 const f=await fixture(t);await writeFile(join(f.dir,'publisher.epoch'),'broken');await assert.rejects(f.lock.acquire(),/counter/);await assert.rejects(f.lock.acquire(),{code:'EEXIST'});
});
test('fencing-required policy refuses ordinary transport',async t=>{
 const f=await fixture(t);assert.throws(()=>make(f,{put(){},get(){},list(){}}),/fencing required/);
});
test('fenced publication activates durable epoch and sends fenced write',async t=>{
 const f=await fixture(t);const r=remote(),c=make(f,r);
 assert.equal((await c.publish([{route:'/a',content:'old'}])).complete,true);
 assert.equal((await c.publish([{route:'/a',content:'new'}])).complete,true);
 assert.equal(r.writes(),2);assert.equal((await f.journal.load()).journal.fence,2);
 assert.equal((await r.putFenced(1,'/a',bytes('evil'),payload)).ok,false);
 assert.deepEqual(r.data.get('/a').content,bytes('new'));
});
test('delayed old publisher write rejected at mock server mutation',async t=>{
 const r=remote();assert.equal(await r.activateFence(1),true);
 let resume;const barrier=new Promise(r=>resume=r);r.setDelay(barrier);
 const old=r.putFenced(1,'/a',bytes('old'),payload);assert.equal(await r.activateFence(2),true);
 r.setDelay(undefined);assert.equal((await r.putFenced(2,'/a',bytes('new'),payload)).ok,true);
 resume();assert.equal((await old).ok,false);assert.deepEqual(r.data.get('/a').content,bytes('new'));
});
test('remote high-water mark refuses a reset local epoch before writes',async t=>{
 const f=await fixture(t);const r=remote();await r.activateFence(100);
 await assert.rejects(make(f,r).publish([{route:'/a',content:'new'}]),/activation failed/);assert.equal(r.writes(),0);
});
test('v2 journal enforces transitions and immutable write intent',async t=>{
 const f=await fixture(t);const owner=await f.lock.acquire();
 const e={route:'/a',...payload,state:'planned',metadataRecorded:true,prior:null};
 const j={id:'tx',version:2,fence:owner.fence,entries:[e]};
 const rev=async()=>(await f.journal.load()).revision;
 await f.journal.write(j,await rev(),owner);
 await assert.rejects(f.journal.write({...j,entries:[{...e,state:'confirmed'}]},await rev(),owner),/transition/);
 await f.journal.write({...j,entries:[{...e,state:'pending'}]},await rev(),owner);
 await assert.rejects(f.journal.write({...j,entries:[{...e,state:'pending',hash:'b'.repeat(64)}]},await rev(),owner),/transition/);
 await assert.rejects(f.journal.write({...j,id:'other'},await rev(),owner),/unresolved/);
 await assert.rejects(f.journal.settle('tx',[],null,await rev(),owner),/manifest evidence/);
 await owner.release();
});
test('recovery refuses manifest conflict even when remote matches intent',async t=>{
 const f=await fixture(t);const r=remote();const owner=await f.lock.acquire();
 const guard=new PublishingGuard();const old={hash:await guard.hash('old'),size:3};const wanted={hash:await guard.hash('new'),size:3};
 const other={route:'/a',hash:await guard.hash('else'),size:4,publishedAt:new Date().toISOString()};
 const j={id:'tx',version:2,fence:owner.fence,entries:[{route:'/a',...wanted,metadataRecorded:true,prior:old,state:'planned'}]};
 await f.journal.write(j,(await f.journal.load()).revision,owner);
 j.entries[0].state='pending';await f.journal.write(j,(await f.journal.load()).revision,owner);
 await f.manifest.write({version:1,updatedAt:new Date().toISOString(),entries:{'/a':other}},(await f.manifest.load()).revision,owner);
 await owner.release();await r.activateFence(1);await r.putFenced(1,'/a',bytes('new'),wanted);
 assert.deepEqual(await new CrashRecovery(f.lock,f.manifest,f.journal,r,100).recover({assertQuiescent:async()=>true}),{recovered:0,blocked:true});
 assert.deepEqual((await f.manifest.load()).manifest.entries['/a'],other);
});
test('ownership loss before dispatch prevents remote mutation',async t=>{
 const f=await fixture(t);const r=remote();const original=r.get;
 r.get=async function(route){await writeFile(join(f.dir,'publisher.lock'),'external replacement');return original.call(this,route);};
 await assert.rejects(make(f,r).publish([{route:'/a',content:'new'}]),e=>e instanceof AggregateError&&/ownership/.test(String(e.errors[0])));
 assert.equal(r.writes(),0);assert.equal((await f.manifest.load()).manifest,null);
});
test('hung dead-owner quiescence assertion leaves stale lock intact',async t=>{
 const f=await fixture(t);await abandoned(f);const old=await readFile(join(f.dir,'publisher.lock'),'utf8');
 await assert.rejects(f.lock.recoverDeadOwner(()=>new Promise(()=>{}),20),/quiescence/);
 assert.equal(await readFile(join(f.dir,'publisher.lock'),'utf8'),old);
});


test('no-op publish verifies existing content without activating a remote fence',async t=>{
 const f=await fixture(t),r=remote();let activations=0;
 const original=r.activateFence.bind(r);
 r.activateFence=async(...args)=>{activations++;return original(...args);};
 const c=make(f,r);
 const first=await c.publish([{route:'/a',content:'same'}]);
 assert.equal(first.published,1);assert.equal(first.complete,true);assert.equal(activations,1);
 const second=await c.publish([{route:'/a',content:'same'}]);
 assert.equal(second.skipped,1);assert.equal(second.complete,true);assert.equal(activations,1);assert.equal(r.writes(),1);
 r.data.set('/a',{content:bytes('changed externally'),metadata:{}});
 await assert.rejects(c.publish([{route:'/a',content:'same'}]),/remote drift/);
 assert.equal(activations,1);assert.equal(r.writes(),1);
});
