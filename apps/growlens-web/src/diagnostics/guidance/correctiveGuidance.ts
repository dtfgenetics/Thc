import type {DiagnosticResult} from '../../diagnostics';
/** Unconfirmed hypotheses warrant verification, not cause-specific treatment. */
export function buildCorrectiveGuidance(results:readonly DiagnosticResult[],conflicts:readonly string[]=[]){
 const checks=[...new Set(results.flatMap(r=>r.verifyNext).map(s=>s.trim()).filter(Boolean))];
 const status=conflicts.length?'resolve-conflicts':results.length?'verify-hypotheses':'collect-evidence';
 return {status,confirmed:false as const,checks,conflicts:[...new Set(conflicts)],actions:status==='resolve-conflicts'?['Recheck contradictory observations before choosing a corrective action.']:status==='collect-evidence'?['Collect clear observations and relevant measurements.']:['Complete the verification checks before selecting a cause-specific intervention.'],treatmentAuthorized:false as const};
}
