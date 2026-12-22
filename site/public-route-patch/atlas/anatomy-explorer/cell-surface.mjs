import {noise} from './vendor/bexonia/surface-noise.mjs';
// Visual variation only, not measured biological morphology.
export function surfaceRadius(x,y,z,{amplitude=.035,frequency=3,offset=17}={}){
 if(![x,y,z,amplitude,frequency,offset].every(Number.isFinite)||amplitude<0||amplitude>.15||frequency<=0||frequency>64||Math.abs(offset)>10000||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>10)throw new RangeError('invalid surface parameters');
 let sum=0,weight=.5,f=frequency,total=0;
 for(let i=0;i<3;i++){sum+=weight*noise(x*f+offset,y*f,z*f-offset);total+=weight;weight*=.5;f*=2.03;}
 return 1+amplitude*(2*sum/total-1);
}
export function deformSurface(geometry,options={}){
 const p=geometry.getAttribute('position');
 if(!p||p.itemSize!==3)throw new TypeError('position attribute required');
 for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=surfaceRadius(x,y,z,options);p.setXYZ(i,x*r,y*r,z*r);}
 p.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
