import type {DiagnosticResult} from '../../diagnostics';
import type {Evidence} from '../evidence/evidenceSchema';
import {missingEvidence} from './missingEvidence';
import {distinguishingEvidence} from './alternativeHypotheses';
import {contradictoryCodes} from '../reasoning/contradictions';
export function independentlyVerify(results:readonly DiagnosticResult[],records:readonly Evidence[]){
 const conflicts=contradictoryCodes(records);
 const known=new Set(records.filter(r=>r.source!=='image-inference'&&r.state!=='unknown'&&!conflicts.includes(r.code)).map(r=>r.code));
 const alternatives=distinguishingEvidence(results).map(a=>({...a,leadingOnly:a.leadingOnly.filter(c=>!known.has(c)),alternativeOnly:a.alternativeOnly.filter(c=>!known.has(c))}));
 return {confirmed:false as const,conflicts,missing:results.map(r=>({cause:r.cause,codes:missingEvidence(r.cause,records).concat(conflicts.filter(c=>r.evidence.includes(c)))})),alternatives};
}
