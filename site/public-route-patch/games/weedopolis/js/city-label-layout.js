// Deterministic screen-space label selection; prioritizes active and selected properties.
export function chooseLabels(candidates,limit=18){
 const chosen=[];
 for(const p of [...candidates].sort((a,b)=>b.priority-a.priority||a.depth-b.depth||a.index-b.index)){
  if(chosen.length>=limit)break;
  if(chosen.some(q=>Math.abs(p.x-q.x)<(p.width+q.width)/2+5&&Math.abs(p.y-q.y)<(p.height+q.height)/2+5))continue;
  chosen.push(p);
 }
 return new Set(chosen.map(p=>p.index));
}
