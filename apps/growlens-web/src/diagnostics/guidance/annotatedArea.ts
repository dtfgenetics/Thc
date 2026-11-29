import {rectangularRegionMask,type NormalizedRegion} from '../vision/regionSelection';
import {measureAffectedArea} from './severity';
/** User-annotated image area, not biological severity or inferred disease. */
export function measureAnnotatedArea(data:Uint8ClampedArray,width:number,height:number,tissueRegion:NormalizedRegion,affectedRegions:readonly NormalizedRegion[],confirmedNoAffectedArea=false){
 const tissue=rectangularRegionMask(width,height,tissueRegion);
 if(data.length!==tissue.length*4||affectedRegions.length>32)throw new Error('Invalid annotation input');
 const affected=new Uint8Array(tissue.length);
 for(const region of affectedRegions){
 const mask=rectangularRegionMask(width,height,region);
 for(let i=0;i<mask.length;i++)if(mask[i])affected[i]=1;
 }
 for(let i=0;i<tissue.length;i++)if(data[i*4+3]<250){tissue[i]=0;affected[i]=0;}
 const measurement=measureAffectedArea(tissue,affected);
 if(confirmedNoAffectedArea&&affectedRegions.length)throw new Error('Conflicting annotation evidence');
 const inspected=affectedRegions.length>0||confirmedNoAffectedArea;
 return {...measurement,fraction:inspected?measurement.fraction:null,inspected,annotationCount:affectedRegions.length,method:'user-annotated-rectangles' as const};
}

/** Decode the full image into a bounded local canvas; coordinates match the preview. */
export async function measureAnnotatedPhoto(file:Blob,tissueRegion:NormalizedRegion,affectedRegions:readonly NormalizedRegion[],confirmedNoAffectedArea=false){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>15*1024*1024)throw new Error('Invalid photo');
 const bitmap=await createImageBitmap(file);
 try{
  const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return measureAnnotatedArea(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,tissueRegion,affectedRegions,confirmedNoAffectedArea);
 }finally{bitmap.close();}
}
