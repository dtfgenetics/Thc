(() => {
 const KEY='dtf.atlas.study-progress.v1';
 const root=document.querySelector('[data-paths-root]');
 const status=document.querySelector('[data-storage-status]');
 const exportButton=document.querySelector('[data-export]');
 const resetButton=document.querySelector('[data-reset]');
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const read=()=>{
  try{
   const raw=localStorage.getItem(KEY);
   if(raw===null||raw===undefined)return {visited:[],completed:[]};
   const x=JSON.parse(raw);
   if(!x||!Array.isArray(x.visited)||!Array.isArray(x.completed))return null;
   return {visited:[...new Set(x.visited)],completed:[...new Set(x.completed)]};
  }catch{return null}
 };
 const updateStorageControls=state=>{
  exportButton.disabled=resetButton.disabled=!state;
  status.textContent=state?'':'Saved progress could not be read. You can still open any study path; no progress was changed.';
 };
 async function render(){
  const [systemsRes,pathsRes]=await Promise.all([fetch('/atlas/data/systems.json',{cache:'no-store'}),fetch('/atlas/data/study-paths-v1.json',{cache:'no-store'})]);
  if(!systemsRes.ok||!pathsRes.ok)throw new Error('Study data unavailable.');
  const {systems}=await systemsRes.json(), {paths}=await pathsRes.json();
  if(!Array.isArray(systems)||!Array.isArray(paths))throw new Error('Invalid Atlas study data format.');
  const byId=new Map(systems.map(system=>[system.id,system]));
  for(const path of paths){
   if(!Array.isArray(path.systems)||path.systems.length===0||path.systems.some(id=>!byId.has(id))){
    throw new Error('A guided path refers to a missing system.');
   }
  }
  const state=read();
  const complete=new Set((state?.completed||[]).filter(id=>byId.has(id)));
  const visited=new Set((state?.visited||[]).filter(id=>byId.has(id)));
  document.querySelector('[data-visited]').textContent=state?visited.size:'—';
  document.querySelector('[data-completed]').textContent=state?complete.size:'—';
  document.querySelector('[data-paths]').textContent=state?paths.filter(path=>path.systems.every(id=>complete.has(id))).length:'—';
  updateStorageControls(state);
  root.innerHTML=paths.map(path=>{
   const done=path.systems.filter(id=>complete.has(id)).length;
   const pct=Math.round(done/path.systems.length*100);
   const next=byId.get(path.systems.find(id=>!complete.has(id)));
   const began=path.systems.some(id=>complete.has(id)||visited.has(id));
   const summary=state?done+'/'+path.systems.length+' systems complete':'Progress unavailable';
   const bar=state?'<div class="track" role="progressbar" aria-label="'+esc(path.title)+' progress" aria-valuemin="0" aria-valuemax="'+path.systems.length+'" aria-valuenow="'+done+'"><span style="width:'+pct+'%"></span></div>':'';
   const action=!state?'':next?'<p><a class="button" href="'+esc(next.route)+'">'+(began?'Continue: ':'Start: ')+esc(next.title)+'</a></p>':'<p><strong>Path complete</strong></p>';
   const links=path.systems.map(id=>{
    const system=byId.get(id);
    const cls=complete.has(id)?'done':visited.has(id)?'visited':'';
    return '<a class="system '+cls+'" href="'+esc(system.route)+'"><span><strong>'+esc(system.title)+'</strong><br><small>'+esc(system.category)+'</small></span><b>'+(complete.has(id)?'Complete ✓':visited.has(id)?'Visited':'Open')+'</b></a>';
   }).join('');
   return '<article class="path"><small>'+summary+'</small><h2>'+esc(path.title)+'</h2><p>'+esc(path.summary)+'</p>'+bar+action+'<div class="systems">'+links+'</div><p><strong>Outcome:</strong> '+esc(path.outcome)+'</p></article>';
  }).join('');
 }
 const safeRender=()=>render().catch(err=>{
  root.innerHTML='<div class="empty" role="alert">Study dashboard could not load. '+esc(err.message)+' <button class="button" type="button" data-retry>Retry loading</button></div>';
  root.querySelector('[data-retry]').addEventListener('click',safeRender);
 });
 exportButton.addEventListener('click',()=>{
  const state=read();
  if(!state){updateStorageControls(null);return}
  const payload={format:'DTF Atlas Study Progress',version:1,exportedAt:new Date().toISOString(),...state};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='dtf-atlas-study-progress-'+new Date().toISOString().slice(0,10)+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 resetButton.addEventListener('click',()=>{
  if(!read()){updateStorageControls(null);return}
  if(!confirm('Reset all local Atlas study progress on this device?'))return;
  try{localStorage.removeItem(KEY)}catch{
   status.textContent='Could not reset device storage. Your saved progress was not changed.';
   return;
  }
  safeRender();
 });
 addEventListener('storage',event=>{if(event.key===KEY||event.key===null)safeRender()});
 addEventListener('pageshow',event=>{if(event.persisted)safeRender()});
 safeRender();
})();
