import {measureSharpness} from './diagnostics/vision/imageQuality';
import {connectedRegions} from './diagnostics/vision/lesionAnalysis';
export {measureSharpness,connectedRegions};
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
