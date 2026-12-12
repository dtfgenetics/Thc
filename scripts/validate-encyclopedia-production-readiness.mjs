#!/usr/bin/env node
import fs from 'node:fs';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';
import { readinessErrors, queueErrors } from './lib/encyclopedia-readiness-integrity.mjs';

const file='data/encyclopedia-production-readiness.json';
if(!fs.existsSync(file)){
  console.error('Missing '+file);
  process.exit(1);
}
const data=JSON.parse(fs.readFileSync(file,'utf8'));
const registryState=loadEncyclopediaRegistry(process.cwd());
const rows=Array.isArray(data.lessons)?data.lessons:[];
const errors=[];
const queue=Array.isArray(data.workQueue)?data.workQueue:[];

if(rows.length!==registryState.totalCount) errors.push(`Expected ${registryState.totalCount} lessons; found ${rows.length}`);
const seen=new Set();
for(let i=0;i<rows.length;i++){
  const row=rows[i];
  if(!row || typeof row!=='object'){errors.push('Invalid readiness row at '+(i+1));continue;}
  const expected=registryState.entries[i]?.id;
  if(row.id!==expected) errors.push('Row '+(i+1)+' expected '+expected+'; found '+(row.id||'(missing)'));
  if(seen.has(row.id)) errors.push('Duplicate lesson '+row.id);
  seen.add(row.id);
  if(row.optionalLinks?.coursesRequired!==false) errors.push(row.id+': course membership must not be required');
  errors.push(...readinessErrors(row).map(error=>row.id+': '+error));
  if(row.state==='release_ready' && !row.publication?.authorized) errors.push(row.id+': release_ready without publication authorization');
  if(row.publication?.authorizationConflict && (row.publication.authorized || !row.blockers?.includes('publication_authorization_conflict'))) errors.push(row.id+': authorization conflict must block release');
  if(row.assessment?.requiredForRelease!==false || row.blockers?.includes('assessment_rationale_review_pending')) errors.push(row.id+': optional assessment review must not block reference lessons');
  if(!Number.isInteger(row.visual?.approvedAssetCount) || row.visual.approvedAssetCount<0 || row.visual.approvedAssetCount>row.visual.assetRecordCount) errors.push(row.id+': invalid approved visual count');
  if(row.visual?.approved !== (row.visual?.approvedAssetCount>0)) errors.push(row.id+': visual approval and asset count disagree');
  if(!Array.isArray(row.visual?.approvedAssetIds) || row.visual.approvedAssetIds.length!==row.visual.approvedAssetCount) errors.push(row.id+': approved asset ID count mismatch');
  if(row.visual?.approved && !row.visual?.approvedAssetId) errors.push(row.id+': approved visual missing asset id');
  if(row.visual?.approved && row.visual?.approvedAssetExists!==true) errors.push(row.id+': approved visual raster is missing');
  if(row.visual?.approved && row.visual?.approvedAssetIntegrity!==true) errors.push(row.id+': approved visual hash integrity failed');
  if(row.visual?.approved && row.visual?.approvedAssetSha256!==row.visual?.currentAssetSha256) errors.push(row.id+': approved visual SHA-256 drifted');
  if(row.assessment?.reviewed && !['approved','independent_review_complete'].includes(row.assessment.reviewState)) errors.push(row.id+': assessment review state mismatch');
}

errors.push(...queueErrors(rows.filter(Boolean),queue));
const notReadyRows=rows.filter(x=>x&&typeof x==='object'&&x.state!=='release_ready');
if(queue.length!==notReadyRows.length) errors.push('Work queue length must equal non-release-ready lesson count.');
const queuedIds=new Set(queue.filter(Boolean).map(x=>x.lessonId));
for(const row of notReadyRows) if(!queuedIds.has(row.id)) errors.push(row.id+': missing from work queue');
for(let i=1;i<queue.length;i++){
  const a=queue[i-1], b=queue[i];
  if(!a||!b)continue;
  if(Number(a.evidencePriorityScore||0)<Number(b.evidencePriorityScore||0)) errors.push('Work queue evidence priority is not descending at rank '+(i+1));
}

const strict=process.argv.includes('--strict');
if(strict){
  const notReady=rows.filter(x=>!x||x.state!=='release_ready');
  if(notReady.length) errors.push(notReady.length+' lesson(s) are not release_ready');
}

if(errors.length){
  console.error('Encyclopedia production readiness validation failed with '+errors.length+' issue(s):');
  for(const error of errors.slice(0,200)) console.error(' - '+error);
  process.exit(1);
}

console.log(`Encyclopedia production readiness PASS: ${registryState.totalCount} unique registered lessons; course separation preserved${strict?' · strict release-ready gate passed':''}.`);
