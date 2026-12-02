#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {normalizeMisconception,migrate} from './normalize-encyclopedia-misconceptions.mjs';

const before='All wet media are equally oxygenated. Pore connectivity can influence oxygen supply independently of water content.';
const after='All wet media are equally oxygenated: Pore connectivity can influence oxygen supply independently of water content.';
assert.deepEqual(normalizeMisconception(before),{value:after,status:'candidate'});
assert.deepEqual(normalizeMisconception(after),{value:after,status:'unchanged'});
const ratioPair='THC:CBD ratio equals potency: Ratio omits absolute concentration and total flower yield.';
assert.deepEqual(normalizeMisconception(ratioPair),{value:ratioPair,status:'unchanged'});
assert.equal(normalizeMisconception('THC:CBD ratio always proves the absolute concentration.').status,'review');
const ratioSentences='THC:CBD ratio proves absolute potency. Ratio alone cannot establish either absolute concentration or total yield.';
assert.deepEqual(normalizeMisconception(ratioSentences),{
  value:'THC:CBD ratio proves absolute potency: Ratio alone cannot establish either absolute concentration or total yield.',
  status:'candidate'
});
const correctionNoun='Damaged leaves should become perfect after correction: Necrosis is irreversible and recovery is better judged by new growth and halted spread.';
assert.deepEqual(normalizeMisconception(correctionNoun),{value:correctionNoun,status:'unchanged'});
for(const value of ['All wet media are equally oxygenated.','All wet media are equally oxygenated. See the lesson evidence and context.','All wet media are equally oxygenated. Correction: Oxygen may vary.','A short claim. It can matter.',{claim:'claim',correction:'correction'}]){
  assert.equal(normalizeMisconception(value).status,'review');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'thc-copy-migration-'));
try{
  const dir=path.join(root,'content/encyclopedia/volume-01/lessons');
  fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,'thc-enc-001.json');
  const lesson={id:'THC-ENC-001',misconceptions:[before,'An unsupported claim remains unchanged.'],objective:'Preserve unrelated fields'};
  const original=JSON.stringify(lesson);
  fs.writeFileSync(file,original);
  const dry=migrate(root);
  assert.equal(dry.candidates.length,1);
  assert.equal(dry.review.length,1);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.throws(()=>migrate(root,{write:true,approved:[{...dry.candidates[0],before:'stale'}]}),/Stale/);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.throws(()=>migrate(root,{write:true,approved:[dry.candidates[0],dry.candidates[0]]}),/Duplicate approval/);
  assert.throws(()=>migrate(root,{write:true,approved:[{...dry.candidates[0],index:-1}]}),/Invalid approval/);
  assert.throws(()=>migrate(root,{write:true,approved:[null]}),/Invalid approval/);
  assert.throws(()=>migrate(root,{write:true,approved:{}}),/must be an array/);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.equal(migrate(root,{write:true,approved:dry.candidates}).written,1);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{...lesson,misconceptions:[after,lesson.misconceptions[1]]});
  assert.equal(migrate(root).candidates.length,0);
  assert.equal(migrate(root,{write:true}).written,0);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('Misconception migration regression PASS');
