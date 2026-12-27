// Conceptual botanical leaflet surface; dimensions are specimen units, not measured anatomy.
export function leafletSurfaceZ(length,t,u){
  // V-fold along the midrib plus a gravity droop that grows toward the tip:
  // the blade cups upward at the base and arcs down at the apex, instead of
  // lying in one flat plane like a cut-out card.
  return length*(0.045*Math.sin(Math.PI*t)*(1-u*u)-0.1*t*t*t-0.028*t*t*Math.abs(u));
}
export function leafletHalfWidth(width,t){
  // Lanceolate outline: narrow cuneate base, widest about 38% from the base,
  // then a long tapering run to an acuminate tip. A symmetric sine envelope
  // read as an oval petal, not a cannabis leaflet.
  return width*Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(t,0.72))),0.8)*(1-t*0.18);
}
export function buildLeafletSurface(length,width,teeth){
  if(!Number.isFinite(length)||length<=0||!Number.isFinite(width)||width<=0||!Number.isInteger(teeth)||teeth<2||teeth>64)throw new RangeError('Invalid leaflet dimensions');
  const positions=[],uvs=[],indices=[],samples=teeth*2;
  const vertex=(t,u,x)=>{positions.push(x,length*t,leafletSurfaceZ(length,t,u));uvs.push((u+1)/2,t);};
  vertex(0,0,0);
  for(let i=1;i<=samples;i++){
    const t=i/(samples+1),half=leafletHalfWidth(width,t)*(i%2===0?0.68:1);
    vertex(t,-1,-half);vertex(t,0,0);vertex(t,1,half);
  }
  const tip=positions.length/3;vertex(1,0,0);
  indices.push(0,2,1,0,3,2);
  for(let i=0;i<samples-1;i++){
    const a=1+i*3,b=a+3;
    for(let j=0;j<2;j++)indices.push(a+j,a+j+1,b+j,a+j+1,b+j+1,b+j);
  }
  indices.push(tip-3,tip-2,tip,tip-2,tip-1,tip);
  return {positions,uvs,indices};
}

 // Sample the actual piecewise planar blade, not the smooth design envelope.
 // t runs from attachment to apex; u is the fraction of the local serrated width.
export function sampleLeafletSurface(surface,t,u){
  if(!Number.isFinite(t)||t<0||t>1||!Number.isFinite(u)||Math.abs(u)>1)throw new RangeError('Invalid leaflet surface coordinates');
  const {positions:p,indices}=surface;
  const tip=p.length/3-1,samples=(tip-1)/3;
  const length=p[tip*3+1];
  if(t===0)return p.slice(0,3);
  if(t===1)return p.slice(tip*3,tip*3+3);
  const row=t*(samples+1),band=Math.min(samples,Math.floor(row)),fraction=row-band;
  const widthAt=i=>i===0||i===samples+1?0:p[(i*3)*3];
  const x=u*(widthAt(band)*(1-fraction)+widthAt(band+1)*fraction),y=t*length;
  const start=band===0?0:6+(band-1)*12;
  const count=band===0||band===samples?6:12;
  for(let i=start;i<start+count;i+=3){
    const [a,b,c]=indices.slice(i,i+3).map(v=>p.slice(v*3,v*3+3));
    const dx1=b[0]-a[0],dy1=b[1]-a[1],dx2=c[0]-a[0],dy2=c[1]-a[1];
    const det=dx1*dy2-dx2*dy1;
    const v=((x-a[0])*dy2-(y-a[1])*dx2)/det;
    const w=(dx1*(y-a[1])-dy1*(x-a[0]))/det;
    if(v>=-1e-9&&w>=-1e-9&&v+w<=1+1e-9)return [x,y,a[2]+v*(b[2]-a[2])+w*(c[2]-a[2])];
  }
  throw new Error('Leaflet surface sample outside mesh');
}
