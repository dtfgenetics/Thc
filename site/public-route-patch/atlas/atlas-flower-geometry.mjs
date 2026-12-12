// Illustrative perigonal bract, not a measured specimen.
// Morphological reference: https://doi.org/10.3389/fpls.2019.00350
// A swollen basal envelope narrows into the apical stigma emergence point.
export function buildBractSurface(rings=8,sides=10){
  if(!Number.isInteger(rings)||rings<4||rings>32||!Number.isInteger(sides)||sides<6||sides>48)throw new RangeError('Invalid bract tessellation');
  const positions=[0,-0.17,0],uvs=[0.5,0],indices=[];
  for(let r=1;r<rings;r++){
    const t=r/rings;
    const radius=0.19*Math.pow(Math.sin(Math.PI*t),0.72)*(1-0.36*t);
    for(let s=0;s<sides;s++){
      const a=2*Math.PI*s/sides;
      positions.push(radius*Math.cos(a),-0.17+0.34*t,radius*0.83*Math.sin(a)+0.035*t*t);
      uvs.push(s/sides,t);
    }
  }
  const tip=positions.length/3;
  positions.push(0,0.17,0.035);uvs.push(0.5,1);
  for(let s=0;s<sides;s++){
    const next=(s+1)%sides;
    indices.push(0,1+s,1+next);
    for(let r=0;r<rings-2;r++){
      const a=1+r*sides,b=a+sides;
      indices.push(a+s,b+s,a+next,a+next,b+s,b+next);
    }
    const last=1+(rings-2)*sides;
    indices.push(last+s,tip,last+next);
  }
  return {positions,uvs,indices,tip};
}
