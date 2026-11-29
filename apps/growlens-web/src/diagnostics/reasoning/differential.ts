import {diagnoseSymptoms,type DiagnosticContext} from '../../diagnostics';
import {confirmedSymptoms,type Evidence} from '../evidence/evidenceSchema';
import {contradictoryCodes} from './contradictions';
export function evaluateDifferential(records:readonly Evidence[],context:DiagnosticContext={}){
 const conflicts=new Set(contradictoryCodes(records));
 const absent=records.filter(r=>r.state==='absent'&&r.source!=='image-inference'&&!conflicts.has(r.code)).map(r=>r.code);
 return diagnoseSymptoms(confirmedSymptoms(records),context,absent);
}
