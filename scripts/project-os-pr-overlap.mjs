const validSha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/i.test(value);
const validRepo=value=>typeof value==='string'&&/^[^/\s]+\/[^/\s]+$/.test(value);
const validPath=value=>typeof value==='string'&&value.length>0&&!value.startsWith('/')&&!value.includes('\0')&&value.split('/').every(part=>part!==''&&part!=='.'&&part!=='..');
const key=p=>p.ownerRepo.toLowerCase()+'#'+p.pullRequest;
const ordered=values=>[...values].sort();

// Only complete, exact-head file observations are eligible for comparison.
// This reports collisions, never ownership authorization or merge readiness.
export function detectPROverlaps(queue,snapshot){
 if(!Array.isArray(snapshot?.pullRequests)) throw Error('pullRequests must be an array');
 const seen=new Set(),unknown=[],open=[],paths=new Map(),pairs=new Map();
 const owners=new Map();
 for(const x of queue.items.filter(x=>x.pullRequest!=null&&!['done','superseded','failed'].includes(x.state))){
  const id=key(x);
  if(!owners.has(id)) owners.set(id,[]);
  owners.get(id).push(x.workItemId);
 }
 for(const p of snapshot.pullRequests){
  if(!validRepo(p?.ownerRepo)||!Number.isSafeInteger(p.pullRequest)||p.pullRequest<=0||!validSha(p.headSha)) throw Error('invalid PR observation identity');
  const id=key(p);
  if(seen.has(id)) throw Error('duplicate PR observation '+id);
  seen.add(id);
  if(p.state==='closed') continue;
  if(p.state!=='open'){unknown.push({pr:id,reason:'unknown_pr_state'});continue}
  if(p.changedFilesComplete!==true||p.changedFilesHeadSha!==p.headSha||!Array.isArray(p.changedFiles)||!p.changedFiles.every(validPath)){
   unknown.push({pr:id,reason:'missing_incomplete_or_stale_paths'});continue;
  }
  open.push(id);
  for(const file of new Set(p.changedFiles)){
   const pathKey=JSON.stringify([p.ownerRepo.toLowerCase(),file]);
   if(!paths.has(pathKey)) paths.set(pathKey,[]);
   paths.get(pathKey).push(id);
  }
 }
 for(const id of owners.keys()) if(!seen.has(id)) unknown.push({pr:id,reason:'missing_pr_observation'});
 for(const [pathKey,ids] of paths){
  const [,file]=JSON.parse(pathKey);
  const sorted=ordered(ids);
  for(let i=0;i<sorted.length;i++) for(let j=i+1;j<sorted.length;j++){
   const pair=JSON.stringify([sorted[i],sorted[j]]);
   if(!pairs.has(pair)) pairs.set(pair,[]);
   pairs.get(pair).push(file);
  }
 }
 return {coverage:snapshot.openPRInventoryComplete===true&&unknown.length===0?'reported_complete':'incomplete',
  comparedOpenPRs:ordered(open),unknown:unknown.sort((a,b)=>a.pr<b.pr?-1:a.pr>b.pr?1:0),
  overlaps:ordered(pairs.keys()).map(pair=>{const prs=JSON.parse(pair);return {prs,workItemIds:ordered(new Set(prs.flatMap(id=>owners.get(id)||[]))),paths:ordered(pairs.get(pair))}}),
  scope:'Caller-supplied exact-head path observations only; no semantic conflict or merge authorization implied.'};
}
