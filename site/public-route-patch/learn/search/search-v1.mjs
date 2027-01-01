import Fuse from '/assets/vendor/fuse-7.1.0.min.mjs';
import {explainSearchMatch} from './thc-search-explain-v1.mjs';

const input=document.querySelector('[data-search-input]');
const results=document.querySelector('[data-search-results]');
const status=document.querySelector('[data-search-status]');
const filterHost=document.querySelector('[data-search-filters]');
const PAGE_SIZE=30;
let shown=PAGE_SIZE;
let ready=false;
const more=document.createElement('button');
more.type='button';
more.className='search-load-more';
more.textContent='Show more resources';
more.hidden=true;
results.after(more);
function showMore(){
  const firstNew=shown;
  shown+=PAGE_SIZE;
  render();
  // Newly revealed results precede the button in tab order. Start there,
  // including when the last page hides the button.
  results.querySelectorAll('.search-card h2 a')[firstNew]?.focus();
}
more.addEventListener('click',showMore);
const reset=document.createElement('button');
reset.type='button';
reset.textContent='Reset search';
reset.hidden=true;
reset.dataset.searchReset='';
filterHost.append(reset);
reset.addEventListener('click',resetFilters);
let documents=[];
let fuse=null;
let activeType='all';

const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=(v)=>String(v??'').trim().toLowerCase();
function syncUrl(){
  const params=new URLSearchParams(location.search);
  const query=input.value.trim();
  if(query)params.set('q',query);else params.delete('q');
  if(activeType!=='all')params.set('type',activeType);else params.delete('type');
  const next=location.pathname+(params.toString()?'?'+params.toString():'')+location.hash;
  history.replaceState(null,'',next);
}

function buildFuse(){
  fuse=new Fuse(documents,{
    includeScore:true,
    shouldSort:true,
    ignoreLocation:true,
    threshold:.34,
    minMatchCharLength:2,
    keys:[
      {name:'title',weight:.30},
      {name:'keywords',weight:.18},
      {name:'terms',weight:.12},
      {name:'synonyms',weight:.07},
      {name:'aliases',weight:.10},
      {name:'summary',weight:.08},
      {name:'objective',weight:.07},
      {name:'measurements',weight:.05},
      {name:'misconceptions',weight:.04},
      {name:'coreScience',weight:.03},
      {name:'cultivation',weight:.025},
      {name:'tools',weight:.015},
      {name:'program',weight:.03},
      {name:'status',weight:.01},
      {name:'type',weight:.01},
      {name:'id',weight:.005}
    ]
  });
}

function visibleDocs(){
  const q=input.value.trim();
  // Filter ranked matches before applying the display cap, so other resource types
  // cannot crowd out matches in the selected category.
  const base=q&&fuse?fuse.search(q).map(row=>row.item):documents;
  const filtered=activeType==='all'?base:base.filter(item=>normalize(item.type)===normalize(activeType));
  return filtered;
}

function render(){
  if(!ready)return;
  const matches=visibleDocs();
  const rows=matches.slice(0,shown);
  const q=input.value.trim();
  const count=matches.length;
  status.textContent=q
    ? `${count} result${count===1?'':'s'} for “${q}”`
    : `${count} education resource${count===1?'':'s'} available`;
  if(activeType!=='all')status.textContent+=` · ${activeType}`;
  if(rows.length<count)status.textContent+=` · showing ${rows.length} of ${count}`;
  reset.hidden=!q&&activeType==='all';
  more.hidden=rows.length>=count;
  more.textContent=`Show more resources (${Math.max(0,count-rows.length)} remaining)`;
  // Surface relevant tools before the ranked results without removing or capping
  // any encyclopedia matches; the Tool category still filters the full result set.
  const matchingTools=q&&activeType==='all'
    ? matches.filter(item=>normalize(item.type)==='tool').slice(0,3)
    : [];
  const toolPanel=matchingTools.length?'<section class="search-recommendations" aria-label="Matching tools"><h2>Matching tools</h2><ul>'+matchingTools.map(item=>`<li><a href="${esc(item.route)}">${esc(item.title)}</a></li>`).join('')+'</ul></section>':'';
  results.innerHTML=toolPanel+(rows.length?rows.map(item=>{const match=q?explainSearchMatch(item,q):null;return `
    <article class="search-card">
      <div class="search-meta"><span>${esc(item.type)}</span></div>
      <h2><a href="${esc(item.route)}">${esc(item.title)}</a></h2>
      <p>${esc(item.summary)}</p>
      ${match?`<p class="search-match"><strong>Why this matched:</strong> ${esc(match.label)} · ${esc(match.snippet)}</p>`:''}
      <details class="search-details"><summary>Resource details</summary><code>${esc(item.id)}</code>
        <div class="search-keywords">${(item.keywords||[]).slice(0,6).map(k=>`<span>${esc(k)}</span>`).join('')}</div>
      </details>
    </article>`}).join('')
    : '<div class="empty"><strong>No matching resource found.</strong><span>Try a shorter term, choose All, or reset your search.</span></div>');
}

function selectType(type){
  activeType=type;
  shown=PAGE_SIZE;
  filterHost.querySelectorAll('[data-search-filter]').forEach(button=>{
    button.setAttribute('aria-pressed',String(normalize(button.dataset.searchFilter)===normalize(activeType)));
  });
  syncUrl();
  render();
}
function resetFilters(){
  input.value='';
  selectType('all');
  input.focus();
}
filterHost.addEventListener('click',event=>{
  const button=event.target.closest('[data-search-filter]');
  if(button&&filterHost.contains(button))selectType(button.dataset.searchFilter);
});
input.addEventListener('input',()=>{shown=PAGE_SIZE;syncUrl();render()});

const loadPayload=(embedded,url,label)=>embedded
  ? Promise.resolve(embedded)
  : fetch(url,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(label+' failed to load');return r.json()});
Promise.all([
  loadPayload(window.__THC_SEARCH_INDEX__,'./search-index.json','Search index'),
  loadPayload(window.__THC_ENCYCLOPEDIA_INDEX__,'../encyclopedia/encyclopedia-index.json','Encyclopedia index')
]).then(([payload,encyclopedia])=>{
    documents=Array.isArray(payload?.documents)?payload.documents.slice():[];
    const seen=new Set(documents.map(x=>String(x.id)));
    for(const item of Array.isArray(encyclopedia?.lessons)?encyclopedia.lessons:[]){
      if(seen.has(String(item.id)))continue;
      documents.push({
        id:item.id,
        type:'Encyclopedia',
        title:item.title,
        route:item.route,
        summary:item.status==='published'
          ? (item.topic+' · '+item.primaryFormat)
          : (item.topic+' · catalogued entry; full lesson is still in review'),
        keywords:[...(item.keywords||[]),item.topic,item.primaryFormat,item.status].filter(Boolean),
        terms:item.terms||[],
        synonyms:item.synonyms||[],
        aliases:item.aliases||[],
        objective:item.objective||'',
        measurements:item.measurements||[],
        misconceptions:item.misconceptions||[],
        coreScience:item.coreScience||[],
        cultivation:item.cultivation||[],
        tools:item.tools||[]
      });
      seen.add(String(item.id));
    }
    buildFuse();
    const params=new URLSearchParams(location.search);
    const requestedQuery=params.get('q');
    const requestedType=params.get('type');
    if(requestedQuery)input.value=requestedQuery;
    const types=[...new Set(documents.map(x=>x.type).filter(Boolean))].sort();
    for(const type of types){
      const b=document.createElement('button');
      b.type='button'; b.dataset.searchFilter=type; b.setAttribute('aria-pressed','false'); b.textContent=type;
      filterHost.append(b);
    }
    const requested=types.find(type=>normalize(type)===normalize(requestedType));
    ready=true;
    selectType(requested||'all');
    document.querySelectorAll('[data-static-fallback]').forEach(node=>node.hidden=true);
  })
  .catch(error=>{
    console.error('[THC Education Search]',error);
    status.textContent='Interactive search could not load. The static resource directory remains available below.';
    results.innerHTML='<div class="empty"><strong>Search is temporarily unavailable.</strong><span>Use the Learning Center, Encyclopedia, Atlases or Tools links above.</span></div>';
  });
