import test from 'node:test';
import assert from 'node:assert/strict';
import {bufferSize} from '../dist/core/CanvasSurface.js';
test('reject hidden and invalid surfaces',()=>{
 for(const x of [0,-1,NaN,Infinity])assert.equal(bufferSize(x,100,2),null);
});
test('density fallback and cap',()=>{
 assert.deepEqual(bufferSize(100,50,NaN),{width:100,height:50});
 assert.deepEqual(bufferSize(100,50,4),{width:200,height:100});
});
test('enforce area and side limits in both orientations',()=>{
 for(const w of [1,390,1920,8192,100000])for(const h of [1,844,2160,8192,100000]){
 const b=bufferSize(w,h,3);
 assert.ok(b.width<=4096&&b.height<=4096&&b.width*b.height<=4194304);
 }
});
