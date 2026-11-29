/** Apply an externally supplied binary region mask; does not infer plant identity. */
export function applyRegionMask(data:Uint8ClampedArray,mask:Uint8Array,width:number,height:number){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>262144||mask.length!==width*height||data.length!==mask.length*4)throw new Error('Invalid region dimensions');
 const pixels=new Uint8ClampedArray(data);
 let selected=0;
 for(let i=0;i<mask.length;i++){
 if(mask[i]!==0&&mask[i]!==1)throw new Error('Expected binary mask');
 if(!mask[i])pixels[i*4+3]=0;
 else if(pixels[i*4+3]>=250)selected++;
 }
 return {pixels,selected,coverage:selected/mask.length};
}

/** Experimental green-excess Otsu baseline. A candidate mask, not confirmed tissue.
 * Method reference: https://docs.plantcv.org/en/stable/otsu_threshold/
 */
export function estimateForeground(data:Uint8ClampedArray,width:number,height:number){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==n*4)throw new Error('Invalid image dimensions');
 const hist=new Uint32Array(256),values=new Uint8Array(n);
 let count=0,total=0;
 for(let i=0;i<n;i++){const j=i*4;if(data[j+3]<250)continue;
 const v=Math.round((2*data[j+1]-data[j]-data[j+2]+510)/4);
 values[i]=v;hist[v]++;count++;total+=v;
 }
 let left=0,sum=0,best=0,threshold:null|number=null;
 for(let t=0;t<255;t++){left+=hist[t];sum+=t*hist[t];const right=count-left;if(!left||!right)continue;
 const variance=left*right*(sum/left-(total-sum)/right)**2;
 if(variance>best){best=variance;threshold=t;}
 }
 const mask=new Uint8Array(n);let selected=0;
 if(threshold!==null)for(let i=0;i<n;i++)if(data[i*4+3]>=250&&values[i]>threshold&&values[i]>128){mask[i]=1;selected++;}
 return {mask,threshold,coverage:count?selected/count:null,status:selected?'candidate' as const:'unresolved' as const};
}
