import {connectedRegions} from './lesionAnalysis';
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
