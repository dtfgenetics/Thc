import {diagnoseSymptoms,verifyDifferential,type DiagnosticContext} from '../diagnostics';
import {confirmedSymptoms,type Evidence} from './evidence/evidenceSchema';
import {contradictoryCodes} from './reasoning/contradictions';
import {summarizeEvidence} from './evidence/evidenceQuality';
import {latestEvidence} from './evidence/observationHistory';
export function runDiagnosticEngine(records:readonly Evidence[],context:DiagnosticContext={}){
 const current=latestEvidence(records);
 const conflicts=contradictoryCodes(current);
 const results=diagnoseSymptoms(confirmedSymptoms(current),context);
 const verification=verifyDifferential(results);
 return {results,verification,conflicts,evidenceQuality:summarizeEvidence(current)};
}
