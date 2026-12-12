// Conceptual botanical leaflet surface; dimensions are specimen units, not measured anatomy.
export function leafletSurfaceZ(length,t,u){
  return length*(0.055*Math.sin(Math.PI*t)*(1-u*u)-0.14*t*t);
}
export function leafletHalfWidth(width,t){
  return width*Math.pow(Math.max(0,Math.sin(Math.PI*t)),0.78)*(1-t*0.25);
}
export function buildLeafletSurface(length,width,teeth){
  if(!Number.isFinite(length)||length<=0||!Number.isFinite(width)||width<=0||!Number.isInteger(teeth)||teeth<2||teeth>64)throw new RangeError('Invalid leaflet dimensions');
  const positions=[],uvs=[],indices=[],samples=teeth*2;
  const vertex=(t,u,x)=>{positions.push(x,length*t,leafletSurfaceZ(length,t,u));uvs.push((u+1)/2,t);};
  vertex(0,0,0);
  for(let i=1;i<=samples;i++){
    const t=i/(samples+1),half=leafletHalfWidth(width,t)*(i%2===0?0.72:1);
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
