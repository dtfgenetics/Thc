/** Compare predicted and independently annotated binary masks on the same pixel grid. */
export function evaluateMask(predicted:Uint8Array,reference:Uint8Array){
 if(!predicted.length||predicted.length!==reference.length||predicted.length>262144)throw new Error('Invalid mask dimensions');
 let tp=0,fp=0,fn=0,tn=0;
 for(let i=0;i<predicted.length;i++){
 const p=predicted[i],r=reference[i];
 if(p>1||r>1)throw new Error('Expected binary masks');
 if(p&&r)tp++;else if(p)fp++;else if(r)fn++;else tn++;
 }
 const ratio=(a:number,b:number)=>b?a/b:null;
 return {tp,fp,fn,tn,iou:ratio(tp,tp+fp+fn),dice:ratio(2*tp,2*tp+fp+fn),precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),specificity:ratio(tn,tn+fp)};
}
