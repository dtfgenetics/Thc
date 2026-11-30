export interface AreaObservation {
 specimenId:string;tissueId:string;protocolId:string;observedAt:string;fraction:number|null;
}
/** Compare measured fractions, not inferred recovery or causal treatment effects. */
export function compareFollowUp(previous:AreaObservation,current:AreaObservation){
 const valid=(o:AreaObservation)=>[o.specimenId,o.tissueId,o.protocolId].every(v=>v.trim())&&Number.isFinite(Date.parse(o.observedAt))&&(o.fraction===null||(Number.isFinite(o.fraction)&&o.fraction>=0&&o.fraction<=1));
 if(!valid(previous)||!valid(current))throw new Error('Invalid observation');
 if(previous.specimenId!==current.specimenId||previous.tissueId!==current.tissueId||previous.protocolId!==current.protocolId)return {status:'incomparable' as const,delta:null};
 if(Date.parse(current.observedAt)<=Date.parse(previous.observedAt))return {status:'incomparable' as const,delta:null};
 if(previous.fraction===null||current.fraction===null)return {status:'missing' as const,delta:null};
 return {status:'measured' as const,delta:current.fraction-previous.fraction};
}
