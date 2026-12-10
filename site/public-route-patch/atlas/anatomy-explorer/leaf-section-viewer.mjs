// Lazy rendering of validated, offline-generated planar tissue geometry.
import {leafRegions} from './leaf-regions.mjs';
import {createAtlasTapTracker} from './atlas-tap-tracker.mjs?v=1';
export {createAtlasTapTracker as createLeafTapTracker};
const launch=document.getElementById('leaf-3d-launch'),host=document.getElementById('leaf-3d-host'),focus=document.getElementById('leaf-3d-focus');
if(launch&&host&&focus){
 let active=leafRegions[0].id,view=null,loading=false;
 document.addEventListener('atlas:leaf-selection',e=>{if(leafRegions.some(r=>r.id===e.detail)){active=e.detail;view?.update();}});
 focus.addEventListener('change',()=>view?.update());
 launch.addEventListener('click',async()=>{
  if(view||loading)return;loading=true;launch.disabled=true;host.textContent='Loading section…';
  let renderer,orbit,observer,scene,resizeFallback;
  const cleanup=()=>{observer?.disconnect();if(resizeFallback)window.removeEventListener('resize',resizeFallback);orbit?.dispose();scene?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});renderer?.dispose();renderer?.domElement.remove();};
  try{
   const [THREE,{OrbitControls},{default:geometry}]=await Promise.all([import('three'),import('three/addons/controls/OrbitControls.js'),import('./leaf-section-geometry.mjs')]);
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));scene=new THREE.Scene();
   const camera=new THREE.PerspectiveCamera(38,1,.1,40);camera.position.set(0,0,5.5);orbit=new OrbitControls(camera,renderer.domElement);orbit.enablePan=false;orbit.minDistance=3;orbit.maxDistance=12;
   const group=new THREE.Group();scene.add(group);const colors=['#bdd6a4','#5f9f68','#80b77a','#b2ce97','#609c73','#182d25'];
   const meshes=geometry.sections.map((section,i)=>{const geo=new THREE.BufferGeometry(),p=new Float32Array(section.positions.length);
    for(let j=0;j<p.length;j+=3){p[j]=(section.positions[j]-.5)*3.2;p[j+1]=(.5-section.positions[j+1])*3.2*210/440;p[j+2]=section.positions[j+2];}
    geo.setAttribute('position',new THREE.BufferAttribute(p,3));geo.setIndex(section.indices);
    const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:colors[i],side:THREE.DoubleSide}));mesh.userData.tissue=section.id;group.add(mesh);return mesh;
   });
   const render=()=>renderer.render(scene,camera);
   const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);render();};
   const update=()=>{for(const [i,mesh] of meshes.entries()){const selected=mesh.userData.tissue===active;mesh.visible=!focus.checked||selected;mesh.material.color.set(selected?'#edc977':colors[i]);}render();};
   renderer.domElement.setAttribute('aria-label','Rotatable conceptual leaf tissue section. Use the tissue buttons for keyboard selection.');
   const taps=createAtlasTapTracker();
   renderer.domElement.addEventListener('pointerdown',e=>taps.down(e));
   renderer.domElement.addEventListener('pointermove',e=>taps.move(e));
   renderer.domElement.addEventListener('pointercancel',()=>taps.cancel());
   renderer.domElement.addEventListener('pointerup',e=>{if(!taps.up(e))return;const rect=renderer.domElement.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);const hit=ray.intersectObjects(meshes.filter(m=>m.visible),false)[0];if(hit)document.dispatchEvent(new CustomEvent('atlas:leaf-select',{detail:hit.object.userData.tissue}));
   });
   renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();cleanup();view=null;host.textContent='Graphics unavailable. Use the 2D tissue diagram.';launch.disabled=false;launch.hidden=false;});
   host.replaceChildren(renderer.domElement);orbit.addEventListener('change',render);if(typeof ResizeObserver==='function'){observer=new ResizeObserver(resize);observer.observe(host);}else{resizeFallback=resize;window.addEventListener('resize',resizeFallback);}
   view={update};resize();update();launch.hidden=true;
  }catch{cleanup();view=null;host.textContent='3D unavailable. The 2D tissue diagram and descriptions remain usable.';launch.disabled=false;launch.hidden=false;}
  finally{loading=false;}
 });
}
