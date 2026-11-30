import type {Evidence} from '../evidence/evidenceSchema';

export interface SpatialEvidence extends Evidence {
 readonly specimenId?: string;
 readonly tissueId?: string;
}
export interface EvidenceScope {
 readonly specimenId: string;
 readonly tissueId?: string;
}
/** Unknown specimen identity is never silently attributed to a known specimen. */
export function isolateSpatialEvidence(records:readonly SpatialEvidence[],scope:EvidenceScope){
 if(!scope.specimenId.trim()||(scope.tissueId!==undefined&&!scope.tissueId.trim()))throw new Error('Invalid evidence scope');
 const selected:SpatialEvidence[]=[],unassigned:SpatialEvidence[]=[],excluded:SpatialEvidence[]=[];
 for(const record of records){
 if(!record.specimenId?.trim()){unassigned.push(record);continue;}
 if(record.specimenId!==scope.specimenId){excluded.push(record);continue;}
 if(scope.tissueId!==undefined){
 if(!record.tissueId?.trim()){unassigned.push(record);continue;}
 if(record.tissueId!==scope.tissueId){excluded.push(record);continue;}
 }
 selected.push(record);
 }
 return {selected,unassigned,excluded};
}
