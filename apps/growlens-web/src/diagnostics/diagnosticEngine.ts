import {buildCorrectiveGuidance} from './guidance/correctiveGuidance';
import {isolateSpatialEvidence,type SpatialEvidence,type EvidenceScope} from './reasoning/spatialReasoning';
import {assessTemporalEvidence,partitionEvidenceByTime} from './reasoning/temporalReasoning';
import {traceEvidence} from './reasoning/causalReasoning';
import {evaluateDifferential} from './reasoning/differential';
import {independentlyVerify} from './verification/independentVerifier';
import {compareHypotheses} from './reasoning/multiDisorder';
import {assessUncertainty} from './reasoning/uncertainty';
import {verifyDifferential,type DiagnosticContext} from '../diagnostics';
import {contradictoryCodes} from './reasoning/contradictions';
import {summarizeEvidence} from './evidence/evidenceQuality';
import {latestEvidence} from './evidence/observationHistory';
export function runDiagnosticEngine(records:readonly SpatialEvidence[],context:DiagnosticContext={},asOf=Date.now(),scope?:EvidenceScope){
 const hasIdentity=records.some(r=>r.specimenId!==undefined||r.tissueId!==undefined);
 const spatial=scope?isolateSpatialEvidence(records,scope):{selected:hasIdentity?[]:records,unassigned:hasIdentity?records:[],excluded:[]};
 const {eligible}=partitionEvidenceByTime(spatial.selected,asOf);
 const current=latestEvidence(eligible);
 const conflicts=contradictoryCodes(current);
 const results=evaluateDifferential(current,context);
 const verification=verifyDifferential(results);
 return {results,verification,guidance:buildCorrectiveGuidance(results,conflicts),conflicts,spatial,temporalEvidence:assessTemporalEvidence(spatial.selected,asOf),evidenceTrace:traceEvidence(current),evidenceReview:independentlyVerify(results,current),hypothesisRelationships:compareHypotheses(results),uncertainty:assessUncertainty(results,conflicts),evidenceQuality:summarizeEvidence(current)};
}
