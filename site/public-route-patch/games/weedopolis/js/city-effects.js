import {captureCityState,deriveCityEvents} from './city-events.js';
// Presentation-only effects from authoritative state changes; no game rule mutations.
export function createCityEffects(THREE,scene){
 const root=new THREE.Group();scene.add(root);
 const geometry=new THREE.CylinderGeometry(.09,.09,.035,10);
 const material=new THREE.MeshStandardMaterial({color:0xf4cf65,metalness:.45,roughness:.35});
 const buildMaterial=new THREE.MeshStandardMaterial({color:0x82d5a0,metalness:.1,roughness:.55});
 const pool=Array.from({length:40},()=>{const m=new THREE.Mesh(geometry,material);m.visible=false;root.add(m);return m;});
 let bursts=[],snapshot=null;
 function sync(state,point,now,reduced){
  const current=captureCityState(state);
  const events=deriveCityEvents(snapshot,current);snapshot=current;
  if(!reduced)for(const event of events.filter(e=>e.delta>0||['purchase','transfer','construction','victory'].includes(e.kind))){
   const p=point(event.position);bursts.push({x:p.x,z:p.z,start:now,count:event.win?24:event.kind==='construction'?12:8,kind:event.kind});
  }
  bursts=bursts.slice(-5);return events;
 }
 function update(now){let n=0;bursts=bursts.filter(b=>now-b.start<1000);for(const b of bursts){const t=Math.max(0,(now-b.start)/1000);for(let i=0;i<b.count&&n<pool.length;i++){const m=pool[n++],a=i*2.39996;m.visible=true;m.material=b.kind==='construction'?buildMaterial:material;m.position.set(b.x+Math.cos(a)*t*1.5,.6+Math.sin(t*Math.PI)*2,b.z+Math.sin(a)*t*1.5);m.rotation.set(t*6+i,t*4,0);}}for(;n<pool.length;n++)pool[n].visible=false;}
 function clear(){bursts=[];snapshot=null;pool.forEach(m=>m.visible=false);}
 return {sync,update,clear};
}
