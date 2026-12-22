import {leafRegions,pickLeafRegion} from './leaf-regions.mjs';
const diagram=document.getElementById('leaf-tissue-diagram'),controls=document.getElementById('leaf-tissue-controls'),status=document.getElementById('leaf-tissue-status');
if(diagram&&controls&&status){
 const svgNS='http://www.w3.org/2000/svg';
 const overlay=document.createElementNS(svgNS,'path');
 for(const [key,value] of Object.entries({transform:'scale(440 210)',fill:'#edc977','fill-opacity':'.22','fill-rule':'evenodd',stroke:'#edc977','stroke-width':'2','vector-effect':'non-scaling-stroke','pointer-events':'none','aria-hidden':'true'}))overlay.setAttribute(key,value);
 diagram.append(overlay);
 function choose(r){overlay.setAttribute('d',r.region.svgPath);status.textContent=r.label+' — '+r.description;for(const b of controls.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.tissue===r.id));document.dispatchEvent(new CustomEvent('atlas:leaf-selection',{detail:r.id}));}
 for(const r of leafRegions){const b=document.createElement('button');b.type='button';b.dataset.tissue=r.id;b.textContent=r.label;b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>choose(r));controls.append(b);}
 diagram.addEventListener('click',e=>{const ctm=diagram.getScreenCTM();if(!ctm)return;const p=diagram.createSVGPoint();p.x=e.clientX;p.y=e.clientY;let local;try{local=p.matrixTransform(ctm.inverse());}catch{return;}const hit=pickLeafRegion(local.x/440,local.y/210);if(hit)choose(hit);});
 document.addEventListener('atlas:leaf-select',e=>{const r=leafRegions.find(r=>r.id===e.detail);if(r)choose(r);});
 controls.hidden=false;
 choose(leafRegions[0]);
}
