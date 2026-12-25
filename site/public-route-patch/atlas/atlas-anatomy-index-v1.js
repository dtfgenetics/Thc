function bindAnatomyIndex(root){
  const search=root.querySelector('[data-anatomy-search]');
  const scale=root.querySelector('[data-anatomy-scale]');
  const representation=root.querySelector('[data-anatomy-representation]');
  const count=root.querySelector('[data-anatomy-count]');
  const grid=root.querySelector('[data-anatomy-grid]');
  if(!search || !scale || !representation || !count || !grid) return;

  // Announce the result count, not every card replaced on each keystroke.
  count.setAttribute('role','status');
  grid.removeAttribute('aria-live');
  let selectedId = null;
  const esc=(v='')=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labelFor=(value)=>({
    'direct-3d':'Direct 3D',
    'semantic-3d-anchor':'Semantic anchor',
    'micro-reference':'Microscopic reference',
    'whole-plant':'Whole plant',
    'organ-tissue':'Organ + tissue',
    'microscopic':'Microscopic'
  }[value]||value);
  const syncUrl=()=>{
    const url=new URL(location.href);
    const q=selectedId || search.value.trim();
    for(const [key,value] of [['anatomy',q],['scale',scale.value==='all'?'':scale.value],['representation',representation.value==='all'?'':representation.value]]){
      if(value) url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    if(url.href!==location.href) history.replaceState(history.state,'',url);
  };
  const validOption=(control,value)=>[...control.options].some(option=>option.value===value)?value:'all';
  const applyUrlState=(items)=>{
    const params=new URLSearchParams(location.search);
    const q=params.get('anatomy') ?? '';
    const exact=items.find(item=>item.id===q);
    selectedId=exact?.id ?? null;
    search.value=exact?.label ?? q;
    scale.value=validOption(scale,params.get('scale'));
    representation.value=validOption(representation,params.get('representation'));
  };
  const focusResult=()=>grid.querySelector('[data-structure-id]')?.focus();
  const inspect=(id)=>{
    window.dispatchEvent(new CustomEvent('plant-atlas:focus',{detail:{id}}));
    const inspectorTitle=document.querySelector('[data-inspector-title]');
    if(inspectorTitle){
      inspectorTitle.tabIndex=-1;
      inspectorTitle.focus();
    } else {
      document.querySelector('#interactive-plant')?.scrollIntoView({block:'start'});
    }
  };
  // Plain words people actually type, mapped to the technical terms in data.
  const synonyms={roots:'root',hairs:'root hair',leaf:'leaflet blade',leaves:'leaflet blade',flower:'inflorescence bract stigma',flowers:'inflorescence bract stigma',bud:'axillary bud inflorescence',buds:'axillary bud inflorescence',resin:'trichome gland',crystals:'trichome gland',crystal:'trichome gland',stem:'vascular xylem phloem',trunk:'stem vascular',joint:'node',joints:'node',veins:'vein vascular',vein:'vascular',water:'xylem root',food:'phloem assimilate',sugar:'phloem stigma',pollen:'reproductive stigma',seed:'reproductive',smell:'trichome terpene'};
  const expandQuery=(q)=>q.split(/\s+/).filter(Boolean).flatMap(word=>[word,...(synonyms[word]||'').split(' ')]).filter(Boolean);
  const render=(items)=>{
    const q=(search.value||'').trim().toLowerCase();
    const terms=expandQuery(q);
    const wantedScale=scale.value;
    const wantedRep=representation.value;
    const visible=items.filter(item=>{
      const hay=[item.label,item.detail,item.copy,item.id,item.systemId,item.limitation,item.representation,item.scale].join(' ').toLowerCase();
      return (selectedId ? item.id===selectedId : !terms.length||terms.some(term=>hay.includes(term)))&&(wantedScale==='all'||wantedScale===item.scale)&&(wantedRep==='all'||wantedRep===item.representation);
    });
    count.textContent=`${visible.length} of ${items.length} structures`;
    if(!visible.length){
      grid.innerHTML='<p>No matching structures. Try a plain word like roots, leaves, flower, or resin — or reset the filters.</p>';
      return;
    }
    grid.innerHTML=visible.map(item=>{const related=items.filter(x=>x.systemId===item.systemId&&x.id!==item.id).slice(0,3);return `<article class="anatomy-index-card" data-structure-id="${esc(item.id)}" tabindex="-1"><div class="anatomy-badges"><span class="anatomy-scale">${esc(labelFor(item.scale))}</span><span class="anatomy-representation ${esc(item.representation)}">${esc(labelFor(item.representation))}</span></div><h3>${esc(item.label)}</h3><p class="anatomy-detail">${esc(item.detail||'')}</p><p>${esc(item.copy||'')}</p><p class="anatomy-limitation"><strong>Representation:</strong> ${esc(item.limitation||'')}</p>${related.length?`<p class="anatomy-detail"><strong>Related:</strong> ${related.map(x=>`<button type="button" data-related-id="${esc(x.id)}" aria-label="Show ${esc(x.label)}">${esc(x.label)}</button>`).join(' · ')}</p>`:''}<div><button type="button" data-focus-id="${esc(item.id)}">Inspect structure</button><a href="${esc(item.route)}">Open system →</a></div></article>`}).join('');
    for(const button of grid.querySelectorAll('[data-related-id]')) button.addEventListener('click',()=>{
      const related=items.find(item=>item.id===button.dataset.relatedId);
      if(!related) return;
      selectedId=related.id;
      search.value=related.label;
      scale.value='all';
      representation.value='all';
      render(items);
      syncUrl();
      focusResult();
    });
    for(const button of grid.querySelectorAll('[data-focus-id]')) {
      button.addEventListener('click',()=>inspect(button.dataset.focusId));
    }
  };
  Promise.all([
    fetch('/atlas/data/hotspots-v4.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('hotspots '+r.status);return r.json()}),
    fetch('/atlas/data/anatomy-registry-v1.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('registry '+r.status);return r.json()})
  ]).then(([hotspotData,registryData])=>{
    const hotspots=Array.isArray(hotspotData.hotspots)?hotspotData.hotspots:[];
    const registry=Array.isArray(registryData.structures)?registryData.structures:[];
    const byId=new Map(registry.map(x=>[x.id,x]));
    const items=hotspots.map(h=>({...h,...(byId.get(h.id)||{})}));
    applyUrlState(items);
    render(items);
    search.addEventListener('input',()=>{selectedId=null;render(items);syncUrl()});
    scale.addEventListener('change',()=>{render(items);syncUrl()});
    representation.addEventListener('change',()=>{render(items);syncUrl()});
    search.addEventListener('keydown',(event)=>{if(event.key==='Enter'){event.preventDefault();focusResult()}});
    window.addEventListener('popstate',()=>{applyUrlState(items);render(items)});
  }).catch(error=>{
    count.textContent='Anatomy index unavailable';
    grid.innerHTML=`<p class="error">Anatomy index could not load (${esc(error.message)}). The 3D viewer and system library remain available.</p>`;
  });
}
const root=document.querySelector('[data-anatomy-index]');
if(root) bindAnatomyIndex(root);
