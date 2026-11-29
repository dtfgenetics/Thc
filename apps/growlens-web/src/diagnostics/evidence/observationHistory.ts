import type {Evidence} from './evidenceSchema';
export function latestEvidence(records:readonly Evidence[]):Evidence[]{
 const groups=new Map<string,Evidence[]>();
 for(const r of records){const key=JSON.stringify([r.code,r.source]);const group=groups.get(key)??[];group.push(r);groups.set(key,group);}
 return [...groups.values()].flatMap(all=>{
 // Unknown is not a new positive or negative observation.
 const established=all.filter(r=>r.state!=='unknown');
 const group=established.length?established:all;
 const times=group.map(r=>r.observedAt?Date.parse(r.observedAt):NaN);
 if(times.some(t=>!Number.isFinite(t)))return group;
 const latest=times.reduce((max,t)=>Math.max(max,t),-Infinity);return group.filter((_,i)=>times[i]===latest);
 });
}
