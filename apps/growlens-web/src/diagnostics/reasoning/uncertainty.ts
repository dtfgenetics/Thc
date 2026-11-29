import type {DiagnosticResult} from '../../diagnostics';
import {symptomGroup} from '../knowledge/symptomRelationships';
export function assessUncertainty(results:readonly DiagnosticResult[],conflicts:readonly string[]){
 const reasons:string[]=[];
 if(!results.length)reasons.push('No supported hypothesis');
 if(conflicts.length)reasons.push('Contradictory observations');
 if(results[0]&&new Set(results[0].evidence.map(symptomGroup)).size<2)reasons.push('Limited independent observations');
 if(results.length>1&&results[0].score-results[1].score<=1)reasons.push('Closely ranked alternatives');
 if(results[0]?.conflicts.length)reasons.push('Leading hypothesis has conflicting evidence');
 return {reasons,confirmed:false as const,requiresVerification:true as const};
}
