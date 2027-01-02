// Original miniature city scenery. Geometry is shared through instancing.
export function buildCityEnvironment(THREE,scene){
 const root=new THREE.Group();root.name='Strain City streets and central park';scene.add(root);
 const mat=(color)=>new THREE.MeshStandardMaterial({color,roughness:.85});
 const mesh=(geometry,color,x,y,z)=>{const m=new THREE.Mesh(geometry,mat(color));m.position.set(x,y,z);root.add(m);return m;};
 const box=(w,h,d,c,x,y,z)=>mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z);
 // A continuous inner walking boulevard, four connecting paths and a park.
 for(const side of [-1,1]){
  box(29,.06,1.9,0x52605a,0,.1,side*13.4);
  box(1.9,.06,25.2,0x52605a,side*13.4,.1,0);
  box(29,.045,.12,0xd3c7a8,0,.14,side*12.45);
  box(.12,.045,25.2,0xd3c7a8,side*12.45,.14,0);
 }
 box(24,.06,1.15,0xc5b895,0,.11,0);box(1.15,.06,24,0xc5b895,0,.12,0);
 const fountain=mesh(new THREE.CylinderGeometry(2.1,2.3,.32,40),0x8a9a91,0,.24,0);
 const water=mesh(new THREE.CylinderGeometry(1.86,1.86,.05,40),0x579eab,0,.43,0);
 mesh(new THREE.CylinderGeometry(.22,.35,.95,12),0xbec8b7,0,.88,0);
 mesh(new THREE.CylinderGeometry(.65,.4,.16,20),0xc8d1c0,0,1.38,0);
 const trunks=[],crowns=[],lamps=[];
 for(const side of [-1,1])for(let i=-4;i<=4;i++){
  if(i===0)continue;
  trunks.push([i*2.5,side*10.7],[side*10.7,i*2.5]);
 }
 for(const [x,z] of trunks)crowns.push([x,z]);
 const instance=(geometry,color,points,y)=>{const group=new THREE.InstancedMesh(geometry,mat(color),points.length),matrix=new THREE.Matrix4();points.forEach(([x,z],i)=>{matrix.makeTranslation(x,y,z);group.setMatrixAt(i,matrix);});group.instanceMatrix.needsUpdate=true;root.add(group);return group;};
 instance(new THREE.CylinderGeometry(.1,.16,.8,8),0x73583e,trunks,.53);
 instance(new THREE.IcosahedronGeometry(.66,1),0x437d4e,crowns,1.25);
 instance(new THREE.IcosahedronGeometry(.43,0),0x6ca367,crowns,1.78);
 for(const side of [-1,1])for(const n of [-8,-4,4,8])lamps.push([n,side*12.1],[side*12.1,n]);
 instance(new THREE.CylinderGeometry(.055,.08,1.55,8),0x354b40,lamps,.9);
 instance(new THREE.SphereGeometry(.16,8,6),0xffdf96,lamps,1.74);
 for(const x of [-4.1,4.1])for(const z of [-4.1,4.1]){
  box(2.8,.15,2.8,0x597f4c,x,.14,z);
  box(2.55,.1,2.55,0x98b06c,x,.23,z);
  for(const dx of [-.8,0,.8])for(const dz of [-.8,0,.8])mesh(new THREE.SphereGeometry(.17,7,5),0xe6bf72,x+dx,.39,z+dz);
 }
 const jets=new THREE.Group();root.add(jets);
 for(let i=0;i<8;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(.075,8,6),mat(0xb6e5ed));jets.add(m);}
 return {root,update(now,reduce){for(let i=0;i<jets.children.length;i++){const t=reduce?.5:((now/850+i/8)%1);const a=i*Math.PI/4,r=.22+t*.8;jets.children[i].position.set(Math.cos(a)*r,1.45+Math.sin(t*Math.PI)*.7-t*.9,Math.sin(a)*r);}water.material.color.setHex(0x579eab);}};
}
