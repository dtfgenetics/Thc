import type {Evidence} from './evidenceSchema';
export function summarizeEvidence(records:readonly Evidence[]){
 const counts={user:0,'image-inference':0,measurement:0,laboratory:0};
 const seen=new Set<string>();
 for(const r of records){const key=JSON.stringify([r.code,r.state,r.source]);if(r.state==='unknown'||seen.has(key))continue;seen.add(key);counts[r.source]++;}
 return counts;
}
