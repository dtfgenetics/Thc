import assert from 'node:assert/strict';

export function initializeVisualLibrarySearch(document){
  const input=document.getElementById('dtf-vlib-search');
  const status=document.getElementById('dtf-vlib-search-status');
  const reset=document.getElementById('dtf-vlib-search-reset');
  const search=input?.closest('.dtf-vlib-search');
  if(!input||!status||!reset||!search)return;
  const sections=[...document.querySelectorAll('.dtf-vlib-section')];
  const links=[...document.querySelectorAll('.dtf-vlib-index a[href^="#"]')];
  const normalize=value=>String(value||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const records=sections.map(section=>{
    const cards=[...section.querySelectorAll('.dtf-vlib-card')];
    const slots=[...section.querySelectorAll('.dtf-vlib-planned li')];
    return {
      section,topic:normalize(section.dataset.search),
      grid:section.querySelector('.dtf-vlib-grid'),
      plan:section.querySelector('.dtf-vlib-planned'),
      cards:cards.map(node=>({node,text:normalize(node.dataset.search)})),
      slots:slots.map(node=>({node,text:normalize(node.textContent)})),
    };
  });
  function apply(){
    const terms=normalize(input.value).split(/\s+/).filter(Boolean);
    const shown=new Set();
    const matches=text=>terms.every(term=>text.includes(term));
    const filterEntries=(entries,topic,topicMatches)=>{
      let shown=0;
      for(const {node,text} of entries){
        node.hidden=!topicMatches&&!matches(topic+' '+text);
        if(!node.hidden)shown++;
      }
      return shown;
    };
    for(const {section,topic,grid,plan,cards,slots} of records){
      const topicMatches=matches(topic);
      const foundCards=filterEntries(cards,topic,topicMatches);
      const foundSlots=filterEntries(slots,topic,topicMatches);
      if(grid)grid.hidden=!foundCards;
      if(plan)plan.hidden=!foundSlots;
      section.hidden=!topicMatches&&!foundCards&&!foundSlots;
      if(!section.hidden)shown.add(section.id);
    }
    for(const link of links)link.hidden=!shown.has(link.getAttribute('href').slice(1));
    status.textContent=shown.size===0?'No matching subjects. Try a shorter search or clear the filter.':shown.size+' of '+records.length+' subjects shown.';
    reset.disabled=!input.value;
  }
  input.addEventListener('input',apply);
  input.addEventListener('keydown',event=>{if(event.key==='Escape'){input.value='';apply();}});
  reset.addEventListener('click',()=>{input.value='';apply();input.focus();});
  apply();
  search.hidden=false;
}

export const visualLibrarySearchSource='('+initializeVisualLibrarySearch.toString()+')(document);';

export function testVisualLibrarySearch(){
  const handlers={};
  let focused=false;
  const wrapper={hidden:true};
  const input={value:'',closest:()=>wrapper,addEventListener:(type,fn)=>handlers[type]=fn,focus:()=>{focused=true;}};
  const status={textContent:''};
  const reset={disabled:true,addEventListener:(type,fn)=>handlers['reset:'+type]=fn};
  const element=textContent=>({textContent,hidden:false,dataset:{search:textContent}});
  const cards=[element('Résumé calibration illustration'),element('Light intensity comparison')];
  const slots=[element('Fixture spectrum'),element('PPFD measurement grid')];
  const sections=[
    {id:'lighting',dataset:{search:'Lighting PPFD DLI'},textContent:'Teaching Healthy Cultivation · Open subject · Résumé calibration illustration · Light intensity comparison · Fixture spectrum · PPFD measurement grid',querySelector:()=>null,querySelectorAll:selector=>selector==='.dtf-vlib-card'?cards:slots},
    {id:'general',dataset:{search:'General Botany'},textContent:'Teaching Healthy Cultivation · Open subject · General plant illustration',querySelector:()=>null,querySelectorAll:()=>[]},
  ];
  const links=sections.map(s=>({getAttribute:()=> '#'+s.id}));
  const nodes={'dtf-vlib-search':input,'dtf-vlib-search-status':status,'dtf-vlib-search-reset':reset};
  const document={getElementById:id=>nodes[id],querySelectorAll:selector=>selector==='.dtf-vlib-section'?sections:links};
  new Function('document',visualLibrarySearchSource)(document);
  assert.equal(wrapper.hidden,false);
  assert.equal(status.textContent,'2 of 2 subjects shown.');
  input.value='calibration PPFD';handlers.input();
  assert.equal(sections[0].hidden,false);assert.equal(sections[1].hidden,true);assert.equal(links[1].hidden,true);
  assert.equal(cards[0].hidden,false);
  assert.equal(cards[1].hidden,true,'A matching visual must not leave unrelated images in the result');
  assert.equal(slots[0].hidden,true);
  input.value='lighting fixture';handlers.input();
  assert.equal(sections[0].hidden,false);
  assert.equal(slots[0].hidden,false);
  assert.equal(slots[1].hidden,true);
  input.value='resume PPFD';handlers.input();
  assert.equal(cards[0].hidden,false);
  input.value='open subject';handlers.input();
  assert.ok(sections.every(s=>s.hidden),'Repeated interface labels must not be indexed as study content');
  input.value='unmatched';handlers.input();assert.match(status.textContent,/No matching subjects/);
  handlers['reset:click']();assert.ok(focused);assert.equal(sections[1].hidden,false);assert.equal(links[1].hidden,false);
  assert.ok([...cards,...slots].every(x=>!x.hidden),'Clearing also restores the complete topic contents');
  input.value='lighting';handlers.input();
  assert.ok([...cards,...slots].every(x=>!x.hidden),'An exact topic search still shows all its resources');
  input.value='general';handlers.input();assert.equal(sections[0].hidden,true);
  handlers.keydown({key:'Escape'});assert.equal(sections[0].hidden,false);assert.ok(reset.disabled);
  console.log('Visual library search runtime passed: topic and individual resource search, no results, matching navigation, reset and Escape.');
}
