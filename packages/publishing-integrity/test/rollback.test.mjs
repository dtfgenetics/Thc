import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ArtifactStore,RollbackSnapshots,RollbackBlockedError,PublishingGuard} from '../dist/index.js';
const bytes=s=>new TextEncoder().encode(s);
const clock='2026-12-20T00:00:00.000Z';
const manifest=(...records)=>({version:1,updatedAt:clock,entries:Object.fromEntries(records.map(r=>[r.route,r]))});
async function setup(t,limit){
 const dir=await mkdtemp(join(tmpdir(),'rollback-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const artifacts=new ArtifactStore(dir,limit),snapshots=new RollbackSnapshots(artifacts);
 const record=async(route,content,contentType)=>({route,...await artifacts.put(bytes(content)),publishedAt:clock,...(contentType===undefined?{}:{contentType})});
 return {dir,artifacts,snapshots,record};
}
test('stores immutable objects, deduplicates concurrent puts and supports empty content',async t=>{
 const {artifacts,dir}=await setup(t);
 const input=bytes('hello');
 const refs=await Promise.all([artifacts.put(input),artifacts.put(input)]);
 input[0]=0;assert.deepEqual(refs[0],refs[1]);
 const a=await artifacts.get(refs[0]);a[0]=0;
 assert.deepEqual(await artifacts.get(refs[0]),bytes('hello'));
 assert.equal((await readdir(dir)).length,1);
 const empty=await artifacts.put(bytes(''));assert.equal((await artifacts.get(empty)).length,0);
});
test('rejects unsafe references, expected mismatch and oversized data',async t=>{
 const {artifacts}=await setup(t,3);
 await assert.rejects(artifacts.put(bytes('long')),/oversized/);
 await assert.rejects(artifacts.get({hash:'../outside',size:0}),/invalid/);
 await assert.rejects(artifacts.put(bytes('a'),{hash:'0'.repeat(64),size:1}),/expected/);
 await assert.rejects(artifacts.get({hash:'0'.repeat(64),size:4}),/limit/);
});
test('refuses corrupted existing bytes without overwriting them',async t=>{
 const {artifacts,dir}=await setup(t);
 const ref=await artifacts.put(bytes('good'));
 await writeFile(join(dir,ref.hash),'evil');
 await assert.rejects(artifacts.get(ref),/integrity/);
 await assert.rejects(artifacts.put(bytes('good')),/integrity/);
});
test('rejects symlinks rather than reading another file',async t=>{
 const {artifacts,dir}=await setup(t);
 const ref=await artifacts.put(bytes('a'));
 await rm(join(dir,ref.hash));await writeFile(join(dir,'other'),'a');
 await symlink(join(dir,'other'),join(dir,ref.hash));
 await assert.rejects(artifacts.get(ref));
});
test('snapshot refuses missing historical content',async t=>{
 const {record,snapshots,dir}=await setup(t);
 const old=await record('/a','a');await rm(join(dir,old.hash));
 await assert.rejects(snapshots.save(manifest(old)),{code:'ENOENT'});
});
test('snapshot rejects invalid manifest',async t=>{
 const {snapshots}=await setup(t);
 await assert.rejects(snapshots.save({version:1,updatedAt:'bad',entries:{}}),/invalid rollback/);
});
test('snapshot roundtrip and rollback preflight restore old bytes without mutation',async t=>{
 const {record,snapshots}=await setup(t);
 const old=await record('/a','old','text/plain'),current=await record('/a','new','text/plain'),same=await record('/b','same');
 const prior=manifest(old,same),live=manifest(current,same);
 const ref=await snapshots.save(prior);
 assert.deepEqual(await snapshots.load(ref),prior);
 const plan=await snapshots.plan(ref,live);
 assert.equal(plan.currentFingerprint,await new PublishingGuard().computeManifestFingerprint(live));
 assert.deepEqual(plan.unchangedRoutes,['/b']);
 assert.equal(plan.candidates[0].route,'/a');
 assert.equal(plan.candidates[0].contentType,'text/plain');
 const copy=plan.candidates[0].content;copy[0]=0;
 assert.deepEqual(plan.candidates[0].content,bytes('old'));
 assert.deepEqual(live,manifest(current,same));
});
test('new routes block the whole rollback rather than silently leaving them live',async t=>{
 const {record,snapshots}=await setup(t);
 const old=await record('/a','old'),added=await record('/b','new');
 const ref=await snapshots.save(manifest(old));
 await assert.rejects(snapshots.plan(ref,manifest(old,added)),e=>e instanceof RollbackBlockedError&&e.routes[0]==='/b');
});
test('corrupt even unchanged snapshot object blocks rollback preflight',async t=>{
 const {record,snapshots,dir}=await setup(t);
 const old=await record('/a','old'),ref=await snapshots.save(manifest(old));
 await writeFile(join(dir,old.hash),'bad');
 await assert.rejects(snapshots.plan(ref,manifest(old)),/integrity/);
});
test('metadata-only differences are included as candidates',async t=>{
 const {record,snapshots}=await setup(t);
 const old=await record('/a','same','text/html');
 const ref=await snapshots.save(manifest(old));
 const plan=await snapshots.plan(ref,manifest({...old,contentType:'text/plain'}));
 assert.equal(plan.candidates.length,1);assert.equal(plan.candidates[0].contentType,'text/html');
});
test('snapshot envelope cannot be replaced with ordinary artifact',async t=>{
 const {artifacts,snapshots}=await setup(t);
 const ref=await artifacts.put(bytes(JSON.stringify(manifest())));
 await assert.rejects(snapshots.load(ref),/invalid rollback snapshot/);
});
test('missing current route can be restored, with no unsupported deletions',async t=>{
 const {record,snapshots}=await setup(t);
 const old=await record('/a','old');const ref=await snapshots.save(manifest(old));
 const result=await snapshots.plan(ref,manifest());
 assert.equal(result.candidates.length,1);
 assert.deepEqual(result.candidates[0].content,bytes('old'));
});
