/** Reference-based camera-space correction, not calibrated reflectance.
 * Caller must supply a known neutral reference region, never assumed plant tissue.
 */
export function normalizeNeutralReference(data:Uint8ClampedArray,width:number,height:number,reference:Uint8Array){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==4*n||reference.length!==n||reference.some(v=>v>1))throw new Error('Invalid image or reference');
 const sums=[0,0,0];let samples=0;
 for(let i=0;i<n;i++){
 const j=4*i;if(!reference[i]||data[j+3]<250)continue;
 if([data[j],data[j+1],data[j+2]].some(v=>v<=5||v>=250))continue;
 samples++;for(let c=0;c<3;c++)sums[c]+=data[j+c];
 }
 const pixels=new Uint8ClampedArray(data);
 if(samples<4)return {pixels,status:'unresolved' as const,gains:null,samples,clipped:0};
 const means=sums.map(v=>v/samples),target=means.reduce((a,b)=>a+b,0)/3,gains=means.map(v=>target/v);
 if(gains.some(v=>v<0.5||v>2))return {pixels,status:'unresolved' as const,gains:null,samples,clipped:0};
 let clipped=0;
 for(let i=0;i<n;i++){const j=i*4;if(data[j+3]<250)continue;
 for(let c=0;c<3;c++){const v=data[j+c]*gains[c];if(v>255)clipped++;pixels[j+c]=v;}
 }
 return {pixels,status:'corrected' as const,gains,samples,clipped};
}
