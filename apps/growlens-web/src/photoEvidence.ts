import {rectangularRegionMask,type NormalizedRegion} from './diagnostics/vision/regionSelection';
import {advancedDescriptors} from './diagnostics/vision/advancedDescriptors';
import {measureTexture} from './diagnostics/vision/textureAnalysis';
import {measureVeinCandidates} from './diagnostics/vision/veinDetection';
import {measureColorDistribution} from './diagnostics/vision/colorDistribution';
import {measureMorphology} from './diagnostics/vision/morphology';
import {applyRegionMask,estimateForeground} from './diagnostics/vision/segmentation';
import {measureSharpness} from './diagnostics/vision/imageQuality';
import {connectedRegions} from './diagnostics/vision/lesionAnalysis';
export {measureSharpness,connectedRegions};
import {measurePhoto} from './diagnostics/vision/colorAnalysis';
export {measurePhoto};
export function validatePhoto(file: Pick<File,'type'|'size'>){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>15*1024*1024) throw new Error('Choose JPEG, PNG or WebP up to 15 MB');
}
/** Image descriptors only; no inferred tissue identity or disease label. */
export function measurePhotoDescriptors(data:Uint8ClampedArray,width:number,height:number,mask?:Uint8Array){
 const region=mask?applyRegionMask(data,mask,width,height):null;
 const pixels=region?.pixels??data;
 const color=measurePhoto(pixels,width,height);
 const texture=measureTexture(pixels,width,height);
 const edges=measureVeinCandidates(pixels,width,height);
 let sum=0;
 for(let i=0;i<edges.magnitude.length;i++)if(edges.valid[i])sum+=edges.magnitude[i];
 const {histograms,...exposure}=measureColorDistribution(pixels,width,height);
 const candidate=estimateForeground(pixels,width,height);
 const regions=measureMorphology(candidate.mask,width,height);
 // Candidate green regions never replace the original measurement or assert tissue identity.
 return {...color,advanced:advancedDescriptors(pixels,width,height),exposure,foregroundCandidate:{status:candidate.status,coverage:candidate.coverage,threshold:candidate.threshold,regionCount:regions.length,largestRegion:regions[0]??null},sharpness:measureSharpness(pixels,width,height),texture,edgeSamples:edges.samples,meanEdgeMagnitude:edges.samples?sum/edges.samples:null,regionCoverage:region?.coverage??null};
}
export async function inspectPhoto(file: File, centerCrop=false,region?:NormalizedRegion){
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
    return measurePhotoDescriptors(pixels,canvas.width,canvas.height,region?rectangularRegionMask(canvas.width,canvas.height,region):undefined);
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
