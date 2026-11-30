/** Descriptive camera-space statistics; not calibrated reflectance. */
export function measureColorDistribution(data:Uint8ClampedArray,width:number,height:number,mask?:Uint8Array){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==4*n||(mask&&(mask.length!==n||mask.some(v=>v>1))))throw new Error('Invalid image or mask');
 const histograms=Array.from({length:3},()=>new Uint32Array(256));
 const sums=[0,0,0];let samples=0,low=0,high=0,lum=0,squared=0;
 for(let i=0;i<n;i++){
 const j=i*4;if(data[j+3]<250||(mask&&mask[i]!==1))continue;
 samples++;
 for(let c=0;c<3;c++){const v=data[j+c];histograms[c][v]++;sums[c]+=v;}
 const y=0.2126*data[j]+0.7152*data[j+1]+0.0722*data[j+2];
 lum+=y;squared+=y*y;if(y<=5)low++;if(y>=250)high++;
 }
 const mean=samples?lum/samples:null;
 return {samples,histograms,channelMeans:sums.map(v=>samples?v/samples:null),meanLuminance:mean,luminanceStdDev:mean===null?null:Math.sqrt(Math.max(0,squared/samples-mean*mean)),darkFraction:samples?low/samples:null,brightFraction:samples?high/samples:null};
}
