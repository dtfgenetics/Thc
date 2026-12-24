import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=new URL('../../',import.meta.url);
const html=fs.readFileSync(new URL('site/public-route-patch/learn/encyclopedia/index.html',base),'utf8');
const source=fs.readFileSync(new URL('site/public-route-patch/learn/encyclopedia/encyclopedia-v1.mjs',base),'utf8');
const wpPath=new URL('site/wordpress/mu-plugins/dtf-learning-search/encyclopedia-v1.js',base);
const wp=fs.readFileSync(wpPath,'utf8');
const index=JSON.parse(fs.readFileSync(new URL('site/public-route-patch/learn/encyclopedia/encyclopedia-index.json',base),'utf8'));
let focused,links;
function node(name, dataset={}) {
 const attributes={},events={};
 return {name,dataset,attributes,events,hidden:false,open:false,value:'',textContent:'',innerHTML:'',
  setAttribute(k,v){attributes[k]=v;},addEventListener(k,fn){events[k]=fn;},focus(){focused=name;},
  querySelectorAll(){return []},querySelector(){return null},click(){events.click?.({target:this,currentTarget:this});}};
}
function host(name,attr,values) {
 const h=node(name);
 let children=[],markup='';
 function create(v){const n=node(name+'-'+v,{[attr]:String(v)});n.closest=()=>n;return n;}
 if(values)children=values.map(create);
 Object.defineProperty(h,'innerHTML',{set(v){markup=v;children=[...v.matchAll(new RegExp('data-'+attr+'="([^"]+)"','g'))].map(m=>create(m[1]));},get(){return markup;}});
 h.querySelectorAll=()=>children;
 return h;
}
function fixture({query='',failure=false}={}){
 focused=null; links=[];
 const names=['q','clear','topic-hubs','status-text','sort','library-title','stat-visible','stat-published','stat-total','stat-subjects','subject-count','reset-all','finder','subject-panel','library-section','active-filters','active-topic','load-error'];
 const n=Object.fromEntries(names.map(k=>[k,node(k)]));
 n['finder'].hidden=n['subject-panel'].hidden=n['library-section'].hidden=n['load-error'].hidden=true;
 n.topics=host('topics','part');
 n['format-filters']=host('format','format');
 n['status-filters']=host('status','status',['all','published','catalogued-review']);
 n['visual-filters']=host('visual','visual',['all','curated','candidate','needed']);
 n.library=node('library'); let markup='',more,empty;
 Object.defineProperty(n.library,'innerHTML',{set(v){
  markup=v;more=v.includes('data-load-more')?node('more'):null;empty=v.includes('data-empty-reset')?node('empty'):null;
  links=[...v.matchAll(/<h3><a href="([^"]+)">|<h3 tabindex="-1">/g)].map((m,i)=>{const h=node('heading-'+i);const a=m[1]?node('lesson-'+i):null;h.querySelector=()=>a;return h;});
 },get(){return markup;}});
 n.library.querySelector=key=>key==='[data-load-more]'?more:key==='[data-empty-reset]'?empty:null;
 n.library.querySelectorAll=()=>links;
 const fallback=[node('static-panel'),node('static-directory')];
 const data={topics:[{part:1,slug:'one',range:[1,26],title:'First subject',description:'First description',publishedCount:26,count:26},{part:2,slug:'two',range:[27,51],title:'Second subject',description:'Second description',publishedCount:24,count:25}],
  lessons:Array.from({length:51},(_,i)=>({id:'L-'+String(i+1),number:i+1,part:i<26?1:2,title:'Reference '+String(i+1),topic:i<26?'First subject':'Second subject',status:i===50?'catalogued-review':'published',route:'/lesson/'+String(i+1)+'/',primaryFormat:'Science lesson',teachingVisual:'Diagram',objective:'Reference objective',aliases:['sample'],visual:{state:'curated'},evidence:{claimCount:1,sourceTitles:['Evidence source']}}))};
 globalThis.document={
  querySelector(selector){const m=selector.match(/^\[data-([^=\]]+)(?:="([^"]+)")?\]$/);if(!m)return null;
   if(m[2])return n[m[1]+'-filters']?.querySelectorAll().find(x=>x.dataset[m[1]]===m[2])||null;
   return n[m[1]]||null;},
  querySelectorAll(selector){return selector==='[data-static-fallback]'?fallback:[];}
 };
 globalThis.location={search:query,pathname:'/learn/encyclopedia/'};
 globalThis.history={replaceState(_a,_b,url){location.search=url.includes('?')?'?'+url.split('?')[1]:'';}};
 globalThis.window=failure?{}:{__THC_ENCYCLOPEDIA_INDEX__:data};
 globalThis.fetch=async()=>{throw Error('index unavailable')};
 return {n,fallback,data};
}
let serial=0;
async function runRuntime(){const u=new URL(wpPath);u.search='?test='+ (++serial);await import(u.href);await new Promise(resolve=>setImmediate(resolve));}
const count=html=>(html.match(/class="lesson"/g)||[]).length;

test('native collapsed sections retain all published static links and generated WordPress asset parity',()=>{
 for(const marker of ['data-filter-panel','data-subject-panel','static-directory-panel'])assert.match(html,new RegExp('<details[^>]*'+marker+'[^>]*><summary>'));
 assert.match(html,/\.enc-experience:has\(\[data-library\]\[aria-busy="true"\]\) \[data-finder\]/);
 assert.match(html,/<section class="library-section" data-library-section>/);
 for(const lesson of index.lessons.filter(x=>x.status==='published'))assert.ok(html.includes('href="'+lesson.route+'"'),lesson.id);
 for(const topic of index.topics)assert.ok(html.includes('href="/learn/encyclopedia/'+topic.slug+'/"'),topic.slug);
 assert.equal(source.replace("import Fuse from '/assets/vendor/fuse-7.1.0.min.mjs';","import Fuse from './fuse-7.1.0.min.js';").replace("import {explainSearchMatch} from '../search/thc-search-explain-v1.mjs';","import {explainSearchMatch} from './thc-search-explain-v1.js';"),wp);
});

test('actual runtime starts with 24 cards, exposes optional metadata and focuses each newly revealed page',async()=>{
 const {n,fallback}=fixture();await runRuntime();
 assert.ok(fallback.every(x=>x.hidden));
 assert.equal(n.finder.hidden,false);assert.equal(n['subject-panel'].hidden,false);assert.equal(n['library-section'].hidden,false);
 assert.equal(count(n.library.innerHTML),24);assert.match(n.library.innerHTML,/Lesson details/);
 assert.match(n.library.innerHTML,/Evidence source/);
 assert.equal((n.library.innerHTML.match(/<a href=/g)||[]).length,24);
 n.library.querySelector('[data-load-more]').click();assert.equal(count(n.library.innerHTML),48);assert.equal(focused,'heading-24');assert.equal(links[24].attributes.tabindex,'-1');
 n.library.querySelector('[data-load-more]').click();assert.equal(count(n.library.innerHTML),51);assert.equal(focused,'heading-48');assert.equal(links[48].attributes.tabindex,'-1');
 assert.equal(n.library.querySelector('[data-load-more]'),null);assert.match(n.library.innerHTML,/In review · full lesson not yet released/);
 assert.equal((n.library.innerHTML.match(/<a href=/g)||[]).length,50);
});

test('deep linked subject, format, sort and query remain active; clear keyword differs from reset all',async()=>{
 const {n}=fixture({query:'?q=sample&topic=1&format=Science+lesson&sort=number'});await runRuntime();
 assert.match(n['active-topic'].textContent,/First subject/);assert.equal(n['active-filters'].textContent,'(2 active)');
 assert.equal(count(n.library.innerHTML),24);
 n.clear.click();assert.equal(n.q.value,'');assert.equal(focused,'q');assert.match(location.search,/topic=1/);assert.match(location.search,/format=Science/);
 assert.equal(n['reset-all'].hidden,false);assert.equal(n.clear.disabled,true);
 n['subject-panel'].open=true;
 n.topics.querySelectorAll().find(x=>x.dataset.part==='2').click();
 assert.equal(n['subject-panel'].open,false);assert.equal(focused,'library-title');assert.match(n['active-topic'].textContent,/Second subject/);
 n['reset-all'].click();assert.equal(location.search,'');assert.equal(n['reset-all'].hidden,true);assert.equal(n['active-topic'].textContent,'');assert.equal(n['active-filters'].textContent,'');assert.equal(focused,'q');
});

test('failure keeps ordinary fallback directory available and hides nonworking interactive controls',async()=>{
 const {n,fallback}=fixture({failure:true});
 const error=console.error;console.error=()=>{};
 try{await runRuntime();}finally{console.error=error;}
 assert.ok(fallback.every(x=>!x.hidden));assert.equal(n['load-error'].hidden,false);
 assert.equal(n.finder.hidden,true);assert.equal(n['subject-panel'].hidden,true);assert.equal(n['library-section'].hidden,true);
});
