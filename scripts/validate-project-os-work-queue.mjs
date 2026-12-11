#!/usr/bin/env node
import fs from 'node:fs';

const queuePath=process.argv[2]||'data/project-os/work-queue.json';
const q=JSON.parse(fs.readFileSync(queuePath,'utf8'));
const errors=[];
const ids=new Set();
const branches=new Map();
const activePRs=new Map();
const graph=new Map();
const statesById=new Map();
const testStates=new Set(['pending','queued','running','passed','failed','skipped','cancelled','unknown','not_run']);
const criterionStates=new Set(['pending','passed','failed','waived']);
const active=new Set(['claimed','in_progress','review','release','live_verification']);
const validStates=new Set(['queued','claimed','in_progress','blocked','review','release','live_verification','done','failed','superseded']);
const nowValue=process.env.PROJECT_OS_NOW||new Date().toISOString();
const now=Date.parse(nowValue);
const nonblank=value=>typeof value==='string'&&value.trim().length>0;
const items=Array.isArray(q?.items)?q.items:[];
if(!Array.isArray(q?.items)) errors.push('items must be an array');
if(Number.isNaN(now)) errors.push('PROJECT_OS_NOW is not a valid ISO timestamp');

for(const [i,x] of items.entries()){
 const p='items['+i+']';
 if(!x||typeof x!=='object'||Array.isArray(x)){errors.push(p+' invalid work item');continue}
 if(!nonblank(x.workItemId)) errors.push(p+' missing workItemId');
 if(ids.has(x.workItemId)) errors.push('duplicate workItemId '+x.workItemId);
 ids.add(x.workItemId);
 statesById.set(x.workItemId,x.state);
 if(!nonblank(x.project)||!nonblank(x.ownerRepo)||!/^\S+\/\S+$/.test(x.ownerRepo)||x.ownerRepo.split('/').length!==2) errors.push(p+' invalid project/ownerRepo');
 if(!validStates.has(x.state)) errors.push(p+' invalid state');
 if(!Array.isArray(x.dependencies)) errors.push(p+' missing dependencies');
 else graph.set(x.workItemId,x.dependencies);
 const criteria=Array.isArray(x.acceptanceCriteria)?x.acceptanceCriteria:[];
 if(!criteria.length) errors.push(p+' missing acceptanceCriteria');
 const criterionIds=new Set();
 for(const a of criteria){
  if(!criterionStates.has(a?.status)) errors.push(p+' invalid acceptance criterion status');
  if(!nonblank(a?.id)) errors.push(p+' missing acceptance criterion id');
  if(criterionIds.has(a?.id)) errors.push(p+' duplicate acceptance criterion '+a?.id);
  criterionIds.add(a?.id);
  if(['passed','waived'].includes(a?.status)&&!nonblank(a.evidence)) errors.push(p+' accepted criterion without evidence');
 }
 if(x.pullRequest!=null){
  if(!Number.isSafeInteger(x.pullRequest)||x.pullRequest<=0) errors.push(p+' invalid pull request number');
  if(!/^[0-9a-f]{40}$/i.test(x.headSha||'')) errors.push(p+' pull request missing exact head SHA');
  if(active.has(x.state)){
   const key=String(x.ownerRepo).toLowerCase()+'#'+x.pullRequest;
   if(activePRs.has(key)) errors.push('active pull request collision '+key);
   activePRs.set(key,x.workItemId);
  }
 }
 if(x.branch!=null&&!nonblank(x.branch)) errors.push(p+' invalid branch');
 if(active.has(x.state)&&nonblank(x.branch)){
  // Git branches are repository-local, unlike a global work item ID.
  const key=String(x.ownerRepo).toLowerCase()+'#'+x.branch;
  if(branches.has(key)) errors.push('active branch collision '+key);
  branches.set(key,x.workItemId);
 }
 if(['claimed','in_progress'].includes(x.state)&&!x.lease) errors.push(p+' active state requires lease');
 if(x.lease!=null&&(typeof x.lease!=='object'||Array.isArray(x.lease))) errors.push(p+' lease must be an object');
 if(x.lease&&typeof x.lease==='object'&&!Array.isArray(x.lease)){
   if(!active.has(x.state)) errors.push(p+' inactive state has lease');
   if(!nonblank(x.lease.worker)) errors.push(p+' lease missing worker');
   if(!x.lease.expiresAt) errors.push(p+' lease missing expiresAt');
   else {
    const expires=Date.parse(x.lease.expiresAt);
    if(Number.isNaN(expires)) errors.push(p+' lease expiresAt invalid');
    else if(!Number.isNaN(now)&&expires<=now) errors.push(p+' active state has expired lease');
   }
 }
 const tests=Array.isArray(x.tests)?x.tests:[];
 if(x.tests!=null&&!Array.isArray(x.tests)) errors.push(p+' tests must be an array');
 const testNames=new Set();
 for(const t of tests){
  if(!nonblank(t?.name)) errors.push(p+' missing test name');
  if(testNames.has(t?.name)) errors.push(p+' duplicate test name '+t?.name);
  testNames.add(t?.name);
  if(!testStates.has(t?.status)) errors.push(p+' invalid test status');
  if(t?.status==='passed'&&!nonblank(t.evidence)) errors.push(p+' passed test without evidence');
 }
 if(x.state==='done'){
  if(!tests.some(t=>t?.status==='passed')) errors.push(p+' done without passing test evidence');
  if(tests.some(t=>!['passed','skipped'].includes(t?.status))) errors.push(p+' done with unresolved test result');
  if(criteria.some(a=>!['passed','waived'].includes(a?.status))) errors.push(p+' done with unmet acceptance criteria');
  if(criteria.some(a=>!nonblank(a?.evidence))) errors.push(p+' done without acceptance evidence');
  if(x.lease) errors.push(p+' done with active lease');
  if(x.blocker) errors.push(p+' done with unresolved blocker');
  const d=x.deployment;
  if(!(x.project==='platform'&&d?.state==='not_applicable')&&d?.state!=='verified_live') errors.push(p+' done without verified deployment');
 }
 if(x.deployment?.state==='verified_live'){
  if(!nonblank(x.deployment.fingerprint)) errors.push(p+' verified deployment missing fingerprint');
  const verified=nonblank(x.deployment.verifiedAt)?Date.parse(x.deployment.verifiedAt):NaN;
  if(!Number.isFinite(verified)||verified>now) errors.push(p+' invalid deployment verification timestamp');
 }
}
for(const [id,deps] of graph){
 const seen=new Set();
 for(const dep of deps){
  if(!nonblank(dep)||!ids.has(dep)) errors.push(id+' missing dependency '+String(dep));
  if(statesById.get(id)==='done'&&ids.has(dep)&&statesById.get(dep)!=='done') errors.push(id+' done with unfinished dependency '+dep);
  if(seen.has(dep)) errors.push(id+' duplicate dependency '+String(dep));
  seen.add(dep);
 }
}
const visiting=new Set(),visited=new Set();
function visit(id){
 if(visiting.has(id)){errors.push('dependency cycle at '+id);return}
 if(visited.has(id)||!graph.has(id)) return;
 visiting.add(id);
 for(const dep of graph.get(id)) visit(dep);
 visiting.delete(id);
 visited.add(id);
}
for(const id of graph.keys()) visit(id);
if(q?.schemaVersion!==1) errors.push('schemaVersion must be 1');
if(errors.length){console.error(errors.join('\n'));process.exit(1)}
console.log('Project OS work queue valid: '+items.length+' item(s)');
