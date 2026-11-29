import {independentlyVerify} from './verification/independentVerifier';
import {compareHypotheses} from './reasoning/multiDisorder';
import {assessUncertainty} from './reasoning/uncertainty';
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
 return {results,verification,conflicts,evidenceReview:independentlyVerify(results,current),hypothesisRelationships:compareHypotheses(results),uncertainty:assessUncertainty(results,conflicts),evidenceQuality:summarizeEvidence(current)};
}
