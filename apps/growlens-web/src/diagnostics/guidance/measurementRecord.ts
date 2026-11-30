export interface MeasurementRecord {
 specimenId:string;tissueId:string;protocolId:string;observedAt:string;referencePixels:number;affectedPixels:number;outsidePixels:number;inspected?:boolean;
}
export function normalizeMeasurementRecord(value:unknown):MeasurementRecord|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const r=value as Record<string,unknown>;
 const {specimenId,tissueId,protocolId,observedAt,referencePixels,affectedPixels,outsidePixels,inspected}=r;
 if(inspected!==undefined&&typeof inspected!=='boolean')return null;
 if(inspected===false&&(affectedPixels!==0||outsidePixels!==0))return null;
 if(typeof specimenId!=='string'||!specimenId.trim()||typeof tissueId!=='string'||!tissueId.trim()||typeof protocolId!=='string'||!protocolId.trim()||typeof observedAt!=='string'||!Number.isFinite(Date.parse(observedAt)))return null;
 const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=262144;
 if(!valid(referencePixels)||!valid(affectedPixels)||!valid(outsidePixels)||affectedPixels>referencePixels||referencePixels+outsidePixels>262144)return null;
 return {specimenId,tissueId,protocolId,observedAt,referencePixels,affectedPixels,outsidePixels,inspected:inspected===true||affectedPixels>0||outsidePixels>0};
}
export function measurementFraction(record:MeasurementRecord){
 const r=normalizeMeasurementRecord(record);
 if(!r)throw new Error('Invalid measurement record');
 return r.referencePixels&&(r.inspected||r.affectedPixels>0)?r.affectedPixels/r.referencePixels:null;
}

/** Convert validated pixel counts into a comparable longitudinal observation. */
export function toAreaObservation(record:MeasurementRecord){
 const r=normalizeMeasurementRecord(record);
 if(!r)throw new Error('Invalid measurement record');
 return {specimenId:r.specimenId,tissueId:r.tissueId,protocolId:r.protocolId,observedAt:r.observedAt,fraction:measurementFraction(r)};
}
