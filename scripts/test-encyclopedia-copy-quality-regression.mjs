#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script=fileURLToPath(new URL('./validate-encyclopedia-copy-quality.mjs',import.meta.url));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'thc-encyclopedia-copy-'));
const lessonDir=path.join(temp,'content','encyclopedia','volume-03','lessons');
fs.mkdirSync(lessonDir,{recursive:true});
const file=path.join(lessonDir,'thc-enc-043.json');

const good={
  id:'THC-ENC-043',
  objective:'Understand root oxygen demand and inspect supporting environmental evidence.',
  coreScience:['Respiration requires sufficient oxygen for ongoing root metabolic function.'],
  cultivationRelevance:['Evaluate root-zone aeration and drainage before assuming a fertilizer problem.'],
  measureAndRecord:['Record substrate moisture, duration of saturation, and changes in root conditions.'],
  misconceptions:['All wet media are equally oxygenated: pore structure and renewal rates matter.'],
  evidenceLimits:['One irrigation observation alone cannot establish cause or generalize to other crops.'],
  sourceNotes:['Loreti E, Perata P. The Many Facets of Hypoxia in Plants. 2020. doi:10.3390/plants9060745.']
};
const run=()=>{
  const result=spawnSync(process.execPath,[script,'--json-report',path.join(temp,'report.json')],{cwd:temp,encoding:'utf8'});
  return {code:result.status,report:JSON.parse(fs.readFileSync(path.join(temp,'report.json'),'utf8'))};
};
try{
  fs.writeFileSync(file,JSON.stringify(good));
  let result=run();
  assert.equal(result.code,0,'clean claim/correction pair must pass');
  assert.equal(result.report.findingCount,0);

  // Real canonical lessons encode scientific ratios within the claim. Those
  // colons are not the whitespace-delimited claim/correction boundary.
  for(const entry of [
    'R:FR predicts the whole response: Absolute photon dose, spectral bands, timing, background light, genotype, and stage also matter.',
    'A 3:1-looking family proves one gene: Several mechanisms and small samples can mimic the same pattern.',
    'THC:CBD ratio equals potency: Ratio omits absolute concentration and total flower yield.',
    'Damaged leaves should become perfect after correction: Necrosis is irreversible and recovery is better judged by new growth and halted spread.'
  ]){
    fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[entry]}));
    result=run();
    assert.equal(result.code,0,`valid source pair must pass: ${entry}`);
  }

  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'THC:CBD ratio alone always proves the absolute concentration of each compound.'
  ]}));
  result=run();
  assert.equal(result.code,1,'an uncorrected ratio claim remains invalid');
  assert.match(result.report.findings.map(f=>f.message).join(' '),/missing a claim\/correction separator/);

  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'All wet media are equally oxygenated: Pore structures differ. correction: A second joined correction remains invalid.'
  ]}));
  result=run();
  assert.equal(result.code,1,'sentence-boundary labels are rejected regardless of capitalization');
  assert.match(result.report.findings.map(f=>f.message).join(' '),/embedded claim\/correction label/);

  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'Roots need no oxygen: Roots respire.Correction: This is a second accidental correction joined to the entry.'
  ]}));
  result=run();
  assert.equal(result.code,1);
  assert.match(result.report.findings.map(f=>f.message).join(' '),/embedded claim\/correction label/);

  // A whitespace-separated extra correction must fail too (regression for
  // regex literals accidentally matching backslash-s instead of whitespace).
  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'All wet media are oxygenated: pore structures differ. Correction: A second accidentally joined correction.'
  ]}));
  result=run();
  assert.equal(result.code,1);
  assert.match(result.report.findings.map(f=>f.message).join(' '),/embedded claim\/correction label/);

  // No punctuation at the boundary also indicates two joined segments.
  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'Roots respire continuously Correction: Oxygen availability still matters.'
  ]}));
  result=run();
  assert.equal(result.code,1);
  assert.match(result.report.findings.map(f=>f.message).join(' '),/embedded claim\/correction label/);

  fs.writeFileSync(file,JSON.stringify({...good,sourceNotes:['Paper. 2020. Open sourcee']}));
  result=run();
  assert.equal(result.code,1);
  assert.match(result.report.findings.map(f=>f.message).join(' '),/malformed source-note label/);

  // An unsupported misconception must never pass merely because it is long.
  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'Every visible trait of a clone is automatically identical across all environments.'
  ]}));
  result=run();
  assert.equal(result.code,1);
  assert.match(result.report.findings.map(f=>f.message).join(' '),/missing a claim\/correction separator/);

  // A claim and correction must be distinct; duplicated claims are rejected.
  fs.writeFileSync(file,JSON.stringify({...good,misconceptions:[
    'All wet media are equally oxygenated: Pore connectivity and gas renewal affect root oxygen supply.',
    'All wet media are equally oxygenated: Dissolved oxygen and gas-filled pore space describe different properties.'
  ]}));
  result=run();
  assert.equal(result.code,1);
  assert.match(result.report.findings.map(f=>f.message).join(' '),/repeated misconception claim/);

  console.log('Encyclopedia copy-quality regression PASS: clean, concatenated, malformed source note.');
}finally{
  fs.rmSync(temp,{recursive:true,force:true});
}
