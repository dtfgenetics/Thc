import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {starts,order} from './atlas-journey-v1.mjs';
test('32 distinct steps, every plate marker mapped, image bytes match credits',()=>{
 const plate=readFileSync(new URL('./atlas-plate-explorer-v1.mjs',import.meta.url),'utf8');
 const ids=[...plate.matchAll(/\{ id: '([^']+)', x:/g)].map(m=>m[1]);
 assert.equal(ids.length,19);
 assert.deepEqual(ids.sort(),Object.keys(starts).sort());
 assert.deepEqual([...order].sort((a,b)=>a-b),Array.from({length:32},(_,i)=>i+1));
 for(const n of Object.values(starts))assert.ok(order.includes(n));
 const slides=JSON.parse(readFileSync(new URL('./atlas-journey-v1.mjs',import.meta.url),'utf8').split('const slides=')[1].split(';\nexport const starts')[0]);
 assert.equal(slides.length,32);
 slides.forEach((s,i)=>{
   assert.equal(+s.number,i+1);
   assert.ok(s.credit && s.lesson && s.explanation);
   const bytes=readFileSync(new URL(s.pic.replace('/atlas/','./'),import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),s.sha256);
 });
});
