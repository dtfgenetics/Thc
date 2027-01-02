// Original fictional festival and Premium Line scenery; decorative only.
export function buildFestival(THREE,scene){
 const root=new THREE.Group();root.name='420 Central Park';scene.add(root);
 const add=(parent,geo,color,x,y,z)=>{const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.75}));m.position.set(x,y,z);parent.add(m);return m;};
 const box=(p,w,h,d,c,x,y,z)=>add(p,new THREE.BoxGeometry(w,h,d),c,x,y,z);
 const sphere=(p,r,c,x,y,z)=>add(p,new THREE.SphereGeometry(r,10,8),c,x,y,z);
 const sign=(p,text,w,x,y,z)=>{
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const c=canvas.getContext('2d');
  c.fillStyle='#1b3529';c.fillRect(0,0,512,128);c.strokeStyle='#e4c56b';c.lineWidth=8;c.strokeRect(5,5,502,118);c.fillStyle='#fff0cb';c.font='bold 44px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,64,475);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,w/4),new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));m.position.set(x,y,z);p.add(m);
 };
 const stage=new THREE.Group();stage.position.set(-7.5,0,-6.8);root.add(stage);
 box(stage,4,.3,2.7,0x55483a,0,.24,0);
 box(stage,4.1,.18,2.8,0x35493d,0,2.45,0);
 for(const x of [-1.85,1.85]){box(stage,.13,2.2,.13,0xa7b1a1,x,1.3,-1.1);box(stage,.52,1.1,.48,0x24362e,x,.94,.8);}
 box(stage,3.5,1.45,.12,0x65517f,0,1.28,-1.23);sign(stage,'420 CENTRAL STAGE',3.8,0,2.1,1.05);
 const lights=[];for(let i=0;i<5;i++){const m=sphere(stage,.12,[0xe9bb56,0x8cdb92,0xb68bdf,0x78c9df,0xe8a36b][i],-1.35+i*.67,2.23,.8);m.material.emissive.copy(m.material.color);lights.push(m);}
 const trucks=[['MUNCHIE WAGON',0xd9a94e,7.5,-6.5],['CHILL & GRILL',0x6aaa8d,7.5,6.5]];
 for(const [name,color,x,z] of trucks){const g=new THREE.Group();g.position.set(x,0,z);root.add(g);box(g,2.8,.9,1.45,color,0,.8,0);box(g,.85,.68,1.39,0xb7dce0,1.02,1.17,0);box(g,1.4,.45,.06,0x29463a,-.55,1.02,.75);box(g,1.65,.08,.8,0xf4dfa1,-.55,1.35,1.03);for(const a of [-.9,.9])for(const b of [-.68,.68]){const m=add(g,new THREE.CylinderGeometry(.23,.23,.12,12),0x293633,a,.27,b);m.rotation.x=Math.PI/2;}sign(g,name,2.3,0,1.57,.76);}
 const lounge=new THREE.Group();lounge.position.set(-7.4,0,6.7);root.add(lounge);box(lounge,3.5,.12,2.6,0xc8b691,0,.16,0);for(const x of [-1.25,1.25]){box(lounge,.6,.35,1.6,0x9b79bd,x,.37,0);box(lounge,.2,.75,1.6,0x71548e,x*1.2,.55,0);}box(lounge,1.2,.3,1.2,0x557a5c,0,.34,0);sign(lounge,'CHILL ZONE',2.3,0,1.1,-.95);
 // Decorative rail loop lies inside the board; it never changes token routes.
 for(const side of [-1,1])for(const offset of [-.28,.28]){box(root,18.5,.045,.06,0xa7a99e,0,.16,side*9.4+offset);box(root,.06,.045,18.5,0xa7a99e,side*9.4+offset,.16,0);}
 const trains=[];
 for(const [i,color] of [0x79b57b,0xe2bd60,0x69b9b4,0xac86d8].entries()){
  const g=new THREE.Group();root.add(g);box(g,1.45,.48,.72,color,0,.45,0);box(g,1.05,.3,.68,0xc3dce0,-.05,.83,0);box(g,.12,.14,.5,0xf9e6a7,.78,.53,0);for(const x of [-.45,.45])for(const z of [-.32,.32])sphere(g,.14,0x25372d,x,.23,z);trains.push(g);
 }
 const point=t=>{const n=((t%4)+4)%4,s=Math.floor(n),f=n-s,L=9.4;return [{x:-L+2*L*f,z:L,yaw:0},{x:L,z:L-2*L*f,yaw:Math.PI/2},{x:L-2*L*f,z:-L,yaw:Math.PI},{x:-L,z:-L+2*L*f,yaw:-Math.PI/2}][s];};
 return {root,update(now,reduced){trains.forEach((g,i)=>{const p=point(i+(reduced?0:now/15000));g.position.set(p.x,0,p.z);g.rotation.y=p.yaw;});lights.forEach((m,i)=>m.material.emissiveIntensity=reduced?.5:.35+.3*Math.sin(now*.002+i));}};
}
