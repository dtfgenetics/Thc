import type {Evidence} from '../evidence/evidenceSchema';
import {latestEvidence} from '../evidence/observationHistory';
export function partitionEvidenceByTime(records:readonly Evidence[],asOf:number){
 if(!Number.isFinite(asOf))throw new Error('Invalid assessment time');
 const eligible:Evidence[]=[],future:Evidence[]=[];
 for(const record of records){
 const timestamp=record.observedAt?Date.parse(record.observedAt):NaN;
 (Number.isFinite(timestamp)&&timestamp>asOf?future:eligible).push(record);
 }
 return {eligible,future};
}
/** Report observation age without assuming a universal biological expiration time. */
export function assessTemporalEvidence(records:readonly Evidence[],asOf:number){
 const {eligible,future}=partitionEvidenceByTime(records,asOf);
 return [...latestEvidence(eligible),...future].map(r=>{
 const timestamp=r.observedAt?Date.parse(r.observedAt):NaN;
 const ageMs=Number.isFinite(timestamp)&&timestamp<=asOf?asOf-timestamp:null;
 return {code:r.code,source:r.source,state:r.state,ageMs,timing:ageMs===null?'unresolved':'dated'};
 });
}
