import type {Observation} from '../../types';
import type {SpatialEvidence} from '../reasoning/spatialReasoning';
/** Only explicitly matching plant, tissue and location; never infer missing identity. */
export function savedObservationEvidence(observations:readonly Observation[],plantId:string,tissue:Observation['tissue'],location:Observation['locationOnPlant'],asOf:number,maxAgeMs=86400000){
 if(!plantId||!tissue||!location||!Number.isFinite(asOf)||!Number.isFinite(maxAgeMs)||maxAgeMs<=0)return [];
 const records:SpatialEvidence[]=[];
 for(const o of observations){
 if(o.plantId!==plantId||o.tissue!==tissue||o.locationOnPlant!==location)continue;
 const time=Date.parse(o.createdAt);
 if(!Number.isFinite(time)||time>asOf||asOf-time>maxAgeMs)continue;
 for(const [codes,state] of [[o.symptoms,'present'],[o.absentSymptoms??[],'absent']] as const){
 if(!Array.isArray(codes))continue;
 for(const code of new Set(codes))if(typeof code==='string'&&code.trim())records.push({code,state,source:'user',observedAt:o.createdAt,specimenId:plantId});
 }
 }
 return records;
}
