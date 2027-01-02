import { buildSignatureArchitecture } from './city-signature-architecture.js';
// Original procedural Strain City architecture. All dimensions are in board units.
export const profiles={
 'Acapulco Gold':['estate',0xc39b42,0xf4db88],
 'Maui Wowie':['pavilion',0x4b9c87,0xffc174],
 'Northern Lights':['observatory',0x536fba,0x99ffe4],
 'Jack Herer':['library',0x496c46,0xd8bb79],
 'Durban Poison':['tower',0xc18145,0xe8c08c],
 'White Widow':['greenhouse',0xd4e4e6,0xffffff],
 'Blueberry':['market',0x475bb2,0xaab9ff],
 'Granddaddy Purple':['estate',0x78449b,0xe4b2f3],
 'Green Crack':['laboratory',0x69a632,0xd9f57c],
 'Pineapple Express':['pavilion',0xe6ae38,0x5bb66a],
 'Blue Dream':['greenhouse',0x369aca,0x9bdffd],
 'GSC':['market',0xaa754e,0xe9c997],
 'Cookies & Cream':['library',0x674737,0xf3e1ba],
 'Gelato':['pavilion',0xce77ae,0xc3e9e5],
 'Wedding Cake':['estate',0xe2d6b7,0xfff4e0],
 'Runtz':['market',0xd65f8b,0x6dc7db],
 'Zkittlez':['tower',0x8759b9,0xefc34f],
 'Chemdawg':['laboratory',0x487c70,0xa1e4cf],
 'Sour Diesel':['laboratory',0x5a6f3c,0xf0cc65],
 'GG4':['tower',0x54765b,0xb5c9b4],
 'OG Kush':['greenhouse',0x286a46,0xc2db83],
 'Permanent Marker':['observatory',0x3e3d63,0xc39be9]
};
export function buildLocation(THREE,root,space){
 const [kind,color,accent]=profiles[space.name]||[space.type,space.color||0x92a58a,0xf2d888];
 const materials=new Map();
 const material=c=>{if(!materials.has(c))materials.set(c,new THREE.MeshStandardMaterial({color:c,roughness:.72}));return materials.get(c);};
 const add=(g,c,x,y,z)=>{const m=new THREE.Mesh(g,material(c));m.position.set(x,y,z);root.add(m);return m;};
 const box=(w,h,d,c,x,y,z)=>add(new THREE.BoxGeometry(w,h,d),c,x,y,z);
 const cyl=(a,b,h,c,x,y,z,n=12)=>add(new THREE.CylinderGeometry(a,b,h,n),c,x,y,z);
 const dome=(r,c,x,y,z)=>add(new THREE.SphereGeometry(r,16,8,0,Math.PI*2,0,Math.PI/2),c,x,y,z);
 const windows=(y,z)=>{for(const x of [-.42,0,.42])box(.26,.31,.035,0xb9e9e8,x,y,z);};
 const roof=(h)=>{const m=add(new THREE.ConeGeometry(1.01,.54,4),accent,0,h,0);m.rotation.y=Math.PI/4;};
 box(1.68,.12,1.55,0x687d65,0,.28,0);
 switch(kind){
 case 'estate':box(1.35,.95,1.15,color,0,.8,0);roof(1.57);windows(.94,.59);for(const x of [-.65,.65])cyl(.07,.09,.85,accent,x,.78,.72);break;
 case 'greenhouse':box(1.45,.82,1.12,0x8cc9c6,0,.75,0);const glass=add(new THREE.CylinderGeometry(.57,.57,1.48,12,1,false,0,Math.PI),accent,0,1.17,0);glass.rotation.z=Math.PI/2;for(const x of [-.66,-.22,.22,.66])box(.035,.92,1.15,color,x,.77,0);break;
 case 'observatory':cyl(.65,.72,.95,color,0,.8,0);dome(.67,accent,0,1.28,0);box(.14,.5,.7,0x354d5a,0,1.55,.4);break;
 case 'tower':box(1.15,1.5,1.02,color,0,1.08,0);box(1.27,.13,1.15,accent,0,1.88,0);windows(.72,.53);windows(1.28,.53);break;
 case 'library':box(1.48,1.05,1.12,color,0,.86,0);box(1.62,.18,1.25,accent,0,1.48,0);for(const x of [-.6,-.2,.2,.6])box(.09,.88,.12,accent,x,.83,.65);break;
 case 'market':box(1.45,.83,1.08,color,0,.75,0);for(let i=0;i<6;i++)box(.24,.12,.55,i%2?accent:color,-.6+i*.24,1.2,.74);windows(.77,.55);break;
 case 'pavilion':for(const x of [-.61,.61])for(const z of [-.48,.48])cyl(.065,.075,.87,color,x,.78,z);roof(1.45);cyl(.45,.45,.35,accent,0,.52,0);break;
 case 'laboratory':box(1.4,.95,1.12,color,0,.8,0);for(const x of [-.44,.44])cyl(.17,.17,.55,accent,x,1.51,0);windows(.82,.57);break;
 case 'category':box(1.5,.73,1.1,color,0,.7,0);box(1.65,.15,1.25,accent,0,1.16,0);for(const x of [-.5,.5])box(.18,.56,.18,0x354947,x,.62,.67);break;
 case 'utility':cyl(.52,.61,.9,color,0,.8,0);cyl(.55,.55,.15,accent,0,1.31,0);box(.16,.8,.16,accent,.68,.74,0);break;
 case 'corner':box(1.45,.45,1.24,color,0,.55,0);for(const x of [-.58,.58])cyl(.1,.13,1.0,accent,x,.85,0);box(1.5,.16,.3,accent,0,1.4,0);break;
 default:box(1.25,.65,1.05,color,0,.65,0);box(.94,.36,.1,accent,0,1.06,.42);
 }
 buildSignatureArchitecture(THREE,root,space.name,color,accent);
 return kind;
}
