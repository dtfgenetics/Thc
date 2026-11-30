import {diagnosticEvidenceCatalog} from '../knowledge/diagnosticRules';
import type {DiagnosticResult} from '../../diagnostics';
import {symptomGroup} from '../knowledge/symptomRelationships';
export function distinguishingEvidence(results:readonly DiagnosticResult[]){
 const catalog=diagnosticEvidenceCatalog();
 const first=catalog.find(r=>r.cause===results[0]?.cause);
 if(!first)return [];
 return results.slice(1).flatMap(result=>{
 const other=catalog.find(r=>r.cause===result.cause);if(!other)return [];
 const a=new Set(first.supports.map(symptomGroup)),b=new Set(other.supports.map(symptomGroup));
 return [{alternative:other.cause,leadingOnly:first.supports.filter(x=>!b.has(symptomGroup(x))),alternativeOnly:other.supports.filter(x=>!a.has(symptomGroup(x)))}];
 });
}
