import {buildEvidenceGraph} from '../knowledge/causalGraph';
import {confirmedSymptoms,type Evidence} from '../evidence/evidenceSchema';
export function traceEvidence(records:readonly Evidence[]){
 const observed=new Set(confirmedSymptoms(records));
 return buildEvidenceGraph().filter(edge=>observed.has(edge.observation));
}
