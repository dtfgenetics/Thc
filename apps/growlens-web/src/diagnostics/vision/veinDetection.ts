/** Sobel gradient magnitudes; edges are candidates, not identified veins. */
export function measureVeinCandidates(data:Uint8ClampedArray,width:number,height:number,mask?:Uint8Array){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==n*4||(mask&&mask.length!==n))throw new Error('Invalid image dimensions');
 if(mask&&mask.some(v=>v!==0&&v!==1))throw new Error('Expected binary mask');
 const magnitude=new Float32Array(n),valid=new Uint8Array(n);
 const lum=(i:number)=>0.2126*data[i*4]+0.7152*data[i*4+1]+0.0722*data[i*4+2];
 let samples=0;
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
 const i=y*width+x;
 const ids=[i-width-1,i-width,i-width+1,i-1,i,i+1,i+width-1,i+width,i+width+1];
 if(ids.some(j=>data[j*4+3]<250||(mask&&mask[j]!==1)))continue;
 const [a,b,c,d,,f,g,h,k]=ids.map(lum);
 const gx=c+2*f+k-a-2*d-g,gy=g+2*h+k-a-2*b-c;
 magnitude[i]=Math.hypot(gx,gy);valid[i]=1;samples++;
 }
 return {magnitude,valid,samples};
}
