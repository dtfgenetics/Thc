import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=html.split('// Pure exhibition logic, independently extracted in the Node tests.')[1].split('// End pure exhibition logic.')[0];
const context=vm.createContext({});
vm.runInContext(source+';globalThis.api={parseRoster,makeRace,progressAt,standings}',context);
const {parseRoster,makeRace,progressAt,standings}=context.api;
test('rejects duplicates, empty roster, invalid selected recipient',()=>{assert.throws(()=>parseRoster('A\na'));assert.throws(()=>parseRoster('A'));assert.throws(()=>makeRace(['A','B'],'C'));assert.throws(()=>parseRoster(Array.from({length:31},(_,i)=>'D'+i).join('\n')));});
test('only selected recipient finishes first; all positions bounded',()=>{const names=Array.from({length:30},(_,i)=>'Duck '+i);for(const selected of names){const ducks=makeRace(names,selected);assert.equal(standings(ducks,1)[0].name,selected);assert.equal(progressAt(standings(ducks,1)[0],1),1);for(const d of ducks)for(let i=0;i<=100;i++){const p=progressAt(d,i/100);assert.ok(p>=0&&p<=1);if(i<100)assert.ok(p<1);}}});
test('discloses exhibition and does not offer prize entry',()=>{assert.match(html,/not a random prize drawing/);assert.match(html,/there are no public prize entries/);assert.doesNotMatch(html,/localStorage|fetch\(|<form\b/);});
test('canonical source and release mirror match',()=>{assert.equal(html,readFileSync(new URL('../../site/public-route-patch/giveaway/index.html',import.meta.url),'utf8'));});

test('arena retains event disclosure even in full-screen mode',()=>{
 const arena=html.split('<section class="panel race"')[1].split('</section>')[0];
 assert.match(arena,/Scripted gift reveal · preselected recipient/);
 assert.match(arena,/id="arenaRecipient"/);
 assert.match(html,/text\('arenaRecipient',recipient\)/);
 assert.match(arena,/id="autoCamera"/);
 assert.match(arena,/id="fullscreen"/);
});
test('full browser script parses',()=>{const js=html.split('<script>')[1].split('</script>')[0];assert.doesNotThrow(()=>new vm.Script(js));});

function exerciseEventControls(html, check){
 const js=html.split('<script>')[1].split('</script>')[0];
 const nodes=new Map(), frames=new Map();let now=0,next=0;
 const gradient={addColorStop(){}};
 const ctx=new Proxy({measureText(s){return {width:s.length*7}},createLinearGradient(){return gradient},createRadialGradient(){return gradient}}, {get(target,k){return k in target?target[k]:()=>{}}});
 class Node {
  constructor(){this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.children=[];this.style={};this.events={};this.attributes={};}
  addEventListener(n,fn){this.events[n]=fn}
  click(){if(!this.disabled)this.events.click?.()}
  append(...items){this.children.push(...items);if(!this.value&&items[0]?.value)this.value=items[0].value}
  replaceChildren(){this.children=[];this.value=''}
  setAttribute(k,v){this.attributes[k]=v}
  getContext(){return ctx}
  getBoundingClientRect(){return {width:960,height:540}}
  closest(){return arena}
  focus(){}
 }
 const arena=new Node();
 for(const id of [...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))nodes.set(id,new Node());
 const get=id=>{if(!nodes.has(id))throw Error('Missing DOM node: '+id);return nodes.get(id)};
 get('names').value='Snowflake\nHolly\nNoel';
 const doc={getElementById:get,createElement:()=>new Node(),addEventListener(){},fullscreenElement:null};
 const fakeWindow={addEventListener(){}};
 const request=fn=>{frames.set(++next,fn);return next};
 const cancel=id=>frames.delete(id);
 const advance=ms=>{now+=ms;const work=[...frames.entries()];frames.clear();for(const [,fn] of work)fn(now)};
 new Function('document','window','matchMedia','performance','requestAnimationFrame','cancelAnimationFrame','devicePixelRatio',js)(doc,fakeWindow,()=>({matches:false}),{now:()=>now},request,cancel,1);
 check(get('start').disabled===true,'must prepare before start');
 get('gift').value='Holly';get('apply').click();check(!get('arenaStart').disabled,'arena start enabled');
 get('arenaStart').click();check(!get('countdown').hidden&&get('countdown').textContent==='3','countdown starts');check(!get('openingTitle').hidden,'opening title visible');
 advance(1000);check(get('countdown').textContent==='2','countdown ticks');
 advance(2000);check(get('countdown').hidden&&!get('arenaPause').disabled,'race starts');check(get('openingTitle').hidden,'opening title cleared');
 advance(8000);const clock=get('clock').textContent;
 get('arenaPause').click();advance(5000);check(get('clock').textContent===clock,'paused clock stable');
 get('arenaPause').click();advance(24000);
 check(get('recipient').textContent==='Holly'&&get('arenaRecipient').textContent==='Holly','both result displays agree');
 check(!get('arenaResult').hidden&&get('arenaStart').disabled,'finish controls locked');
 advance(2500);check(get('arenaRecipient').textContent==='Holly','celebration preserves recipient');
 get('dismissResult').click();check(get('arenaResult').hidden,'dismiss works');
 get('reset').click();check(get('result').hidden&&!get('arenaStart').disabled,'reset restores start');
 advance(6000);check(frames.size===0,'reset cancels celebration animation');
 get('arenaStart').click();get('reset').click();advance(4000);check(get('countdown').hidden&&get('arenaPause').disabled,'reset cancels pending start');check(get('openingTitle').hidden,'reset cancels opening title');
}

test('host countdown, pause, resume, result and reset lifecycle',()=>exerciseEventControls(html,(v,msg)=>assert.ok(v,msg)));

test('winter renderer retains accessible disclosure and animated effects',()=>{assert.match(html,/data-race-renderer="winter-river-v2"/);assert.match(html,/function celebrate\(now\)/);assert.match(html,/cancelAnimationFrame\(celebrationFrame\)/);assert.match(html,/if\(!reduce\)\{celebrationStart/);});

test('character pose animates independent articulated limbs, freezes under reduced motion',()=>{
 const body=html.split('// Begin character pose')[1].split('// End character pose')[0];
 const pose=new Function(body+';return duckPose;')();
 let movement=false;
 for(let i=0;i<500;i++){
  const p=pose(i*.03,2.17,true);
  assert.ok(Object.values(p).every(Number.isFinite));
  assert.ok(Math.abs(p.left+p.right)<1e-10);
  assert.ok(Math.abs(p.wing)<=.321&&Math.abs(p.roll)<=.091);
  if(Math.abs(p.wing)>.25)movement=true;
 }
 assert.ok(movement);
 for(const [key,value] of Object.entries(pose(5,2.17,false)))assert.equal(value,key==='blink'?1:0);
 assert.match(html,/data-duck-animation="paddle-rig-v1"/);
});

test('procedural mesh renderer preserves animated Canvas fallback',()=>{
 assert.match(html,/data-model-engine="procedural-webgl-v1"/);
 assert.match(html,/getContext\('webgl'/);
 assert.match(html,/gl\.drawElements\(gl\.TRIANGLES/);
 assert.match(html,/gl\.DEPTH_TEST/);
 assert.match(html,/data-character-renderer','canvas'/);
});

test('cinematic camera is continuous and honors reduced motion',()=>{
 const body=html.slice(html.indexOf('function smoothstep'),html.indexOf('function selectCamera'));
 const shot=new Function(body+';return cinematicCamera')();
 for(let i=0;i<=1000;i++){const a=shot(i/1000,0,true,true),b=shot((i+1)/1000,0,true,true);
  assert.ok(a.width>=.389&&a.width<=.431&&Number.isFinite(a.shift));
  assert.ok(Math.abs(a.shift-b.shift)<.002&&Math.abs(a.width-b.width)<.002);
 }
 assert.deepEqual(shot(.7,1,true,false),{shift:0,width:.43});
 assert.match(html,/id="sound"[^>]+aria-pressed="false"/);
});

test('finale particle trajectories remain finite, bounded and deterministic',()=>{
 const particle=new Function(html.slice(html.indexOf('function finaleParticle'),html.indexOf('function render(t'))+';return finaleParticle')();
 for(let i=0;i<216;i++)for(let j=0;j<=60;j++){const p=particle(i,j/10);if(p){assert.ok(Object.values(p).every(Number.isFinite));assert.ok(p.alpha>=0&&p.alpha<=1);assert.deepEqual(p,particle(i,j/10));}}
 assert.equal(particle(5,0),null);
 assert.match(html,/data-finale-engine="spark-trails-v1"/);
});

test('sculpted character geometry is bounded and distinct from spherical primitives',()=>{
 const sculpt=new Function(html.slice(html.indexOf('function sculptPoint'),html.indexOf('function createDuck3D'))+';return sculptPoint')();
 for(let k=0;k<5;k++)for(let j=0;j<=16;j++)for(let i=0;i<=28;i++){
  const th=j*Math.PI/16,ph=i*Math.PI*2/28,p=sculpt(Math.sin(th)*Math.cos(ph),Math.cos(th),Math.sin(th)*Math.sin(ph),k);
  assert.ok(p.every(Number.isFinite));assert.ok(Math.hypot(...p)<1.8);
 }
 assert.notDeepEqual(sculpt(-1,0,0,1),[-1,0,0]);
 assert.match(html,/data-duck-model="sculpted-v2"/);
 assert.match(html,/attribute vec3 normal/);
});
