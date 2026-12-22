// Lightweight, orthographic ball-and-stick view of reviewed RDKit conformers.
const NS='http://www.w3.org/2000/svg';
const keyPattern=/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/;
const hashPattern=/^[a-f0-9]{64}$/;
export function decodeModel(row){
  if(!Array.isArray(row)||row.length!==4||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row[0])||!keyPattern.test(row[1])||!hashPattern.test(row[2])||typeof row[3]!=='string'||row[3].length>20000)throw Error('Invalid model record');
  const bytes=Uint8Array.from(atob(row[3]),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);
  const n=bytes[0];if(!n||n>150||bytes.length<2+7*n)throw Error('Invalid atom count');
  const atoms=[];let p=1;
  for(let i=0;i<n;i++,p+=7){const z=bytes[p];if(![6,8].includes(z))throw Error('Unsupported atom');atoms.push({z,x:view.getInt16(p+1,true)/100,y:view.getInt16(p+3,true)/100,z3:view.getInt16(p+5,true)/100});}
  const m=bytes[p++];if(!m||bytes.length!==p+3*m)throw Error('Invalid bond count');
  const bonds=[],seen=new Set();for(let i=0;i<m;i++,p+=3){const a=bytes[p],b=bytes[p+1],order=bytes[p+2]/2,k=[a,b].sort((x,y)=>x-y).join(':');if(a>=n||b>=n||a===b||![1,1.5,2,3].includes(order)||seen.has(k))throw Error('Invalid bond');seen.add(k);bonds.push({a,b,order});}
  return {id:row[0],inchikey:row[1],sourceSha256:row[2],atoms,bonds};
}
export function modelFor(data,record){
  if(data?.schemaVersion!==1||data.coordinateUnit!=='0.01 angstrom'||!Array.isArray(data.records)||record?.identityStatus!=='verified'||!record.canonicalSmiles||data.workflowRun!==record.structureValidation?.workflowRun)return null;
  const matches=data.records.filter(r=>r[0]===record.id);if(matches.length!==1||matches[0][1]!==record.inchikey)return null;
  return decodeModel(matches[0]);
}
export function projectModel(model,pitch=0.35,yaw=0.55){
  if(!Number.isFinite(pitch)||!Number.isFinite(yaw))throw Error('Invalid rotation');
  const n=model.atoms.length,mean=model.atoms.reduce((s,a)=>[s[0]+a.x/n,s[1]+a.y/n,s[2]+a.z3/n],[0,0,0]);
  const centered=model.atoms.map(a=>({z:a.z,x:a.x-mean[0],y:a.y-mean[1],z3:a.z3-mean[2]}));
  const radius=Math.max(0.1,...centered.map(a=>Math.hypot(a.x,a.y,a.z3))),scale=109/radius;
  return centered.map(a=>{const x=a.x*Math.cos(yaw)+a.z3*Math.sin(yaw),z=-a.x*Math.sin(yaw)+a.z3*Math.cos(yaw),y=a.y*Math.cos(pitch)-z*Math.sin(pitch),depth=a.y*Math.sin(pitch)+z*Math.cos(pitch);return {x:160+x*scale,y:135-y*scale,depth,z:a.z};});
}
let dataPromise;
function loadData(){if(!dataPromise)dataPromise=fetch(new URL('./data/terpene-models-v1.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Model data unavailable');return r.json();}).catch(e=>{dataPromise=null;throw e;});return dataPromise;}
function html(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
function svgEl(tag,attrs){const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;}
function mount(panel,model,record){
  const svg=svgEl('svg',{viewBox:'0 0 320 270',role:'img','aria-label':`Rotatable computed molecular model of ${record.canonicalName}`,width:'100%'});
  svg.style.touchAction='none';svg.style.maxWidth='480px';svg.style.display='block';svg.style.margin='auto';
  const controls=html('div');controls.className='record-actions';let pitch=0.35,yaw=0.55;
  function draw(){const points=projectModel(model,pitch,yaw),shapes=[];
    for(const {a,b,order} of model.bonds){const p=points[a],q=points[b],len=Math.hypot(q.x-p.x,q.y-p.y)||1,dx=-(q.y-p.y)/len,dy=(q.x-p.x)/len,offsets=order===1?[0]:order===3?[-4,0,4]:[-2.2,2.2];
      for(let i=0;i<offsets.length;i++){const o=offsets[i];shapes.push({depth:(p.depth+q.depth)/2,node:svgEl('line',{x1:p.x+dx*o,y1:p.y+dy*o,x2:q.x+dx*o,y2:q.y+dy*o,stroke:'#718096','stroke-width':order===1?5:2.6,'stroke-linecap':'round',...(order===1.5&&i===1?{'stroke-dasharray':'4 4'}:{})})});}}
    for(const p of points){const group=svgEl('g',{});group.append(svgEl('circle',{cx:p.x,cy:p.y,r:p.z===8?9:7,fill:p.z===8?'#b91c1c':'#374151',stroke:'#fff','stroke-width':1}));if(p.z===8){const t=svgEl('text',{x:p.x,y:p.y+3,fill:'#fff','font-size':9,'font-family':'sans-serif','text-anchor':'middle'});t.textContent='O';group.append(t);}shapes.push({depth:p.depth,node:group});}
    svg.replaceChildren(...shapes.sort((a,b)=>a.depth-b.depth).map(s=>s.node));}
  function rotate(x,y){pitch=(pitch+x)%(2*Math.PI);yaw=(yaw+y)%(2*Math.PI);draw();}
  for(const [label,action] of [['Rotate left',()=>rotate(0,-0.28)],['Rotate right',()=>rotate(0,0.28)],['Tilt up',()=>rotate(-0.28,0)],['Tilt down',()=>rotate(0.28,0)],['Reset',()=>{pitch=0.35;yaw=0.55;draw();}]]){const b=html('button',label);b.type='button';b.addEventListener('click',action);controls.append(b);}
  let drag=null;svg.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};svg.setPointerCapture(e.pointerId);});
  svg.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;rotate((e.clientY-drag.y)*0.012,(e.clientX-drag.x)*0.012);drag.x=e.clientX;drag.y=e.clientY;});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
  const caption=html('p','Computed RDKit ETKDGv3 conformer; not experimental or energy optimized. Hydrogens omitted. Carbon: dark gray; oxygen: red (O). Parallel lines represent multiple bonds; dashed lines represent aromatic bonds. Drag or use the rotation buttons.');
  panel.replaceChildren(svg,controls,caption);draw();
}
export function bindMolecularViewer(details,record){
  if(!details)return;const panel=details.querySelector('[data-model-panel]');if(!panel)return;let started=false;
  details.addEventListener('toggle',async()=>{if(!details.open||started)return;started=true;panel.textContent='Loading validated model…';try{const model=modelFor(await loadData(),record);if(!details.isConnected)return;if(!model){panel.textContent='No validated 3D model is available for this chemical identity.';return;}mount(panel,model,record);}catch{if(details.isConnected)panel.textContent='3D model unavailable. Close and reopen to retry; the 2D record remains available.';started=false;}});
}
