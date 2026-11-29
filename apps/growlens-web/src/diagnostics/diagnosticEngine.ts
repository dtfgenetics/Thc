import {diagnoseSymptoms,verifyDifferential,type DiagnosticContext} from '../diagnostics';
import {confirmedSymptoms,type Evidence} from './evidence/evidenceSchema';
import {contradictoryCodes} from './reasoning/contradictions';
import {summarizeEvidence} from './evidence/evidenceQuality';
import {latestEvidence} from './evidence/observationHistory';
export function runDiagnosticEngine(records:readonly Evidence[],context:DiagnosticContext={}){
 const current=latestEvidence(records);
 const conflicts=contradictoryCodes(current);
 const results=diagnoseSymptoms(confirmedSymptoms(current),context,current.filter(r=>r.state==='absent'&&r.source!=='image-inference'&&!conflicts.includes(r.code)).map(r=>r.code));
 const verification=verifyDifferential(results);
 return {results,verification,conflicts,evidenceQuality:summarizeEvidence(current)};
}
