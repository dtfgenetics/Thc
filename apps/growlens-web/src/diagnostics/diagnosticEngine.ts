import {diagnoseSymptoms,verifyDifferential,type DiagnosticContext} from '../diagnostics';
import {confirmedSymptoms,type Evidence} from './evidence/evidenceSchema';
import {contradictoryCodes} from './reasoning/contradictions';
export function runDiagnosticEngine(records:readonly Evidence[],context:DiagnosticContext={}){
 const conflicts=contradictoryCodes(records);
 const results=diagnoseSymptoms(confirmedSymptoms(records),context);
 const verification=verifyDifferential(results);
 return {results,verification,conflicts};
}
