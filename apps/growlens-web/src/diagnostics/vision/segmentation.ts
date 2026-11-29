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
