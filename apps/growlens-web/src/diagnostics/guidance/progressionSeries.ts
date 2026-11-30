import {compareFollowUp,type AreaObservation} from './followUp';
/** Only same specimen, tissue and protocol; duplicate timestamps remain unresolved. */
export function progressionSeries(records:readonly AreaObservation[],scope:Pick<AreaObservation,'specimenId'|'tissueId'|'protocolId'>){
 const matching=records.filter(r=>r.specimenId===scope.specimenId&&r.tissueId===scope.tissueId&&r.protocolId===scope.protocolId);
 for(const r of matching)compareFollowUp(r,r);
 const sorted=[...matching].sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
 const counts=new Map<number,number>();
 for(const r of sorted){const t=Date.parse(r.observedAt);counts.set(t,(counts.get(t)??0)+1);}
 const points=sorted.filter(r=>counts.get(Date.parse(r.observedAt))===1);
 return {points,excluded:records.length-matching.length,ambiguous:sorted.length-points.length,intervals:points.slice(1).map((r,i)=>({from:points[i].observedAt,to:r.observedAt,...compareFollowUp(points[i],r)}))};
}
