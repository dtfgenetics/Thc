import {createHash} from 'node:crypto';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/i.test(value);
const name=value=>typeof value==='string'&&value.trim().length>0;
const key=(repo,pr)=>`${repo.toLowerCase()}#${pr}`;
const sort=values=>[...values].sort();
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Observations are supplied by the caller, not fetched or trusted as live here.
export function comparePRObservations(queue,snapshot){
 if(!Array.isArray(snapshot?.pullRequests)) throw Error('pullRequests must be an array');
 const observations=new Map();
 for(const p of snapshot.pullRequests){
  if(!name(p?.ownerRepo)||!Number.isSafeInteger(p.pullRequest)||p.pullRequest<=0||!sha(p.headSha)) throw Error('invalid PR observation identity');
  const id=key(p.ownerRepo,p.pullRequest);
  if(observations.has(id)) throw Error('duplicate PR observation '+id);
  observations.set(id,p);
 }
 return queue.items.filter(x=>x.pullRequest!=null).map(x=>{
  const p=observations.get(key(x.ownerRepo,x.pullRequest));
  const base={workItemId:x.workItemId,recordedHead:x.headSha,observedHead:p?.headSha??null};
  if(!p) return {...base,disposition:'missing_observation',checks:[],observationFingerprint:null};
  const required=Array.isArray(p.requiredChecks)&&p.requiredChecks.length>0&&p.requiredChecks.every(name)&&new Set(p.requiredChecks).size===p.requiredChecks.length?sort(p.requiredChecks):null;
  const runs=Array.isArray(p.checks)?p.checks:[];
  const checks=(required||[]).map(n=>{
   const matching=runs.filter(r=>r?.name===n&&r.headSha===p.headSha);
   const r=matching[0];
   const result=matching.length===0?'missing':matching.length!==1?'ambiguous':r.status!=='completed'?'pending':r.conclusion==='success'?'passed':r.conclusion==='skipped'||r.conclusion==='neutral'?'not_verified':typeof r.conclusion==='string'?'failed':'not_verified';
   return {name:n,result,runId:matching.length===1?r.runId??null:null};
  });
  let disposition;
  if(x.headSha!==p.headSha) disposition='head_changed';
  else if(p.state==='closed'&&p.merged===true) disposition='merged_not_live_verified';
  else if(p.state==='closed'&&p.merged===false) disposition='closed_unmerged';
  else if(p.state!=='open'||p.merged!==false) disposition='unknown_pr_state';
  else if(!required||!Array.isArray(p.checks)) disposition='required_checks_unknown';
  else if(checks.some(c=>c.result!=='passed')) disposition='required_checks_unverified';
  else if(p.draft!==false) disposition='draft_or_unknown';
  else if(p.mergeable!==true) disposition='mergeability_unverified';
  else disposition='observed_checks_passed';
  return {...base,disposition,checks,observationFingerprint:digest([key(p.ownerRepo,p.pullRequest),p.headSha,p.state??null,p.merged??null,p.draft??null,p.mergeable??null,required,checks])};
 }).sort((a,b)=>a.workItemId<b.workItemId?-1:a.workItemId>b.workItemId?1:0);
}
