import type {Evidence} from '../evidence/evidenceSchema';
import {latestEvidence} from '../evidence/observationHistory';
/** Report observation age without assuming a universal biological expiration time. */
export function assessTemporalEvidence(records:readonly Evidence[],asOf:number){
 if(!Number.isFinite(asOf))throw new Error('Invalid assessment time');
 return latestEvidence(records).map(r=>{
 const timestamp=r.observedAt?Date.parse(r.observedAt):NaN;
 const ageMs=Number.isFinite(timestamp)&&timestamp<=asOf?asOf-timestamp:null;
 return {code:r.code,source:r.source,state:r.state,ageMs,timing:ageMs===null?'unresolved':'dated'};
 });
}
