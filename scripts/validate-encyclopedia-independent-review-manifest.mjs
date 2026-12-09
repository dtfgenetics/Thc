#!/usr/bin/env node
import fs from 'node:fs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';
import { projectVisualReviews } from './lib/encyclopedia-visual-review-projection.mjs';

const file='data/encyclopedia-independent-review-manifest.json';
if(!fs.existsSync(file)){
  console.error('Missing '+file);
  process.exit(1);
}
const data=JSON.parse(fs.readFileSync(file,'utf8'));
const registryState=loadEncyclopediaRegistry(process.cwd());
const rows=Array.isArray(data.lessons)?data.lessons:[];
const errors=[];

const visualLedgerFile='data/encyclopedia-visual-review-ledger.json';
const visualLedger=fs.existsSync(visualLedgerFile)
  ? JSON.parse(fs.readFileSync(visualLedgerFile,'utf8'))
  : {lessons:[]};
const visualLedgerById=projectVisualReviews(visualLedger,new Set(registryState.entries.map(entry=>entry.id)));

const sameJson=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
const hasReviewerEvidence=task=>
  task?.reviewerDecision!=null||
  task?.reviewerId!=null||
  task?.reviewedAt!=null||
  task?.reviewNotes!=null||
  task?.reviewerName!=null||
  task?.reviewChecks!=null;

if(rows.length!==registryState.totalCount) errors.push(`Expected ${registryState.totalCount} review rows; found ${rows.length}`);
if(new Set(rows.map(x=>x.lessonId)).size!==rows.length) errors.push('Review rows must have unique lesson IDs.');

for(let i=0;i<rows.length;i++){
  const row=rows[i];
  const expected=registryState.entries[i]?.id;
  if(row.lessonId!==expected) errors.push('Row '+(i+1)+' expected '+expected+'; found '+(row.lessonId||'(missing)'));

  for(const [name,task] of Object.entries(row.reviewTasks||{})){
    if(name!=='teachingVisual'){
      if(hasReviewerEvidence(task)){
        errors.push(row.lessonId+': generated '+name+' task must not synthesize reviewer evidence or decisions.');
      }
      continue;
    }

    if(hasReviewerEvidence(task))errors.push(row.lessonId+': lesson-level visual approval is prohibited.');
    const expectedReviews=visualLedgerById.get(row.lessonId)||{};
    const actualReviews=task.visualReviews||{};
    if(!sameJson(Object.keys(actualReviews).sort(),Object.keys(expectedReviews).sort()))errors.push(row.lessonId+': exact visual-review identities differ from ledger.');
    for(const key of Object.keys(expectedReviews))if(!sameJson(actualReviews[key],expectedReviews[key]))errors.push(key+': projected review differs from ledger.');
  }

  if(row.reviewTasks?.assessmentRationales?.required!==true) errors.push(row.lessonId+': rationale independent review must remain required.');
  if(row.reviewTasks?.teachingVisual?.required!==true) errors.push(row.lessonId+': visual review must remain required.');
  if(row.reviewTasks?.claimEvidence?.required!==true) errors.push(row.lessonId+': claim-evidence review must remain required.');
}

const summary=data.summary||{};
const importedVisualDecisions=rows.reduce((sum,x)=>sum+Object.keys(x.reviewTasks?.teachingVisual?.visualReviews||{}).length,0);
const importedVisualApprovals=rows.reduce((sum,x)=>sum+Object.values(x.reviewTasks?.teachingVisual?.visualReviews||{}).filter(v=>v.decision==='approved').length,0);
const ledgerDecisions=[...visualLedgerById.values()].flatMap(Object.values).length;
const ledgerApprovals=[...visualLedgerById.values()].flatMap(Object.values).filter(x=>x.decision==='approved').length;

if(Number(summary.generatedReviewerDecisions)!==0) errors.push('Generated reviewer decision count must remain zero.');
if(Number(summary.lessonCount)!==rows.length) errors.push('Summary lessonCount mismatch.');
if(Number(summary.evidenceMapped)!==rows.filter(x=>x.reviewTasks?.claimEvidence?.mapped).length) errors.push('Summary evidenceMapped mismatch.');
if(Number(summary.visualCandidatesPresent)!==rows.filter(x=>Number(x.reviewTasks?.teachingVisual?.candidateCount||0)>0).length) errors.push('Summary visualCandidatesPresent mismatch.');
if(Number(summary.importedVisualReviewerDecisions||0)!==importedVisualDecisions) errors.push('Summary importedVisualReviewerDecisions mismatch.');
if(Number(summary.importedVisualApprovals||0)!==importedVisualApprovals) errors.push('Summary importedVisualApprovals mismatch.');
if(importedVisualDecisions!==ledgerDecisions) errors.push('Projected visual reviewer decision count does not match validated visual-review ledger.');
if(importedVisualApprovals!==ledgerApprovals) errors.push('Projected visual approval count does not match validated visual-review ledger.');

if(errors.length){
  console.error('Independent-review manifest validation failed with '+errors.length+' issue(s):');
  for(const error of errors.slice(0,160)) console.error(' - '+error);
  process.exit(1);
}
console.log(`Independent-review manifest PASS: ${registryState.totalCount} lessons enumerated; generated reviewer decisions remain zero and imported visual decisions match the validated ledger.`);
