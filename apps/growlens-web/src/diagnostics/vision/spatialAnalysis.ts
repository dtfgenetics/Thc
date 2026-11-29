/** Remove small four-connected components without changing the original mask. */
export function filterSmallRegions(mask:Uint8Array,width:number,height:number,minArea:number){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||mask.length!==n||mask.some(v=>v>1)||!Number.isInteger(minArea)||minArea<1)throw new Error('Invalid mask or area');
 const output=new Uint8Array(n),seen=new Uint8Array(n),queue=new Int32Array(n);
 let retained=0,removed=0;
 for(let start=0;start<n;start++){
 if(!mask[start]||seen[start])continue;
 let head=0,tail=1;queue[0]=start;seen[start]=1;
 const visit=(i:number)=>{if(mask[i]&&!seen[i]){seen[i]=1;queue[tail++]=i;}};
 while(head<tail){const i=queue[head++],x=i%width,y=Math.floor(i/width);
 if(x>0)visit(i-1);if(x+1<width)visit(i+1);if(y>0)visit(i-width);if(y+1<height)visit(i+width);}
 if(tail>=minArea){retained++;for(let i=0;i<tail;i++)output[queue[i]]=1;}else removed++;
 }
 return {mask:output,retained,removed};
}
/** Image-grid distribution, not anatomical location. Denominator is tissue area per cell. */
export function measureRegionalDistribution(tissue:Uint8Array,affected:Uint8Array,width:number,height:number){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||tissue.length!==n||affected.length!==n||tissue.some(v=>v>1)||affected.some(v=>v>1))throw new Error('Invalid masks');
 const cells=Array.from({length:9},()=>({tissue:0,affected:0}));let outside=0;
 for(let i=0;i<n;i++){if(!tissue[i]){outside+=affected[i];continue;}
 const x=i%width,y=Math.floor(i/width),c=cells[Math.floor(y*3/height)*3+Math.floor(x*3/width)];c.tissue++;c.affected+=affected[i];}
 return {cells:cells.map(c=>({...c,fraction:c.tissue?c.affected/c.tissue:null})),outside};
}

/** Gradient orientation histogram, not confirmed vascular anatomy. */
export function edgeOrientation(data:Uint8ClampedArray,width:number,height:number,mask?:Uint8Array){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144||data.length!==4*n||(mask&&(mask.length!==n||mask.some(v=>v>1))))throw new Error('Invalid image or mask');
 const bins=new Array<number>(12).fill(0);let samples=0,total=0;
 const lum=(i:number)=>.2126*data[4*i]+.7152*data[4*i+1]+.0722*data[4*i+2];
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
 const i=y*width+x,neighbors=[i,i-1,i+1,i-width,i+width];
 if(neighbors.some(j=>data[4*j+3]<250||(mask&&!mask[j])))continue;
 const gx=lum(i+1)-lum(i-1),gy=lum(i+width)-lum(i-width),m=Math.hypot(gx,gy);
 if(m===0)continue;
 const angle=(Math.atan2(gy,gx)+Math.PI)%Math.PI;
 bins[Math.min(11,Math.floor(angle/Math.PI*12))]+=m;total+=m;samples++;
 }
 return {samples,bins:total?bins.map(v=>v/total):null};
}
export function summarizeRegionAreas(areas:readonly number[]){
 if(areas.some(v=>!Number.isSafeInteger(v)||v<1||v>262144)||areas.length>262144)throw new Error('Invalid region areas');
 const sorted=[...areas].sort((a,b)=>a-b),count=sorted.length,total=sorted.reduce((a,b)=>a+b,0);
 if(total>262144)throw new Error('Region area exceeds image limit');
 return {count,total,mean:count?total/count:null,median:count?(sorted[Math.floor((count-1)/2)]+sorted[Math.floor(count/2)])/2:null,largest:count?sorted[count-1]:null};
}
