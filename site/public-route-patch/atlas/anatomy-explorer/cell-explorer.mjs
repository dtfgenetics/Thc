import {createAtlasTapTracker} from './atlas-tap-tracker.mjs?v=1';
import {deformSurface} from './cell-surface.mjs';
import {cellParts,resolveCellPart} from './cell-parts.mjs';
import {organelleMaterial} from './vendor/cellbook/material-policy.mjs';
const launch=document.getElementById('cell-3d-launch'),host=document.getElementById('cell-3d-host'),controls=document.getElementById('cell-parts'),status=document.getElementById('cell-status'),focus=document.getElementById('cell-focus');
if(launch&&host&&controls&&status&&focus){
 let active='vacuole',view=null,loading=false;
 function select(id){const p=resolveCellPart(id);if(!p)return;active=id;status.textContent=p.label+' — '+p.description;for(const b of controls.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.part===id));view?.update();}
 for(const p of cellParts){const b=document.createElement('button');b.type='button';b.dataset.part=p.id;b.textContent=p.label;b.addEventListener('click',()=>select(p.id));controls.append(b);}
 focus.addEventListener('change',()=>view?.update());select(active);
 launch.addEventListener('click',async()=>{
  if(view||loading)return;loading=true;launch.disabled=true;host.textContent='Loading the 3D model…';
  let renderer,orbit,observer,scene,resizeFallback;
  function cleanup(){observer?.disconnect();if(resizeFallback)window.removeEventListener('resize',resizeFallback);orbit?.dispose();scene?.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});renderer?.dispose();renderer?.domElement.remove();}
  try{
   const THREE=await import('three');const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));scene=new THREE.Scene();
   const camera=new THREE.PerspectiveCamera(38,1,.1,60);camera.position.set(0,0,8.5);
   orbit=new OrbitControls(camera,renderer.domElement);orbit.enablePan=false;orbit.minDistance=5;orbit.maxDistance=15;
   const root=new THREE.Group();scene.add(root);scene.add(new THREE.HemisphereLight(0xffffff,0x435149,2));const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(4,6,7);scene.add(light);
   const meshes=[];
   function add(id,geo,pos,scale=[1,1,1]){const p=resolveCellPart(id);if(id==='nucleus'||id==='chloroplast'||id==='mitochondrion')deformSurface(geo,{amplitude:id==='nucleus'?.025:.045,offset:id==='chloroplast'?23:17});const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial(organelleMaterial({...p,activeOrganelle:active,viewMode:'all'})));mesh.position.set(...pos);mesh.scale.set(...scale);mesh.userData.part=id;root.add(mesh);meshes.push(mesh);return mesh;}
   // Open-front frame gives a readable cutaway without claiming a true section.
   for(const [id,w,h,d] of [['wall',4.7,2.7,.55],['membrane',4.38,2.38,.47]]){
    const t=id==='wall'?.12:.055;
    for(const y of [-h/2,h/2])add(id,new THREE.BoxGeometry(w,t,d),[0,y,0]);
    for(const x of [-w/2,w/2])add(id,new THREE.BoxGeometry(t,h,d),[x,0,0]);
   }
   add('vacuole',new THREE.SphereGeometry(1,28,20),[-.42,-.02,.02],[1.25,.9,.31]);
   add('nucleus',new THREE.SphereGeometry(1,24,18),[1.02,.48,.15],[.39,.37,.32]);
   for(const p of [[-1.8,.65,.2],[-1.8,-.64,.12],[1.63,-.52,.17],[.65,1.02,.14]])add('chloroplast',new THREE.SphereGeometry(1,22,14),p,[.32,.15,.14]);
   for(const p of [[.92,-.88,.17],[-.7,1.03,.16]])add('mitochondrion',new THREE.SphereGeometry(1,20,14),p,[.22,.1,.1]);
   function render(){renderer.render(scene,camera);}
   function resize(){const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);render();}
   function update(){for(const m of meshes){const p=resolveCellPart(m.userData.part);const spec=organelleMaterial({...p,activeOrganelle:active,viewMode:focus.checked?'focus':'all'});m.material.opacity=spec.opacity;m.material.transparent=spec.transparent;m.material.depthWrite=!spec.transparent;m.material.emissive.set(spec.emissive);m.material.emissiveIntensity=spec.emissiveIntensity;m.material.needsUpdate=true;}render();}
   renderer.domElement.setAttribute('aria-label','Interactive schematic plant cell; tap a structure or use organelle buttons for keyboard selection');
   const taps=createAtlasTapTracker();
   renderer.domElement.addEventListener('pointerdown',e=>taps.down(e));
   renderer.domElement.addEventListener('pointermove',e=>taps.move(e));
   renderer.domElement.addEventListener('pointercancel',()=>taps.cancel());
   renderer.domElement.addEventListener('pointerup',e=>{
    if(!taps.up(e))return;
    const rect=renderer.domElement.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);
    // In focus mode, faded surrounding structures must not obscure the selected organelle.
    const targets=meshes.filter(m=>m.visible&&(!focus.checked||m.userData.part===active));
    const hit=ray.intersectObjects(targets,false)[0];
    if(hit)select(hit.object.userData.part);
   });
   renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();cleanup();view=null;host.textContent='Graphics unavailable. Organelle descriptions remain available.';launch.disabled=false;launch.hidden=false;});
   host.replaceChildren(renderer.domElement);orbit.addEventListener('change',render);if(typeof ResizeObserver==='function'){observer=new ResizeObserver(resize);observer.observe(host);}else{resizeFallback=resize;window.addEventListener('resize',resizeFallback);}
   view={update};resize();update();launch.hidden=true;
  }catch{cleanup();view=null;host.textContent='3D unavailable on this device. Explore the organelle descriptions below.';launch.disabled=false;}
  finally{loading=false;}
 });
}
