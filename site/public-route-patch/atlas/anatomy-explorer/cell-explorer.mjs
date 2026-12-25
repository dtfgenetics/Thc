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
   // Rear hemispheres leave schematic interiors visible; details share their
   // owning organelle's keyboard and raycast selection.
   const detailMeshes=[];
   function addDetail(parent,kind,geo,position,color){
    const id=parent.userData.part,p=resolveCellPart(id);
    const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial(organelleMaterial({...p,color,activeOrganelle:active,viewMode:'all'})));
    mesh.position.set(...position);
    mesh.userData.part=id;mesh.userData.detailColor=color;mesh.userData.detailKind=kind;
    parent.add(mesh);meshes.push(mesh);detailMeshes.push(mesh);return mesh;
   }
   const shell=(w,h)=>new THREE.SphereGeometry(1,w,h,Math.PI,Math.PI);
   const nucleus=add('nucleus',shell(24,18),[1.02,.48,.15],[.39,.37,.32]);
   addDetail(nucleus,'nucleolus',new THREE.SphereGeometry(.34,16,12),[-.12,.12,.04],'#e2b8eb');
   for(const p of [[-1.8,.65,.2],[-1.8,-.64,.12],[1.63,-.52,.17],[.65,1.02,.14]]){
    const chloroplast=add('chloroplast',shell(22,14),p,[.32,.15,.14]);
    for(const x of [-.38,.38])for(const y of [-.23,0,.23]){
     addDetail(chloroplast,'thylakoid',new THREE.CylinderGeometry(.25,.25,.13,12),[x,y,.06],'#a8d56c');
    }
   }
   for(const p of [[.92,-.88,.17],[-.7,1.03,.16]]){
    const mitochondrion=add('mitochondrion',shell(20,14),p,[.22,.1,.1]);
    // A continuous serpentine fold schematically represents the inner membrane.
    const points=Array.from({length:25},(_,i)=>{
     const t=i/24;return new THREE.Vector3(-.78+1.56*t,.48*Math.sin(t*Math.PI*6),.08);
    });
    addDetail(mitochondrion,'cristae',new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.065,5,false),[0,0,0],'#f4c59c');
   }
   host.dataset.cellDetailCounts=JSON.stringify(detailMeshes.reduce((counts,m)=>{
    const key=m.userData.detailKind;counts[key]=(counts[key]||0)+1;return counts;
   },{}));
   const cellBounds=new THREE.Box3().setFromObject(root);
   const cellCenter=cellBounds.getCenter(new THREE.Vector3());
   const cellRadius=cellBounds.getBoundingSphere(new THREE.Sphere()).radius;
   let fittedDistance=0;
   // Do not fit the camera or render against a collapsed scale panel.
   function render(){if(host.clientWidth>0&&host.clientHeight>0)renderer.render(scene,camera);}
   function resize(){
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;camera.aspect=w/h;
    const vertical=THREE.MathUtils.degToRad(camera.fov)/2,horizontal=Math.atan(Math.tan(vertical)*camera.aspect);
    const fit=1.08*cellRadius/Math.sin(Math.min(vertical,horizontal));
    const direction=camera.position.clone().sub(orbit.target).normalize();
    const zoom=fittedDistance?camera.position.distanceTo(orbit.target)/fittedDistance:1;
    orbit.target.copy(cellCenter);
    orbit.minDistance=3;orbit.maxDistance=Math.max(15,fit*2);
    camera.position.copy(cellCenter).addScaledVector(direction,THREE.MathUtils.clamp(fit*zoom,orbit.minDistance,orbit.maxDistance));
    fittedDistance=fit;camera.updateProjectionMatrix();orbit.update();renderer.setSize(w,h,false);
    // Project all eight model-bounds corners at the fitted distance, not merely
    // check that the fit formula is finite. Preserve user zoom on subsequent resizes.
    if(zoom===1){
     camera.updateMatrixWorld(true);
     const projected=[];
     for(const x of [cellBounds.min.x,cellBounds.max.x])for(const y of [cellBounds.min.y,cellBounds.max.y])for(const z of [cellBounds.min.z,cellBounds.max.z]){
      projected.push(new THREE.Vector3(x,y,z).project(camera));
     }
     host.dataset.cellInitialFit=String(projected.every(p=>Math.abs(p.x)<=1&&Math.abs(p.y)<=1&&Math.abs(p.z)<=1));
    }
    render();
   }
   function update(){for(const m of meshes){const p=resolveCellPart(m.userData.part);const spec=organelleMaterial({...p,color:m.userData.detailColor||p.color,activeOrganelle:active,viewMode:focus.checked?'focus':'all'});m.material.opacity=spec.opacity;m.material.transparent=spec.transparent;m.material.depthWrite=!spec.transparent;m.material.emissive.set(spec.emissive);m.material.emissiveIntensity=spec.emissiveIntensity;m.material.needsUpdate=true;}render();}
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
