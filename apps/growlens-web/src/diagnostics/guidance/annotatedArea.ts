import {rectangularRegionMask,type NormalizedRegion} from '../vision/regionSelection';
import {measureAffectedArea} from './severity';
/** User-annotated image area, not biological severity or inferred disease. */
export function measureAnnotatedArea(data:Uint8ClampedArray,width:number,height:number,tissueRegion:NormalizedRegion,affectedRegions:readonly NormalizedRegion[]){
 const tissue=rectangularRegionMask(width,height,tissueRegion);
 if(data.length!==tissue.length*4||affectedRegions.length>32)throw new Error('Invalid annotation input');
 const affected=new Uint8Array(tissue.length);
 for(const region of affectedRegions){
 const mask=rectangularRegionMask(width,height,region);
 for(let i=0;i<mask.length;i++)if(mask[i])affected[i]=1;
 }
 for(let i=0;i<tissue.length;i++)if(data[i*4+3]<250){tissue[i]=0;affected[i]=0;}
 return {...measureAffectedArea(tissue,affected),annotationCount:affectedRegions.length,method:'user-annotated-rectangles' as const};
}
