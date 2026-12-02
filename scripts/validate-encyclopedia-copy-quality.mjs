#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {splitMisconceptionPair,hasEmbeddedMisconceptionLabel} from './lib/encyclopedia-copy-pair.mjs';

const root=process.cwd();
const enc=path.join(root,'content','encyclopedia');
const failures=[];
const banned=[
  'A label, generation name, or single phenotype does not establish genetic value by itself',
  'The claim should not be generalized beyond the tested population, parents, environments, and measurement methods without additional validation',
  'State the evidence supporting advancement, note uncertainty and correlated tradeoffs',
  'Correction: See the lesson evidence and context'
];
const fields=['objective','coreScience','cultivationRelevance','measureAndRecord','misconceptions','evidenceLimits'];
const text=v=>{
  if(Array.isArray(v)) return v.map(text).join(' ');
  if(v&&typeof v==='object') return Object.values(v).map(text).join(' ');
  return String(v??'');
};

for(let part=1;part<=21;part++){
  const dir=path.join(enc,`volume-${String(part).padStart(2,'0')}`,'lessons');
  if(!fs.existsSync(dir)) continue;
  for(const name of fs.readdirSync(dir).filter(x=>/^thc-enc-\d{3}\.json$/.test(x)).sort()){
    const file=path.join(dir,name);
    const lesson=JSON.parse(fs.readFileSync(file,'utf8'));
    const body=fields.map(f=>text(lesson[f])).join(' ');
    for(const phrase of banned){
      if(body.includes(phrase)) failures.push(`${lesson.id}: banned generic copy: "${phrase}"`);
    }
    if(/\.{2,}(?=\s|["'])/.test(body)) failures.push(`${lesson.id}: repeated period punctuation found`);
    const sourceNotes=text(lesson.sourceNotes);
    if(/\b(?:Open|ppen) sourc(?:\b|ee\b)|\bsourcee\b|\babstracte\b/i.test(sourceNotes)){
      failures.push(`${lesson.id}: malformed source-note label`);
    }
    // Reject duplicate or incomplete misconception pairs before publication.
    // Preserve the original wording: scientific corrections must be reviewed,
    // not generated automatically by this validator.
    const misconceptionRows=Array.isArray(lesson.misconceptions)?lesson.misconceptions:[];
    const seenPairs=new Set();
    for(const entry of misconceptionRows){
      const value=text(entry).trim();
      const pair=splitMisconceptionPair(value);
      if(!pair || !pair.claim || !pair.correction){
        failures.push(`${lesson.id}: misconception missing a claim/correction separator`);
        continue;
      }
      const {claim,correction}=pair;
      if(claim.length<12 || correction.length<25){
        failures.push(`${lesson.id}: misconception claim or correction is too short for a useful teaching pair`);
      }
      const fingerprint=claim.toLocaleLowerCase('en-US').replace(/[^a-z0-9]+/g,' ').trim();
      if(seenPairs.has(fingerprint)){
        failures.push(`${lesson.id}: repeated misconception claim: "${claim.slice(0,80)}"`);
      }
      seenPairs.add(fingerprint);
      if(/^(?:see|refer to|consult|review) (?:the )?(?:lesson|evidence|context)\b/i.test(correction)){
        failures.push(`${lesson.id}: misconception correction does not explain the scientific distinction`);
      }
    }
    // Each misconception is a single claim/correction pair. A second embedded
    // label often means two pairs were accidentally concatenated by a pipeline.
    // Check individual entries rather than the joined lesson body so adjacent
    // legitimate entries cannot be mistaken for a corruption.
    for(const entry of Array.isArray(lesson.misconceptions)?lesson.misconceptions:[]){
      const value=text(entry);
      if(hasEmbeddedMisconceptionLabel(value)){
        failures.push(`${lesson.id}: misconception entry contains an embedded claim/correction label`);
      }
      if(/\S(?:Claim|Correction|Misconception)\s*:/i.test(value)){
        failures.push(`${lesson.id}: misconception entry has a missing separator before a label`);
      }
    }
    for(const field of ['measureAndRecord','misconceptions','evidenceLimits']){
      const rows=Array.isArray(lesson[field])?lesson[field]:[];
      if(rows.some(x=>text(x).trim().length<35)) failures.push(`${lesson.id}: ${field} contains a thin entry`);
    }
  }
}

// Optional full report for triage; preserve existing stderr and exit-code behavior.
const reportArg=process.argv.indexOf('--json-report');
if(reportArg>=0){
  const destination=process.argv[reportArg+1];
  if(!destination || destination.startsWith('--')){
    console.error('--json-report requires an output path');
    process.exit(2);
  }
  const report={schemaVersion:1,passed:failures.length===0,findingCount:failures.length,findings:failures.map(message=>({lessonId:message.split(':',1)[0],message}))};
  fs.mkdirSync(path.dirname(path.resolve(destination)),{recursive:true});
  fs.writeFileSync(path.resolve(destination),JSON.stringify(report,null,2)+'\n');
}

if(failures.length){
  console.error(`Encyclopedia copy-quality validation failed with ${failures.length} finding(s):`);
  failures.slice(0,200).forEach(x=>console.error(' - '+x));
  if(failures.length>200) console.error(` - ...and ${failures.length-200} more`);
  process.exit(1);
}
console.log('Encyclopedia copy-quality PASS: no banned boilerplate, doubled periods, or thin critical entries found.');
