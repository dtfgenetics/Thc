import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {SnapshotCatalog,PublishingGuard} from '../dist/index.js';

async function fixture(t,count=0){
 const dir=await mkdtemp(join(tmpdir(),'catalog-bounded-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const catalog=new SnapshotCatalog(dir),hash=await new PublishingGuard().computeManifestFingerprint(null);
 for(let i=0;i<count;i++){
  const id=randomUUID();
  await writeFile(join(dir,id+'.json'),JSON.stringify({version:1,transactionId:id,createdAt:new Date().toISOString(),baseFingerprint:hash,snapshot:null}));
 }
 return {dir,catalog};
}
test('bounded inventory reaches EOF and preserves complete inventory when within limits',async t=>{
 const {catalog}=await fixture(t,3);const result=await catalog.listBounded(3,10);
 assert.equal(result.complete,true);assert.equal(result.scanned,3);assert.equal(result.entries.length,3);
 assert.deepEqual(result.entries.map(e=>e.transactionId).sort(),(await catalog.list()).map(e=>e.transactionId).sort());
});
test('snapshot cap bounds actual entry loads before full enumeration',async t=>{
 const {catalog}=await fixture(t,12);const original=catalog.load.bind(catalog);let reads=0;
 catalog.load=async id=>{reads++;return original(id);};
 const result=await catalog.listBounded(2,10);
 assert.equal(result.complete,false);assert.equal(result.entries.length,2);assert.equal(reads,2);assert.equal(result.scanned,3);
});
test('unrelated directory entries also consume scan budget',async t=>{
 const {catalog,dir}=await fixture(t);
 for(let i=0;i<10;i++)await writeFile(join(dir,`ignored-${i}.tmp`),'');
 const result=await catalog.listBounded(2,4);
 assert.deepEqual(result,{entries:[],complete:false,scanned:4});
});
test('exact scan boundary is incomplete rather than an unproven EOF',async t=>{
 const {catalog}=await fixture(t,2);
 const result=await catalog.listBounded(2,2);assert.equal(result.complete,false);assert.equal(result.scanned,2);
});
test('missing catalog is empty and an already-aborted scan rejects',async t=>{
 const {dir}=await fixture(t);const absent=new SnapshotCatalog(join(dir,'missing'));
 assert.deepEqual(await absent.listBounded(1,2),{entries:[],complete:true,scanned:0});
 const c=new AbortController();c.abort();await assert.rejects(absent.listBounded(1,2,c.signal),{name:'AbortError'});
});
test('invalid limits and nonregular JSON catalog entries fail closed',async t=>{
 const {catalog,dir}=await fixture(t);await assert.rejects(catalog.listBounded(3,2));
 await mkdir(join(dir,randomUUID()+'.json'));await assert.rejects(catalog.listBounded(1,2),/invalid catalog file/);
});
