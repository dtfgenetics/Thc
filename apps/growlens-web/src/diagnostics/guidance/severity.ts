/** Area fraction within a supplied tissue mask; not whole-plant disease severity. */
export function measureAffectedArea(tissue:Uint8Array,affected:Uint8Array){
 if(!tissue.length||tissue.length!==affected.length||tissue.length>262144)throw new Error('Invalid area masks');
 let tissuePixels=0,affectedPixels=0,outsidePixels=0;
 for(let i=0;i<tissue.length;i++){
 if(tissue[i]>1||affected[i]>1)throw new Error('Expected binary masks');
 if(tissue[i]){tissuePixels++;affectedPixels+=affected[i];}
 else outsidePixels+=affected[i];
 }
 return {tissuePixels,affectedPixels,outsidePixels,fraction:tissuePixels?affectedPixels/tissuePixels:null};
}
