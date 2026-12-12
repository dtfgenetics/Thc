// URL-backed four-view navigation. Without JavaScript the original forms remain accessible.
export const VIEWS=Object.freeze(['meter','map','history','more']);
export function viewForHash(hash,documentRef){
 let id;try{id=decodeURIComponent(String(hash||'').replace(/^#/,''))}catch{return 'meter'}
 if(VIEWS.includes(id))return id;
 if(!id)return 'meter';
 const target=documentRef.getElementById(id);
 return target?.closest('[data-light-view]')?.dataset.lightView||'meter';
}
export function mountLightLabNavigation(doc,win){
 const views=[...doc.querySelectorAll('[data-light-view]')],links=[...doc.querySelectorAll('[data-light-nav]')];
 if(views.length!==4||links.length!==4)return null;
 let current=null;
 function activate({focus=false,scroll=false}={}){
  const next=viewForHash(win.location.hash,doc);
  if(!VIEWS.includes(next))return;
  const view=views.find(el=>el.dataset.lightView===next);
  for(const el of views)el.hidden=el!==view;
  for(const link of links){if(link.dataset.lightNav===next)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}
  let id='';try{id=decodeURIComponent(win.location.hash.slice(1))}catch{}
  const target=id&&doc.getElementById(id);
  if(target&&view.contains(target)&&target!==view){
   for(let node=target;node&&node!==view;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;
   if(scroll)target.scrollIntoView({block:'start'});
  }else if(focus){
   view.querySelector('.lightlab-view-title')?.focus({preventScroll:true});
   win.scrollTo({top:0,behavior:'instant'});
  }
  if(current!==next){current=next;doc.dispatchEvent(new CustomEvent('lightlab:viewchange',{detail:{view:next}}))}
 }
 win.addEventListener('hashchange',()=>activate({focus:true,scroll:true}));
 for(const link of links)link.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
  event.preventDefault();
  const hash=link.getAttribute('href');
  if(win.location.hash!==hash)win.location.hash=hash;
  else activate({focus:true});
 });
 activate({scroll:Boolean(win.location.hash)});
 return {activate,get current(){return current}};
}
if(typeof document!=='undefined'&&typeof window!=='undefined')mountLightLabNavigation(document,window);
