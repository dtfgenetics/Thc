import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { verifyEmblemSet } from '../content/verify-emblems.mjs';
const roster=JSON.parse(readFileSync(new URL('../../../docs/genetic-wars/card-roster.json',import.meta.url)));
function setup(){
 const files=new Map();const types=roster.types.map(t=>{const bytes=Buffer.from('fixture '+t.id);files.set(t.asset,bytes);return {...t,sha256:createHash('sha256').update(bytes).digest('hex')};});
 return { types, files, read: path=>files.get(path) };
}
test('certifies the complete exact approved set without modifying bytes',()=>{
 const {types,read}=setup();
 assert.deepEqual(verifyEmblemSet(types,read).map(r=>r.id),types.map(t=>t.id));
});
test('missing, renamed, or changed content fails closed',()=>{
 const {types,files,read}=setup();
 files.delete(types[0].asset);
 assert.throws(()=>verifyEmblemSet(types,read),/missing/i);
 files.set(types[0].asset,Buffer.from('changed'));
 assert.throws(()=>verifyEmblemSet(types,read),/digest/i);
});
test('rejects unsafe paths, repeated slots and incomplete sets before reading',()=>{
 const {types}=setup();
 const never=()=>assert.fail('must validate registry before reading');
 assert.throws(()=>verifyEmblemSet(types.slice(1),never),/seven/i);
 assert.throws(()=>verifyEmblemSet(types.map((v,i)=>i===3?types[0]:v),never),/slot/i);
 assert.throws(()=>verifyEmblemSet(types.map((v,i)=>i===3?{...v,asset:'../gas.png'}:v),never),/path/i);
});
