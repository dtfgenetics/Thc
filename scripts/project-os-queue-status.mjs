#!/usr/bin/env node
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {comparePRObservations} from './project-os-pr-observations.mjs';
import {detectPROverlaps} from './project-os-pr-overlap.mjs';

const ordered=(values)=>[...values].sort((a,b)=>a<b?-1:a>b?1:0);
const normalize=value=>value.trim().replace(/\s+/g,' ').toLowerCase();
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const repoKey=x=>x.ownerRepo.toLowerCase();

// This is an identity of recorded evidence, not proof that its source is current.
export function evidenceFingerprint(x){
 const tests=ordered((x.tests||[]).map(t=>JSON.stringify([t.name,t.status,t.evidence??null])));
 const criteria=ordered(x.acceptanceCriteria.map(c=>JSON.stringify([c.id,c.status,c.evidence??null])));
 const d=x.deployment;
 return hash([repoKey(x),x.workItemId,x.pullRequest??null,x.headSha??null,tests,criteria,
  [d?.state??null,d?.fingerprint??null,d?.verifiedAt??null],ordered(new Set(x.evidence||[]))]);
}

// Input is the existing validated queue. Never claim work or mutate its records.
export function summarizeQueue(queue){
 const byId=new Map(queue.items.map(x=>[x.workItemId,x]));
 const groups=new Map();
 const counts={};
 const ready=[];
 const records=[];
 for(const id of ordered(byId.keys())){
  const x=byId.get(id);
  counts[x.state]=(counts[x.state]||0)+1;
  const unmet=ordered(x.dependencies.filter(dep=>byId.get(dep)?.state!=='done'));
  let blockerKey=null;
  if(typeof x.blocker==='string'&&x.blocker.trim()){
   blockerKey=hash([repoKey(x),normalize(x.blocker)]);
   if(!groups.has(blockerKey)) groups.set(blockerKey,{key:blockerKey,ownerRepo:repoKey(x),blocker:x.blocker.trim(),workItemIds:[]});
   groups.get(blockerKey).workItemIds.push(id);
  }
  if(x.state==='queued'&&!x.lease&&!blockerKey&&!unmet.length) ready.push(id);
  records.push({workItemId:id,ownerRepo:x.ownerRepo,state:x.state,pullRequest:x.pullRequest??null,
   headSha:x.headSha??null,blockerKey,unmetDependencies:unmet,nextAction:x.nextAction??null,
   deploymentState:x.deployment?.state??null,evidenceFingerprint:evidenceFingerprint(x)});
 }
 return {schemaVersion:1,recordedStateCounts:counts,readyQueuedWorkItemIds:ready,
  blockerGroups:[...groups.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0),records,
  evidenceScope:'Recorded queue evidence only; not fresh GitHub, deployment or functional verification.'};
}

export function buildQueueReport(queue,snapshot){
 const report=summarizeQueue(queue);
 if(snapshot!==undefined){
  report.prObservations=comparePRObservations(queue,snapshot);
  report.prOverlap=detectPROverlaps(queue,snapshot);
  report.observationScope='Caller-supplied snapshot; not independently fetched, authenticated or live verified.';
 }
 return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const queuePath=process.argv[2]||'data/project-os/work-queue.json';
 const validator=fileURLToPath(new URL('./validate-project-os-work-queue.mjs',import.meta.url));
 const result=spawnSync(process.execPath,[validator,queuePath],{encoding:'utf8'});
 if(result.status!==0){console.error(result.stderr||String(result.error||'Queue validation failed'));process.exit(result.status??1)}
 const snapshot=process.argv[3]?JSON.parse(readFileSync(process.argv[3],'utf8')):undefined;
 console.log(JSON.stringify(buildQueueReport(JSON.parse(readFileSync(queuePath,'utf8')),snapshot),null,2));
}
