export interface NormalizedRegion {left:number;top:number;right:number;bottom:number}
/** Coordinates refer to the analyzed image, not inferred plant anatomy. */
export function rectangularRegionMask(width:number,height:number,region:NormalizedRegion){
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||n>262144)throw new Error('Invalid image dimensions');
 const {left,top,right,bottom}=region;
 if([left,top,right,bottom].some(v=>!Number.isFinite(v)||v<0||v>1)||left>=right||top>=bottom)throw new Error('Invalid region bounds');
 const mask=new Uint8Array(n);
 const x0=Math.floor(left*width),x1=Math.ceil(right*width),y0=Math.floor(top*height),y1=Math.ceil(bottom*height);
 for(let y=y0;y<y1;y++)mask.fill(1,y*width+x0,y*width+x1);
 return mask;
}
