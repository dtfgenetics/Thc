// Original fictional cannabis-culture landmarks, not factual strain-origin claims.
export const landmarks={
 'Acapulco Gold':['Golden Hacienda','sun',0xe6bc56],
 'Maui Wowie':['Island Smoke Lounge','palm',0x53b887],
 'Northern Lights':['Aurora Lounge','aurora',0x81e9c7],
 'Jack Herer':['Heritage Seed Library','book',0xcbb879],
 'Durban Poison':['Sunset Sativa Tower','sun',0xf1a450],
 'White Widow':['White Web Conservatory','web',0xf3ffff],
 'Blueberry':['Berry Bud Market','berry',0x626dde],
 'Granddaddy Purple':['Purple Royal Lounge','crown',0xc080ed],
 'Green Crack':['Electric Green Arcade','bolt',0xa8ef39],
 'Pineapple Express':['Pineapple Express Station','pineapple',0xffcd45],
 'Blue Dream':['Dream Cloud Conservatory','cloud',0x99dafa],
 'GSC':['Cookie Jar Club','cookie',0xe6b66c],
 'Cookies & Cream':['Cookies & Cream Lounge','cookie',0xe9e0cb],
 'Gelato':['Gelato Chill Bar','cone',0xf1a4c8],
 'Wedding Cake':['Wedding Cake Pavilion','cake',0xf5e7c8],
 'Runtz':['Rainbow Runtz Market','rainbow',0xf47ab6],
 'Zkittlez':['Rainbow Terp Tower','rainbow',0xf8ce59],
 'Chemdawg':['Chemdawg Research Lab','flask',0x9ce4c4],
 'Sour Diesel':['Diesel Garage','pump',0xd9b453],
 'GG4':['Sticky Resin Workshop','resin',0xe9be63],
 'OG Kush':['Kush Mountain Retreat','mountain',0x80b87b],
 'Permanent Marker':['Marker Art Studio','marker',0xbe92e3],
 'Start Session':['420 City Gateway','leaf',0x91c66d],
 'Trim Jail / Just Visiting':['Trim Jail','bars',0x8d9b9e],
 'Smoke Break':['420 Chill Park','cloud',0x90d6c2],
 'Compliance Check':['Compliance Station','bars',0xdca34e],
 'Indica':['Indica Line','leaf',0x8dbf71],
 'Sativa':['Sativa Line','leaf',0xe6ce63],
 'Hybrid':['Hybrid Line','leaf',0x67b4a0],
 'Autoflower':['Auto Line','leaf',0xb48ee9],
 'Grow Lights':['Light Works','bolt',0xffdf83],
 'Water Works':['Water Works','drop',0x6ebcdb],
 'High Chance':['High Chance Club','star',0xe5bf64],
 'Community Stash':['Community Stash','jar',0x9dcc8b],
 '420 Tax':['420 Tax Office','coin',0xe2c36f],
 'Lab Testing Fee':['Testing Lab','flask',0x98ccc8]
};
export function decorateLandmark(THREE,root,space){
 const [name,motif,color]=landmarks[space.name]||[space.name,'leaf',0xa7c578];
 const material=c=>new THREE.MeshStandardMaterial({color:c,roughness:.65});
 const group=new THREE.Group();group.position.set(0,2.05,0);root.add(group);
 const add=(geo,c,x=0,y=0,z=0)=>{const m=new THREE.Mesh(geo,material(c));m.position.set(x,y,z);group.add(m);return m;};
 const sphere=(r,c,x,y,z)=>add(new THREE.SphereGeometry(r,10,8),c,x,y,z);
 const box=(w,h,d,c,x,y,z)=>add(new THREE.BoxGeometry(w,h,d),c,x,y,z);
 const cone=(r,h,c,x,y,z,n=8)=>add(new THREE.ConeGeometry(r,h,n),c,x,y,z);
 const cylinder=(r,h,c,x,y,z)=>add(new THREE.CylinderGeometry(r,r,h,12),c,x,y,z);
 const ring=(r,c,x,y,z)=>add(new THREE.TorusGeometry(r,.035,6,20),c,x,y,z);
 switch(motif){
 case 'sun':sphere(.26,color,0,.1,0);for(let i=0;i<8;i++){const a=i*Math.PI/4;const ray=box(.07,.18,.06,color,Math.sin(a)*.36,.1+Math.cos(a)*.36,0);ray.rotation.z=-a;}break;
 case 'palm':cylinder(.055,.62,0x88613a,0,.08,0);for(let i=0;i<5;i++){const m=cone(.11,.53,color,Math.cos(i*1.257)*.18,.38,Math.sin(i*1.257)*.18);m.rotation.set(Math.sin(i*1.257)*1.25,0,-Math.cos(i*1.257)*1.25);}break;
 case 'aurora':for(let i=0;i<4;i++){const m=ring(.22+i*.075,[color,0x80b5ef,0xbc8cf2,0x6edfb2][i],0,.1,0);m.rotation.y=i*.35;}break;
 case 'book':for(const s of [-1,1]){const b=box(.32,.39,.09,color,s*.17,.12,0);b.rotation.y=s*.3;}break;
 case 'web':for(let i=0;i<3;i++)ring(.12+i*.1,color,0,.1,0);for(let i=0;i<4;i++){const m=box(.025,.68,.025,color,0,.1,0);m.rotation.z=i*Math.PI/4;}break;
 case 'berry':for(const [x,y,z] of [[-.16,0,0],[.16,0,0],[0,.24,0],[0,.06,.18]])sphere(.17,color,x,y,z);cone(.13,.22,0x56874a,0,.43,0);break;
 case 'crown':cylinder(.28,.16,color,0,-.02,0);for(let i=0;i<5;i++)cone(.09,.23,color,Math.cos(i*1.257)*.23,.17,Math.sin(i*1.257)*.23);break;
 case 'bolt':box(.17,.34,.1,color,.07,.2,0).rotation.z=-.5;box(.17,.34,.1,color,-.07,-.06,0).rotation.z=-.5;break;
 case 'pineapple':sphere(.28,color,0,.05,0).scale.y=1.25;for(let i=0;i<5;i++){const m=cone(.09,.35,0x4b9657,Math.cos(i*1.257)*.09,.48,Math.sin(i*1.257)*.09);m.rotation.z=Math.sin(i*1.257)*.5;}break;
 case 'cloud':for(const [x,y,r] of [[-.24,0,.18],[0,.12,.27],[.24,0,.18]])sphere(r,color,x,y,0);break;
 case 'cookie':{const m=cylinder(.3,.13,color,0,.1,0);m.rotation.x=Math.PI/2;for(const [x,y] of [[-.11,.16],[.1,.23],[.05,-.06],[-.18,-.02]])sphere(.045,0x684b32,x,y,.08);break;}
 case 'cone':cone(.22,.38,0xb68b50,0,-.08,0).rotation.z=Math.PI;sphere(.25,color,0,.24,0);break;
 case 'cake':cylinder(.29,.18,color,0,0,0);cylinder(.21,.18,0xfff6e3,0,.18,0);cylinder(.12,.15,color,0,.34,0);break;
 case 'rainbow':for(let i=0;i<5;i++){const m=add(new THREE.TorusGeometry(.16+i*.05,.024,6,18,Math.PI),[0x7a88e8,0x5ac6a1,0xeed45c,0xf39d55,0xe4819c][i],0,0,0);m.rotation.z=0;}break;
 case 'flask':sphere(.23,color,0,0,0);cylinder(.085,.31,color,0,.25,0);ring(.1,0xe1f2ed,0,.41,0).rotation.x=Math.PI/2;break;
 case 'pump':box(.29,.47,.19,color,0,.1,0);box(.18,.13,.025,0x203c39,0,.2,.11);ring(.16,0x34493f,.22,.02,0);break;
 case 'resin':for(let i=0;i<3;i++)sphere(.14,color,(i-1)*.2,.07+i*.05,0);break;
 case 'mountain':cone(.32,.62,color,-.1,.12,0,4);cone(.24,.44,0xb8d4ad,.22,.04,0,4);break;
 case 'marker':cylinder(.09,.65,color,0,.1,0).rotation.z=-.55;cone(.09,.17,0x303b39,.19,-.22,0).rotation.z=2.59;break;
 case 'bars':for(let i=-2;i<=2;i++)box(.045,.49,.07,color,i*.12,.1,0);box(.58,.06,.07,color,0,.32,0);box(.58,.06,.07,color,0,-.14,0);break;
 case 'drop':sphere(.23,color,0,.02,0);cone(.17,.28,color,0,.27,0);break;
 case 'star':for(let i=0;i<5;i++){const a=i*2*Math.PI/5;const m=cone(.12,.3,color,Math.sin(a)*.16,.1+Math.cos(a)*.16,0,4);m.rotation.z=-a;}break;
 case 'jar':cylinder(.22,.36,color,0,.07,0);cylinder(.24,.09,0xd5cba8,0,.3,0);break;
 case 'coin':cylinder(.28,.09,color,0,.1,0).rotation.x=Math.PI/2;break;
 default:for(let i=-3;i<=3;i++){const m=sphere(.12,color,Math.sin(i*.45)*.2,.18+Math.cos(i*.45)*.1,0);m.scale.set(.6,2.1, .35);m.rotation.z=-i*.45;}box(.035,.32,.035,color,0,-.08,0);break;
 }
 // Physical storefront nameplate, independent of screen-space price labels.
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#142e24';ctx.fillRect(0,0,512,128);ctx.strokeStyle='#dfc778';ctx.lineWidth=8;ctx.strokeRect(5,5,502,118);
 ctx.fillStyle='#f9edd0';ctx.font='bold 30px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(name,256,64,480);
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.85,.46),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
 sign.position.set(0,1.93,.77);root.add(sign);
 const neon=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.18,roughness:.45});
 const frame=new THREE.Group();root.add(frame);
 for(const y of [1.68,2.18]){const m=new THREE.Mesh(new THREE.BoxGeometry(1.93,.045,.045),neon);m.position.set(0,y,.80);frame.add(m);}
 for(const x of [-.95,.95]){const m=new THREE.Mesh(new THREE.BoxGeometry(.045,.50,.045),neon);m.position.set(x,1.93,.80);frame.add(m);}
 return {name,motif,group,neon,update(now,active,reduced){group.rotation.y=reduced?0:now*.00035;group.position.y=2.05+(active&&!reduced?Math.sin(now*.004)*.08:0);}};
}
