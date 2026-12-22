import {boundsFromPoints,computePolygonArea,isPointInPolygon,pointsToPath} from './vendor/annotorious/shape-utils.mjs';
const EPS=1e-12;
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const onSegment=(a,b,p)=>Math.abs(cross(a,b,p))<=EPS*Math.hypot(b[0]-a[0],b[1]-a[1])&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
function intersects(a,b,c,d){
 if(onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b))return true;
 return (cross(a,b,c)>0)!==(cross(a,b,d)>0)&&(cross(c,d,a)>0)!==(cross(c,d,b)>0);
}
function edges(r){return r.map((p,i)=>[p,r[(i+1)%r.length]]);}
function onEdge(r,p){return edges(r).some(([a,b])=>onSegment(a,b,p));}
function ringsIntersect(a,b){return edges(a).some(([p,q])=>edges(b).some(([r,s])=>intersects(p,q,r,s)));}
function validateRing(r){
 if(!Array.isArray(r)||r.length<3||r.length>1024||r.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))throw new TypeError('invalid normalized polygon');
 const e=edges(r);if(e.some(([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1])<=EPS)||computePolygonArea(r)<=EPS)throw new RangeError('degenerate ring');
 for(let i=0;i<e.length;i++)for(let j=i+1;j<e.length;j++){
  if(j===i+1||i===0&&j===e.length-1)continue;
  if(intersects(...e[i],...e[j]))throw new RangeError('self-intersecting ring');
 }
 for(let i=0;i<r.length;i++){const a=r[(i+r.length-1)%r.length],b=r[i],c=r[(i+1)%r.length];if(onSegment(a,b,c)||onSegment(b,c,a))throw new RangeError('overlapping adjacent edges');}
}
export function createAnnotationRegion(rings){
 if(!Array.isArray(rings)||!rings.length||rings.length>32)throw new TypeError('invalid rings');
 rings.forEach(validateRing);
 const copies=rings.map(r=>r.map(p=>p.slice())),[outer,...holes]=copies;
 const inside=(r,p)=>isPointInPolygon(r,p[0],p[1]);
 for(let i=0;i<holes.length;i++){const h=holes[i];if(!inside(outer,h[0])||ringsIntersect(outer,h))throw new RangeError('hole outside exterior');
  for(let j=0;j<i;j++)if(ringsIntersect(h,holes[j])||inside(h,holes[j][0])||inside(holes[j],h[0]))throw new RangeError('overlapping holes');}
 const area=computePolygonArea(outer)-holes.reduce((sum,h)=>sum+computePolygonArea(h),0);
 if(area<=EPS)throw new RangeError('invalid area');
 const bounds=Object.freeze(boundsFromPoints(outer));
 return Object.freeze({bounds,normalizedArea:area,svgPath:copies.map(r=>pointsToPath(r)).join(' '),contains(x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y))throw new TypeError('invalid point');
  if(x<bounds.minX||x>bounds.maxX||y<bounds.minY||y>bounds.maxY)return false;
  const p=[x,y];return (onEdge(outer,p)||inside(outer,p))&&!holes.some(h=>onEdge(h,p)||inside(h,p));
 },areaMicrometersSquared({width,height,umPerPixelX,umPerPixelY}={}){
  if(![width,height,umPerPixelX,umPerPixelY].every(v=>Number.isFinite(v)&&v>0))throw new RangeError('positive image dimensions and calibration required');
  const result=area*width*height*umPerPixelX*umPerPixelY;
  if(!Number.isFinite(result)||result<=0)throw new RangeError('calibrated area overflow or underflow');return result;
 }});
}
