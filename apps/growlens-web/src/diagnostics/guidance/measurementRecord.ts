export interface MeasurementRecord {
 tissueId:string;protocolId:string;observedAt:string;referencePixels:number;affectedPixels:number;outsidePixels:number;
}
export function normalizeMeasurementRecord(value:unknown):MeasurementRecord|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const r=value as Record<string,unknown>;
 const {tissueId,protocolId,observedAt,referencePixels,affectedPixels,outsidePixels}=r;
 if(typeof tissueId!=='string'||!tissueId.trim()||typeof protocolId!=='string'||!protocolId.trim()||typeof observedAt!=='string'||!Number.isFinite(Date.parse(observedAt)))return null;
 const valid=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=262144;
 if(!valid(referencePixels)||!valid(affectedPixels)||!valid(outsidePixels)||affectedPixels>referencePixels||referencePixels+outsidePixels>262144)return null;
 return {tissueId,protocolId,observedAt,referencePixels,affectedPixels,outsidePixels};
}
export function measurementFraction(record:MeasurementRecord){
 const r=normalizeMeasurementRecord(record);
 if(!r)throw new Error('Invalid measurement record');
 return r.referencePixels?r.affectedPixels/r.referencePixels:null;
}
