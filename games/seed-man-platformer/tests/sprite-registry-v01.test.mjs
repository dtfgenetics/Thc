import test from 'node:test';
import assert from 'node:assert/strict';
import {validateManifest,createSpriteRegistry,drawSprite} from '../runtime/sprite-registry-v01.mjs';
const entity={id:'aphid',type:'ground',texture:'enemies/aphid.png',pivot:{x:.5,y:.85},renderScale:1,collisionBox:{x:0,y:0,width:20,height:20}};
const manifest={schemaVersion:1,entities:[entity]};
test('validates manifest and rejects duplicate IDs, unsafe paths and incorrect pivots',()=>{
 assert.equal(validateManifest(manifest),manifest);
 for(const entities of [[entity,entity],[{...entity,texture:'../bad.png'}],[{...entity,pivot:{x:.5,y:.5}}]]) assert.throws(()=>validateManifest({schemaVersion:1,entities}));
});
test('loads once and isolates records',async()=>{
 let calls=0;const r=createSpriteRegistry(manifest,{baseURL:'https://example.test/assets/',loadImage:async url=>{calls++;return url;}});
 const e=r.get('aphid');e.pivot.y=0;
 assert.equal(r.get('aphid').pivot.y,.85);
 assert.equal(await r.load('aphid'),'https://example.test/assets/enemies/aphid.png');
 await r.load('aphid');assert.equal(calls,1);
 await assert.rejects(r.load('missing'));
});
test('failed loads can retry',async()=>{
 let calls=0;const r=createSpriteRegistry(manifest,{baseURL:'https://example.test/assets/',loadImage:()=>{if(++calls===1)throw Error('failed');return 'ok';}});
 await assert.rejects(r.load('aphid'));assert.equal(await r.load('aphid'),'ok');
});
test('draw uses pivot and restores context',()=>{
 const calls=[];const ctx=Object.fromEntries(['save','restore','translate','scale','drawImage'].map(k=>[k,(...args)=>calls.push([k,...args])]));
 drawSprite(ctx,'image',entity,{x:10,y:20,width:40,height:100,facing:-1});
 assert.deepEqual(calls,[['save'],['translate',10,20],['scale',-1,1],['drawImage','image',-20,-85,40,100],['restore']]);
});
