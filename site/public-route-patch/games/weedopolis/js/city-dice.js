// Original dice presentation; the engine alone determines the result.
const patterns=[[],[[0,0]],[[-1,-1],[1,1]],[[-1,-1],[0,0],[1,1]],[[-1,-1],[1,-1],[-1,1],[1,1]],[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]]];
export function makeDice(THREE,scene){
 const group=new THREE.Group();scene.add(group);group.visible=false;
 const faces=[{axis:'z',sign:1,value:1},{axis:'x',sign:1,value:2},{axis:'y',sign:1,value:3},{axis:'y',sign:-1,value:4},{axis:'x',sign:-1,value:5},{axis:'z',sign:-1,value:6}];
 const dice=[-1,1].map(offset=>{
  const d=new THREE.Group();group.add(d);d.position.x=offset*.65;
  d.add(new THREE.Mesh(new THREE.BoxGeometry(.94,.94,.94),new THREE.MeshStandardMaterial({color:0xf7e8c7,roughness:.45})));
  for(const face of faces)for(const [u,v] of patterns[face.value]){
   const pip=new THREE.Mesh(new THREE.SphereGeometry(.057,8,6),new THREE.MeshStandardMaterial({color:0x21382b}));
   const a=u*.26,b=v*.26,c=face.sign*.477;
   if(face.axis==='x')pip.position.set(c,a,b);else if(face.axis==='y')pip.position.set(a,c,b);else pip.position.set(a,b,c);
   d.add(pip);
  }return d;
 });
 let start=0,values=[1,1],duration=0,rolling=false;
 function settle(d,value){const face=faces.find(f=>f.value===value);const n=new THREE.Vector3();n[face.axis]=face.sign;d.quaternion.setFromUnitVectors(n,new THREE.Vector3(0,1,0));}
 return {roll(result,point,reduced){if(!result.every(v=>Number.isInteger(v)&&v>=1&&v<=6))return;values=[...result];group.position.set(point.x,2.3,point.z);group.visible=true;start=performance.now();duration=reduced?0:650;rolling=true;},update(now){if(!rolling)return;const t=duration?Math.min(1,(now-start)/duration):1;dice.forEach((d,i)=>{if(t<1){d.rotation.set(t*12+i,t*17,t*9);d.position.y=Math.sin(t*Math.PI)*.7;}else{settle(d,values[i]);d.position.y=0;}});if(t===1)rolling=false;},hide(){group.visible=false;rolling=false;},get rolling(){return rolling;}};
}
