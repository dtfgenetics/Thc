import fs from 'node:fs';
import process from 'node:process';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { SITEWIDE_CONTENT_DENSITY_SCRIPT_TAG } from './lib/sitewide-content-density-v1.mjs';
import { SITEWIDE_VISUAL_REPAIR_SCRIPT_TAG } from './lib/sitewide-visual-repair-v2.mjs';

const read = (path) => fs.readFileSync(path, 'utf8');
const density = read('scripts/lib/sitewide-content-density-v1.mjs');
const shell = read('scripts/lib/sitewide-header-template-v6.mjs');
const learnSource = [
  read('scripts/rebuild-wordpress-learning-experience-v3.mjs'),
  read('scripts/publish-learning-expanded-references-owner-aware.mjs'),
].join('\n');
const tools = read('site/public-route-patch/tools/index.html');
const games = read('site/public-route-patch/games/index.html');
const projects = read('site/public-route-patch/projects/index.html');
const community = read('site/wordpress/pages/community.html');

const failures = [];
const nativeRecord=community.match(/<details class="record-disclosure" id="community-related-resources">[\s\S]*?<\/details>/)?.[0];
if(!nativeRecord||!nativeRecord.includes('<summary>Related resources</summary>')||!['/growlens/','/thc-grow-doc/','/learn/'].every(route=>nativeRecord.includes('href="'+route+'"')))failures.push('Community secondary resource panel must retain all three original links in a native disclosure');
if(nativeRecord&&(/data-thc-cta=|Community rules:/.test(nativeRecord)||/<details[^>]*\bopen\b/.test(nativeRecord)))failures.push('Community native panel must be initially closed and keep join actions/rules outside');
const requireToken = (source, token, label) => {
  if (!source.includes(token)) failures.push(`${label}: missing ${token}`);
};

for (const token of [
  'dtf-content-density-v1-style',
  'dtf-content-density-v1-script',
  'aria-expanded',
  'aria-controls',
  'body.hidden=!open',
  'setOpen(false)',
  'data-dtf-collapse',
  'data-dtf-keep-open',
  'section.section,section.content',
  'forced-colors:active',
  'Show details',
  'Hide details',
  'min-height:44px',
  'prefers-reduced-motion:reduce',
  'dtf-disclosure__body[hidden]',
]) requireToken(density, token, 'density module');

requireToken(shell, "from './sitewide-content-density-v1.mjs'", 'V6 shell');
requireToken(shell, 'SITEWIDE_CONTENT_DENSITY_STYLE_TAG', 'V6 shell');
requireToken(shell, 'SITEWIDE_CONTENT_DENSITY_SCRIPT_TAG', 'V6 shell');

const expected = {
  '/learn/': ['expanded references', 'specialized subjects', 'choose how you want to learn', 'plant-health reasoning'],
  '/tools/': ['connected workflow', 'measure before guessing', 'diagnose with context', 'teaching healthy cultivation'],
  '/games/': ['quick play & puzzles', 'longer strategy', 'new releases', 'live rooms', 'release candidates'],
  '/projects/': ['registered browser games', 'registered multiplayer games', 'development candidates', 'supporting projects', 'release gate', 'public game registry', 'multiplayer', 'development roadmap'],
  '/community/': ['bring the record with you.'],
};
for (const [route, labels] of Object.entries(expected)) {
  requireToken(density, `\"${route}\"`, 'density route config');
  for (const label of labels) requireToken(density, `\"${label}\"`, `${route} density config`);
}

const sourceChecks = [
  ['Learn', learnSource, ['Expanded references', 'Specialized subjects', 'Choose how you want to learn', 'Plant-health reasoning']],
  ['Tools', tools, ['Connected workflow', 'Measure before guessing', 'Diagnose with context', 'Teaching Healthy Cultivation']],
  ['Games', games, ['Quick play & puzzles', 'Longer strategy', 'New releases', 'Live rooms', 'Release candidates']],
  ['Projects', projects, ['Registered browser games', 'Registered multiplayer games', 'Development candidates', 'Supporting projects', 'Release gate']],
  ['Community', community, ['Bring the record with you.']],
];
for (const [name, source, labels] of sourceChecks) {
  for (const label of labels) {
    if (!source.toLowerCase().includes(label.toLowerCase())) failures.push(`${name}: target section label missing from canonical source: ${label}`);
  }
}

// Execute the actual WordPress-safe encoded runtime against representative DOM
// fixtures, not merely the presence of source tokens. This model intentionally
// tests only the subset of DOM APIs used by the disclosure component.
class Element {
  constructor(tag, attrs={}, value='') {
    this.tagName=tag.toUpperCase(); this.attrs={...attrs}; this.value=value;
    this.children=[]; this.parentElement=null; this.hidden=false; this.open=false;
    this.events={}; this.scrolled=false;
    this.dataset={};
    this.classList={
      contains: name => (this.attrs.class||'').split(/\s+/).includes(name),
      add: name => { if(!this.classList.contains(name))this.attrs.class=[this.attrs.class,name].filter(Boolean).join(' '); }
    };
  }
  get className(){return this.attrs.class||'';}
  set className(value){this.attrs.class=value;}
  get id(){return this.attrs.id||'';}
  set id(value){this.attrs.id=value;}
  get textContent(){return this.value+this.children.map(node=>node.textContent).join('');}
  set textContent(value){this.value=value; this.children=[];}
  getAttribute(name){return Object.hasOwn(this.attrs,name)?this.attrs[name]:null;}
  hasAttribute(name){return Object.hasOwn(this.attrs,name);}
  setAttribute(name,value){this.attrs[name]=String(value);}
  appendChild(node){
    if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);
    this.children.push(node);node.parentElement=this;return node;
  }
  matches(selector){
    return selector.split(',').some(part=>{
      const terms=part.trim().split(/\s+/);
      const token=terms.pop();
      const matchSimple=(node,s)=>{
        const tag=s.match(/^[a-z][\w-]*/i)?.[0];
        if(tag&&node.tagName!==tag.toUpperCase())return false;
        for(const [,cls] of s.matchAll(/\.([\w-]+)/g))if(!node.classList.contains(cls))return false;
        for(const [,key,value] of s.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)){
          if(!node.hasAttribute(key)||(value!==undefined&&node.getAttribute(key)!==value))return false;
        }
        return true;
      };
      if(!matchSimple(this,token))return false;
      let parent=this.parentElement;
      while(terms.length){const term=terms.pop();while(parent&&!matchSimple(parent,term))parent=parent.parentElement;if(!parent)return false;parent=parent.parentElement;}
      return true;
    });
  }
  querySelectorAll(selector){
    return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  addEventListener(name,fn){this.events[name]=fn;}
  click(){this.events.click?.();}
  scrollIntoView(){this.scrolled=true;}
}
const make=(tag,attrs,value)=>new Element(tag,attrs,value);
function section(label, {attrs={},headingClass='section-heading',protectedTag=null,rootClass='content',nested=false}={}){
  const node=make('section',{class:rootClass,...attrs});
  const wrap=node.appendChild(make('div',{class:'wrap'}));
  const head=wrap.appendChild(make('div',{class:headingClass}));
  head.appendChild(make('p',{class:'eyebrow'},label));
  head.appendChild(make('h2',{},'Visible heading'));
  const content=wrap.appendChild(make('div',{class:'grid'}));
  const target=content.appendChild(make('a',{id:label.toLowerCase().replace(/\W/g,'-'),href:'/existing/'},'Original action'));
  if(protectedTag)content.appendChild(make(protectedTag));
  if(nested)content.appendChild(make('details'));
  return {node,head,content,target,wrap};
}
const payload=SITEWIDE_CONTENT_DENSITY_SCRIPT_TAG.match(/atob\('([^']+)'\)/)?.[1];
if(!payload)failures.push('WordPress-safe disclosure runtime payload missing');
else try {
  const runtime=Buffer.from(payload,'base64').toString('utf8');
  const root=make('main');
  const first=section('Public game registry');
  const protectedForm=section('Multiplayer',{protectedTag:'form'});
  const existing=section('Development roadmap',{nested:true});
  const optOut=section('Supporting projects',{attrs:{'data-dtf-keep-open':''}});
  const explicit=section('Optional notes',{attrs:{'data-dtf-collapse':'true'}});
  const unknown=section('Main task');
  const previous=section('Release gate');
  previous.node.dataset.dtfDisclosure='v2';
  const v2native=make('details',{id:'native-existing'});
  const navTarget=v2native.appendChild(make('a',{id:'native:target'},'Native action'));
  const collision=make('div',{id:'dtf-disclosure-body-1'});
  for(const record of [first,protectedForm,existing,optOut,explicit,unknown,previous])root.appendChild(record.node);
  const live=section('Supporting projects');live.content.appendChild(make('div',{'aria-live':'polite'},'Live update'));root.appendChild(live.node);
  const other=make('section',{class:'content'});
  const nested=section('Release gate');
  other.appendChild(nested.node);root.appendChild(other);
  root.appendChild(collision);root.appendChild(v2native);
  const location={pathname:'/projects/',hash:''};
  const events={};const document={readyState:'complete',querySelector:s=>root.matches(s)?root:root.querySelector(s),querySelectorAll:s=>root.querySelectorAll(s),getElementById:id=>root.querySelectorAll('[id]').find(n=>n.id===id)||null,createElement:tag=>make(tag)};
  const window={addEventListener:(type,fn)=>{events[type]=fn;}};
  const run=()=>vm.runInNewContext(runtime,{document,window,location,requestAnimationFrame:fn=>fn()});
  run();
  const body=first.node.querySelector('.dtf-disclosure__body');
  const button=first.node.querySelector('.dtf-disclosure__toggle');
  assert.equal(body.hidden,true);assert.equal(body.contains(first.target),true);assert.equal(first.head.parentElement,first.wrap);
  assert.notEqual(body.id,collision.id);assert.equal(button.getAttribute('aria-controls'),body.id);
  assert.equal(button.getAttribute('aria-expanded'),'false');assert.match(button.textContent,/Show details: Public game registry/);
  button.click();assert.equal(body.hidden,false);assert.equal(button.getAttribute('aria-expanded'),'true');
  button.click();assert.equal(body.hidden,true);
  location.hash='#'+encodeURIComponent(first.target.id);events.hashchange();assert.equal(body.hidden,false);assert.equal(first.target.scrolled,true);
  button.click();location.hash='#%ZZ';events.hashchange();assert.equal(body.hidden,true);
  location.hash='#'+encodeURIComponent(navTarget.id);events.hashchange();assert.equal(v2native.open,true);assert.equal(navTarget.scrolled,true);
  assert.equal(explicit.node.dataset.dtfDisclosure,'v1');
  for(const item of [protectedForm,existing,optOut,unknown,live])assert.equal(item.node.querySelector('.dtf-disclosure__body'),null);
  assert.equal(previous.node.dataset.dtfDisclosure,'v2');
  assert.equal(other.dataset.dtfDisclosure,undefined);assert.equal(nested.node.dataset.dtfDisclosure,'v1');
  run();assert.equal(first.node.querySelectorAll('.dtf-disclosure__toggle').length,1);
  // Actual Tools/Community section layout and scoped behavior.
  const toolsRecord=section('Connected workflow',{rootClass:'section'});
  root.appendChild(toolsRecord.node);location.pathname='/unrelated/';location.hash='';run();
  assert.equal(toolsRecord.node.dataset.dtfDisclosure,undefined);
  location.pathname='/tools/';run();assert.equal(toolsRecord.node.dataset.dtfDisclosure,'v1');
  const communityRecord=section('Bring the record with you.',{rootClass:'section section-light'});
  root.appendChild(communityRecord.node);location.pathname='/community/';location.hash='#'+communityRecord.target.id;run();
  assert.equal(communityRecord.node.dataset.dtfDisclosure,'v1');
  assert.equal(communityRecord.node.querySelector('.dtf-disclosure__body').hidden,false);
  const v2Payload=SITEWIDE_VISUAL_REPAIR_SCRIPT_TAG.match(/atob\('([^']+)'\)/)?.[1];
  assert.ok(v2Payload,'WordPress-safe visual repair runtime payload missing');
  const v2Runtime=Buffer.from(v2Payload,'base64').toString('utf8');
  const v2Ref=section('References',{rootClass:'section'});
  const v2Form=section('Core literature',{rootClass:'section',protectedTag:'form'});
  const v2Existing=section('Expanded references',{rootClass:'section',nested:true});
  const v2Collision=make('div',{id:'dtf-v2-disclosure-101'});
  for(const item of [v2Ref,v2Form,v2Existing])root.appendChild(item.node);root.appendChild(v2Collision);
  location.pathname='/learn/example/';location.hash='#'+encodeURIComponent(v2Ref.target.id);
  vm.runInNewContext(v2Runtime,{document,window,location,requestAnimationFrame:fn=>fn()});
  const v2Body=v2Ref.node.querySelector('.dtf-disclosure__body');
  assert.equal(v2Ref.node.dataset.dtfDisclosure,'v2');
  assert.equal(v2Body.hidden,false);assert.notEqual(v2Body.id,v2Collision.id);
  const v2Button=v2Ref.node.querySelector('.dtf-disclosure__toggle');
  v2Button.click();assert.equal(v2Body.hidden,true);
  location.hash='#'+encodeURIComponent(v2Ref.target.id);events.hashchange();assert.equal(v2Body.hidden,false);
  assert.equal(v2Form.node.dataset.dtfDisclosure,undefined);
  assert.equal(v2Existing.node.dataset.dtfDisclosure,undefined);
  console.log('Disclosure behavior: route scope, current headings, explicit opt-in/out, protected controls, native/details, unique IDs, original content, initial/deferred hash navigation and v1/v2 idempotence passed.');
} catch(error){failures.push('disclosure runtime regression: '+error.message);}

if (failures.length) {
  console.error('Content-density V1 verification failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  version: 'v1',
  routes: Object.keys(expected),
  disclosureSections: Object.values(expected).reduce((sum, labels) => sum + labels.length, 0),
  accessibility: ['aria-expanded', 'aria-controls', '44px target', 'reduced motion', 'no-JS content remains visible'],
}, null, 2));
