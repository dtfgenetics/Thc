import {assessTemporalEvidence} from './reasoning/temporalReasoning';
import {traceEvidence} from './reasoning/causalReasoning';
import {evaluateDifferential} from './reasoning/differential';
import {independentlyVerify} from './verification/independentVerifier';
import {compareHypotheses} from './reasoning/multiDisorder';
import {assessUncertainty} from './reasoning/uncertainty';
import {verifyDifferential,type DiagnosticContext} from '../diagnostics';
import {type Evidence} from './evidence/evidenceSchema';
import {contradictoryCodes} from './reasoning/contradictions';
import {summarizeEvidence} from './evidence/evidenceQuality';
import {latestEvidence} from './evidence/observationHistory';
export function runDiagnosticEngine(records:readonly Evidence[],context:DiagnosticContext={},asOf=Date.now()){
 if(!Number.isFinite(asOf))throw new Error('Invalid assessment time');
 const eligible=records.filter(r=>!r.observedAt||!Number.isFinite(Date.parse(r.observedAt))||Date.parse(r.observedAt)<=asOf);
 const current=latestEvidence(eligible);
 const conflicts=contradictoryCodes(current);
 const results=evaluateDifferential(current,context);
 const verification=verifyDifferential(results);
 return {results,verification,conflicts,temporalEvidence:assessTemporalEvidence(records,asOf),evidenceTrace:traceEvidence(current),evidenceReview:independentlyVerify(results,current),hypothesisRelationships:compareHypotheses(results),uncertainty:assessUncertainty(results,conflicts),evidenceQuality:summarizeEvidence(current)};
}
