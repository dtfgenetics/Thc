import type {DiagnosticResult} from '../../diagnostics';
import {symptomGroup} from '../knowledge/symptomRelationships';
export function compareHypotheses(results:readonly DiagnosticResult[]){
 const pairs=[];
 for(let i=0;i<results.length;i++)for(let j=i+1;j<results.length;j++){
 const a=results[i],b=results[j];
 const A=new Set(a.evidence.map(symptomGroup)),B=new Set(b.evidence.map(symptomGroup));
 const shared=[...A].filter(x=>B.has(x)),onlyA=[...A].filter(x=>!B.has(x)),onlyB=[...B].filter(x=>!A.has(x));
 pairs.push({causes:[a.cause,b.cause],shared,onlyA,onlyB,relationship:onlyA.length&&onlyB.length?'potential-coexistence':'competing-explanations'});
 }
 return pairs;
}
