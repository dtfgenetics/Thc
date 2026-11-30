import {connectedRegions} from './lesionAnalysis';
/** Pixel-grid shape descriptors, not physical dimensions or biological labels. */
export function measureMorphology(mask:Uint8Array,width:number,height:number){
 if(mask.some(v=>v>1))throw new Error('Expected binary mask');
 return connectedRegions(mask,width,height).map(r=>({...r,
 // Four-neighbor perimeter is grid dependent; circularity is not a calibrated shape score.
 gridCircularity:r.perimeter?4*Math.PI*r.area/(r.perimeter*r.perimeter):null
 }));
}
