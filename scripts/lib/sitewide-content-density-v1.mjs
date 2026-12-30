import { getWordPressSafeInlineScriptTag } from './wordpress-safe-inline-script.mjs';

export const SITEWIDE_CONTENT_DENSITY_VERSION = 'v1';

export const SITEWIDE_CONTENT_DENSITY_STYLE_TAG = String.raw`<style id="dtf-content-density-v1-style">
.dtf-disclosure-section .dtf-disclosure__controls{display:flex;align-items:center;justify-content:flex-start;margin:18px 0 0}
.dtf-disclosure__toggle{appearance:none;border:1px solid rgba(20,86,52,.22);background:#f5f8f3;color:#173322;border-radius:999px;min-height:44px;padding:10px 16px;display:inline-flex;align-items:center;gap:9px;font:inherit;font-weight:800;line-height:1.2;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.dtf-disclosure__toggle:hover{background:#edf5ea;border-color:rgba(32,118,68,.4)}
.dtf-disclosure-section[data-dtf-disclosure="v1"] .dtf-disclosure__toggle:focus-visible{outline:3px solid #173322;outline-offset:2px;box-shadow:0 0 0 6px #fff}
.dtf-disclosure-section[data-dtf-disclosure="v1"] .dtf-disclosure__toggle{max-width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.dtf-disclosure-section[data-dtf-disclosure="v1"] .dtf-disclosure__icon{flex:none}
.dtf-disclosure__toggle:active{transform:translateY(1px)}
.dtf-disclosure__icon{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#173322;color:#fff;font-size:15px;font-weight:900;line-height:1;transition:transform 160ms ease}
.dtf-disclosure__toggle[aria-expanded="true"] .dtf-disclosure__icon{transform:rotate(45deg)}
.dtf-disclosure__body{margin-top:18px}
.dtf-disclosure__body[hidden]{display:none!important}
.dtf-disclosure-section[data-dtf-expanded="false"]{padding-bottom:clamp(24px,4vw,44px)!important}
@media(max-width:700px){.dtf-disclosure__toggle{width:100%;justify-content:flex-start}.dtf-disclosure__controls{width:100%}}
@media(forced-colors:active){.dtf-disclosure__toggle{border:1px solid ButtonText}.dtf-disclosure-section[data-dtf-disclosure="v1"] .dtf-disclosure__toggle:focus-visible{outline:3px solid Highlight;box-shadow:none}.dtf-disclosure__icon{border:1px solid ButtonText}}
@media(prefers-reduced-motion:reduce){.dtf-disclosure__icon,.dtf-disclosure__toggle{transition:none!important;transform:none!important}}
</style>`;

const SITEWIDE_CONTENT_DENSITY_SCRIPT=String.raw`(function(){
var CONFIG={"/":["teaching healthy cultivation","use the knowledge","community & play"],"/learn/":["expanded references","specialized subjects","choose how you want to learn","plant-health reasoning"],"/tools/":["connected workflow","measure before guessing","diagnose with context","teaching healthy cultivation"],"/games/":["quick play & puzzles","longer strategy","new releases","live rooms","release candidates"],"/projects/":["registered browser games","registered multiplayer games","development candidates","supporting projects","release gate","public game registry","multiplayer","development roadmap"],"/community/":["bring the record with you."]};
var SECTION_SELECTOR='.dtf-page .dtf-section,.v3 .section,section.section,section.content,[data-dtf-collapse="true"]';
var HEADING_SELECTOR='.dtf-heading,.heading,.section-heading';
var PROTECTED_SELECTOR='form,input,select,textarea,button,details,[contenteditable],[role="tablist"],[role="dialog"],[role="alert"],[role="status"],[aria-live],[data-dtf-keep-open]';
function norm(p){return p==='/'?'/':'/'+String(p||'/').split('/').filter(Boolean).join('/')+'/';}
function text(node){return String(node&&node.textContent||'').replace(/\s+/g,' ').trim();}
function headingFor(section){
  var heading=section.querySelector(HEADING_SELECTOR);
  if(!heading||!heading.parentElement)return null;
  // Only a section's own header may authorize moving its following siblings.
  var owner=heading.closest(SECTION_SELECTOR);
  return owner===section?heading:null;
}
function labelFor(heading){
  return text(heading.querySelector('.dtf-eyebrow,.eyebrow,.kicker'))||text(heading.querySelector('h2'));
}
function enhance(section,index,heading,label){
  if(!section||section.dataset.dtfDisclosure||section.hasAttribute('data-dtf-keep-open'))return;
  var wrap=heading.parentElement;
  var children=Array.prototype.slice.call(wrap.children);
  var headingIndex=children.indexOf(heading);
  if(headingIndex<0)return;
  var bodyNodes=children.slice(headingIndex+1).filter(function(node){return !node.classList.contains('dtf-disclosure__controls');});
  // Existing controls, forms, live results, native disclosures and explicit
  // keep-open content must retain their original interaction/layout.
  if(!bodyNodes.length||bodyNodes.some(function(node){return node.matches(PROTECTED_SELECTOR)||node.querySelector(PROTECTED_SELECTOR);}))return;
  var id='dtf-disclosure-body-'+index;
  while(document.getElementById(id))id+='-next';
  var body=document.createElement('div');body.className='dtf-disclosure__body';body.id=id;
  var controls=document.createElement('div');controls.className='dtf-disclosure__controls';
  var button=document.createElement('button');button.type='button';button.className='dtf-disclosure__toggle';button.setAttribute('aria-controls',id);
  var icon=document.createElement('span');icon.className='dtf-disclosure__icon';icon.setAttribute('aria-hidden','true');icon.textContent='+';
  var copy=document.createElement('span');copy.className='dtf-disclosure__copy';
  button.appendChild(icon);button.appendChild(copy);controls.appendChild(button);
  var title=label.replace(/[.!?]+$/,'');
  function setOpen(open){
    body.hidden=!open;button.setAttribute('aria-expanded',String(open));
    copy.textContent=(open?'Hide details: ':'Show details: ')+title;
    section.dataset.dtfExpanded=String(open);
  }
  button.addEventListener('click',function(){setOpen(button.getAttribute('aria-expanded')!=='true');});
  bodyNodes.forEach(function(node){body.appendChild(node);});
  wrap.appendChild(controls);wrap.appendChild(body);section.classList.add('dtf-disclosure-section');section.dataset.dtfDisclosure='v1';
  setOpen(false);
}
function hashTarget(){
  if(!location.hash||location.hash==='#')return null;
  try{return document.getElementById(decodeURIComponent(location.hash.slice(1)));}catch(e){return null;}
}
function revealHash(){
  var target=hashTarget();if(!target)return;
  var opened=false;
  // Open all disclosure ancestors, including existing v2 and native panels.
  Array.prototype.slice.call(document.querySelectorAll('.dtf-disclosure-section')).forEach(function(section){
    var body=Array.prototype.slice.call(section.querySelectorAll('.dtf-disclosure__body')).find(function(node){return node.closest('.dtf-disclosure-section')===section;});
    if(!body||!body.hidden||(target!==section&&!body.contains(target)))return;
    var button=Array.prototype.slice.call(section.querySelectorAll('.dtf-disclosure__toggle')).find(function(node){return node.getAttribute('aria-controls')===body.id;});
    if(button){button.click();opened=true;}
  });
  var ancestor=target.closest('details');
  while(ancestor){
    if(!ancestor.open){ancestor.open=true;opened=true;}
    ancestor=ancestor.parentElement&&ancestor.parentElement.closest('details');
  }
  if(opened&&typeof target.scrollIntoView==='function')requestAnimationFrame(function(){target.scrollIntoView({block:'start'});});
}
function boot(){
  var labels=CONFIG[norm(location.pathname)]||[];
  var index=0;
  Array.prototype.slice.call(document.querySelectorAll(SECTION_SELECTOR)).forEach(function(section){
    var explicit=section.getAttribute('data-dtf-collapse')==='true';
    if(!labels.length&&!explicit)return;
    var heading=headingFor(section);if(!heading)return;
    var label=labelFor(heading);
    if(!label||(!explicit&&labels.indexOf(label.toLowerCase())<0))return;
    index+=1;enhance(section,index,heading,label);
  });
  revealHash();
  window.addEventListener('hashchange',revealHash);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();`;
export const SITEWIDE_CONTENT_DENSITY_SCRIPT_TAG=getWordPressSafeInlineScriptTag('dtf-content-density-v1-script',SITEWIDE_CONTENT_DENSITY_SCRIPT);
