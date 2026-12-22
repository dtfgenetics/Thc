import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('active public learning templates link to real beginner sections with distinct names',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'thc-beginner-navigation-'));
 try{
  execFileSync(process.execPath,[fileURLToPath(new URL('../build-public-learning-center-wave3.mjs',import.meta.url))],{cwd:root});
  const page=slug=>readFileSync(path.join(root,'site/public-route-patch/learn',slug,'index.html'),'utf8');
  const start=page('start-here'), guides=page('beginner-guides');
  assert.match(start,/<a class="btn" href="#learning-path">Browse the six steps<\/a>/);
  assert.match(start,/<h2 id="learning-path" tabindex="-1" class="thc-learning-anchor">Explore the six steps<\/h2>/);
  assert.match(guides,/<a class="btn" href="#practical-guides">Browse the six guides<\/a>/);
  assert.match(guides,/<h2 id="practical-guides" tabindex="-1" class="thc-learning-anchor">Explore the six guides<\/h2>/);
  assert.match(guides,/href="\/learn\/start-here\/#step-1">Open step 1: Know the plant stage<\/a>/);
  assert.match(start,/<h3 id="step-1" tabindex="-1" class="thc-learning-anchor">1\. Know the plant stage<\/h3>/);
  const labels=html=>[...html.matchAll(/<article class="card">[\s\S]*?<a href="[^"]+">([^<]+)<\/a><\/article>/g)].map(row=>row[1]);
  for(const html of [start,guides]){
   const names=labels(html);
   assert.equal(names.length,6);
   assert.equal(new Set(names).size,6);
   assert.ok(names.every(name=>name!=='Open resource'));
  }
  assert.match(page('sops'),/>Open resource<\/a>/,'unrelated learning sections should not change');
 }finally{rmSync(root,{recursive:true,force:true});}
});
