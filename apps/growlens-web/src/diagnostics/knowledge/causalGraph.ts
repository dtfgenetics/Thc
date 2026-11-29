import {diagnosticEvidenceCatalog} from './diagnosticRules';
export interface EvidenceEdge {hypothesis:string;observation:string;relationship:'supports'|'contradicts'}
export function buildEvidenceGraph():EvidenceEdge[]{
 return diagnosticEvidenceCatalog().flatMap(rule=>[
 ...rule.supports.map(observation=>({hypothesis:rule.cause,observation,relationship:'supports' as const})),
 ...rule.conflicts.map(observation=>({hypothesis:rule.cause,observation,relationship:'contradicts' as const}))
 ]);
}
