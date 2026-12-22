// Lazy rendering of validated tissue outlines with illustrative, non-measured depth.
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
   const meshes=geometry.sections.map((section,i)=>{const geo=new THREE.BufferGeometry(),p=[],front=section.indices,count=section.positions.length/3;
    // Duplicate the validated front vertices on the back plane. Close only the
    // boundary edges, including hole boundaries; internal triangulation edges
    // must not create walls. Keep the front plane at z=0 for reliable picking.
    for(const z of [0,-.13])for(let j=0;j<section.positions.length;j+=3){
     p.push((section.positions[j]-.5)*3.2,(.5-section.positions[j+1])*3.2*210/440,z);
    }
    const indices=[...front],edges=new Map();
    for(let j=0;j<front.length;j+=3){
     const [a,b,c]=front.slice(j,j+3);
     indices.push(c+count,b+count,a+count);
     for(const [u,v] of [[a,b],[b,c],[c,a]]){
      const key=Math.min(u,v)+':'+Math.max(u,v);
      const previous=edges.get(key);
      if(previous)previous.count++;else edges.set(key,{u,v,count:1});
     }
    }
    let walls=0;
    for(const {u,v,count:occurrences} of edges.values())if(occurrences===1){
     indices.push(v,u,u+count,v,u+count,v+count);walls++;
    }
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setIndex(indices);
    geo.computeVertexNormals();geo.computeBoundingBox();
    geo.userData.boundaryWalls=walls;
    const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:colors[i],side:THREE.DoubleSide}));mesh.userData.tissue=section.id;group.add(mesh);return mesh;
   });
   host.dataset.tissueSolidCount=String(meshes.filter(m=>m.geometry.boundingBox.max.z-m.geometry.boundingBox.min.z>.12&&m.geometry.userData.boundaryWalls>0).length);
   host.dataset.tissueBoundaryWalls=String(meshes.reduce((sum,m)=>sum+m.geometry.userData.boundaryWalls,0));
   // Hidden scale panels have no viewport; retain the last valid camera and buffer.
   const render=()=>{if(host.clientWidth>0&&host.clientHeight>0)renderer.render(scene,camera);};
   const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);render();};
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
