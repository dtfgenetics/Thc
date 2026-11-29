// Original browser implementation; PlantCV color-analysis workflow is a reference.
export function measurePhoto(data: Uint8ClampedArray, width?:number, height?:number) {
  if (!data.length || data.length % 4) throw new Error('Invalid RGBA pixels');
  if((width===undefined)!==(height===undefined)) throw new Error('Both dimensions required');
  if(width!==undefined&&height!==undefined&&(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height!==data.length/4||width*height>262144)) throw new Error('Invalid image dimensions');
  const brownMask=width!==undefined&&height!==undefined?new Uint8Array(data.length/4):null;
  let n=0, dark=0, bright=0, green=0, yellow=0, brown=0;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]<250) continue;
    const r=data[i]/255,g=data[i+1]/255,b=data[i+2]/255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    n++;
    if(max<0.18) dark++;
    if(min>0.95) bright++;
    if(d<0.12||max<0.18) continue;
    const h=60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4);
    if(h>=75&&h<=165) green++;
    else if(h>=40&&h<75) yellow++;
    else if(h>=10&&h<40&&max<0.65){brown++;if(brownMask)brownMask[i/4]=1;}
  }
  if(!n) throw new Error('No opaque pixels');
  const candidate=green+yellow+brown;
  const rawBrownRegions=brownMask?connectedRegions(brownMask,width!,height!):[];
  const minimumArea=Math.max(3,Math.ceil(n*0.00005));
  const brownRegions=rawBrownRegions.filter(r=>r.area>=minimumArea);
  return {discardedBrownRegions:rawBrownRegions.length-brownRegions.length,minimumArea,brownRegionCount:brownRegions.length,largestBrownRegion:brownRegions[0]?.area??0,candidateCoverage:candidate/n, candidateYellow:candidate?yellow/candidate:null, candidateBrown:candidate?brown/candidate:null, dark:dark/n,bright:bright/n,green:green/n,yellow:yellow/n,brown:brown/n,
    limited:dark/n>0.4||bright/n>0.4||n<100};
}
export function validatePhoto(file: Pick<File,'type'|'size'>){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>15*1024*1024) throw new Error('Choose JPEG, PNG or WebP up to 15 MB');
}
export async function inspectPhoto(file: File, centerCrop=false){
  validatePhoto(file);
  const bitmap=await createImageBitmap(file);
  try{
    const fraction=centerCrop?0.5:1;
    const w=Math.max(1,Math.floor(bitmap.width*fraction)),h=Math.max(1,Math.floor(bitmap.height*fraction));
    const scale=Math.min(1,512/Math.max(w,h));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(w*scale));
    canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(bitmap,Math.floor((bitmap.width-w)/2),Math.floor((bitmap.height-h)/2),w,h,0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    return {...measurePhoto(pixels,canvas.width,canvas.height),sharpness:measureSharpness(pixels,canvas.width,canvas.height)};
  } finally {bitmap.close();}
}

// Mean squared discrete Laplacian of luminance, excluding transparent neighborhoods.
// A relative sharpness metric, not a calibrated blur classifier.
export function measureSharpness(data: Uint8ClampedArray,width:number,height:number): number|null {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||data.length!==width*height*4) throw new Error('Invalid image dimensions');
  const luminance=(i:number)=>0.2126*data[i]+0.7152*data[i+1]+0.0722*data[i+2];
  let sum=0,count=0;
  for(let y=1;y<height-1;y++) for(let x=1;x<width-1;x++){
    const i=(y*width+x)*4, stride=width*4;
    const neighbors=[i-4,i+4,i-stride,i+stride];
    if(data[i+3]<250||neighbors.some(j=>data[j+3]<250)) continue;
    const lap=neighbors.reduce((v,j)=>v+luminance(j),0)-4*luminance(i);
    sum+=lap*lap;count++;
  }
  return count?sum/count:null;
}

/** Four-connected regions of a binary mask; bounds are inclusive. */
export function connectedRegions(mask:Uint8Array,width:number,height:number){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height!==mask.length||mask.length>262144) throw new Error('Invalid mask dimensions');
 const seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length);
 const regions:{area:number;left:number;right:number;top:number;bottom:number;perimeter:number;centroidX:number;centroidY:number}[]=[];
 for(let start=0;start<mask.length;start++){
  if(!mask[start]||seen[start]) continue;
  let head=0,tail=1,left=width,right=0,top=height,bottom=0,perimeter=0,sumX=0,sumY=0;
  queue[0]=start;seen[start]=1;
  const visit=(i:number)=>{if(mask[i]&&!seen[i]){seen[i]=1;queue[tail++]=i;}};
  while(head<tail){
   const i=queue[head++],x=i%width,y=Math.floor(i/width);
   sumX+=x;sumY+=y;
   perimeter+=Number(x===0||!mask[i-1])+Number(x+1===width||!mask[i+1])+Number(y===0||!mask[i-width])+Number(y+1===height||!mask[i+width]);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   if(x>0)visit(i-1);if(x+1<width)visit(i+1);if(y>0)visit(i-width);if(y+1<height)visit(i+width);
  }
  regions.push({area:tail,left,right,top,bottom,perimeter,centroidX:sumX/tail,centroidY:sumY/tail});
 }
 return regions.sort((a,b)=>b.area-a.area);
}

/** Photo measurements prompt inspection, never silently assert a clinical symptom. */
export function suggestObservations(m:ReturnType<typeof measurePhoto>){
 if(m.limited||m.candidateCoverage<0.2)return [];
 const suggestions:{code:string;prompt:string}[]=[];
 if(m.candidateYellow!==null&&m.candidateYellow>=0.15){
  suggestions.push({code:'interveinal-yellowing',prompt:'Check whether yellow areas are between green veins.'});
  suggestions.push({code:'older-leaves-yellow',prompt:'Check whether older leaves yellowed first.'});
  suggestions.push({code:'new-growth-yellow',prompt:'Check whether the newest leaves are yellow.'});
 }
 if(m.brownRegionCount>0)suggestions.push({code:'rust-spots',prompt:'Check whether brown regions are actual spots on tissue rather than background.'});
 return suggestions;
}
