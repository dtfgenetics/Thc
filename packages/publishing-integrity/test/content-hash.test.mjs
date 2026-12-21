import {test} from 'node:test';import assert from 'node:assert/strict';import {PublishingGuard,validateManifest} from '../dist/index.js';
const g=new PublishingGuard();const date='2026-01-01T00:00:00.000Z';const receipt=d=>({route:d.route,hash:d.hash,size:d.size,confirmedAt:date,verificationMethod:'test-readback'});
test('known SHA256',async()=>assert.equal(await g.hash('hello'),'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'));
test('all inputs snapshotted before await; returned bytes isolated',async()=>{const b=new Uint8Array([1]);const pending=g.plan([{route:'/a',content:'a'},{route:'/b',content:b}],null);b[0]=9;const p=await pending;const d=p.decisions[1];d.bytes()[0]=8;assert.equal(d.bytes()[0],1);});
test('duplicates rejected',async()=>assert.rejects(g.plan([{route:'/a',content:'a'},{route:'/a',content:'b'}],null)));
test('partial receipts only commit confirmed routes',async()=>{const p=await g.plan([{route:'/a',content:'a'},{route:'/b',content:'b'}],null);const m=await g.apply(p,[receipt(p.decisions[0])],null);assert.deepEqual(Object.keys(m.entries),['/a']);assert.ok(validateManifest(m));});
test('bad receipt rejected',async()=>{const p=await g.plan([{route:'/a',content:'a'}],null);await assert.rejects(g.apply(p,[{...receipt(p.decisions[0]),size:9}],null));});
test('stale manifest rejected',async()=>{const p=await g.plan([],null);await assert.rejects(g.apply(p,[],{version:1,updatedAt:date,entries:{}}));});
test('unchanged skips and no-op preserves timestamp',async()=>{const p=await g.plan([{route:'/a',content:'a'}],null);const m=await g.apply(p,[receipt(p.decisions[0])],null);const q=await g.plan([{route:'/a',content:'a'}],m);assert.equal(q.decisions[0].action,'skip');assert.equal((await g.apply(q,[],m)).updatedAt,m.updatedAt);});
test('malformed manifest rejected',async()=>assert.rejects(g.plan([],{version:1,updatedAt:'bad',entries:{}})));
test('forged plan rejected',async()=>{const p=await g.plan([],null);await assert.rejects(g.apply({...p},[],null));});


test('manifest and candidate routes reject ambiguous and oversized forms',async()=>{
 for(const route of ['/a//b','/a%2Fb','/'+ 'a'.repeat(2048)]){
  assert.equal(validateManifest({version:1,updatedAt:date,entries:{[route]:{route,hash:'a'.repeat(64),size:1,publishedAt:date}}}),false);
  await assert.rejects(g.plan([{route,content:'a'}],null));
 }
});
