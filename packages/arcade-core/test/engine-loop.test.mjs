import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../dist/core/Engine.js';

// Exercise compiled Engine + GameLoop without mounting browser UI.
function fixture(t, update) {
  const previous=globalThis.document;
  globalThis.document={hidden:false};
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous});
  const pending=new Map();
  let id=0;
  const noop=()=>{};
  const engine=Object.assign(Object.create(Engine.prototype),{
    adapterAttached:true,session:0,loop:null,state:'menu',gameState:null,completedRuns:0,
    events:new AbortController(),settings:{},bus:{clear:noop,emit:noop},
    ui:{getGameLayer:()=>null,showResults:noop,hidePanels:noop,showHud:noop,setScore:noop,showPause:noop,showMenu:noop,destroy:noop,showError:noop},
    adapter:{newGame:()=>0,render:noop,score:n=>n,destroy:noop,fixedUpdate:update},
    options:{loopOptions:{fixedTimestepMs:10,raf:cb=>{pending.set(++id,cb);return id},cancelRaf:key=>pending.delete(key)}}
  });
  t.after(()=>engine.destroy());
  function tick(ms){assert.equal(pending.size,1);const [key,cb]=pending.entries().next().value;pending.delete(key);cb(ms)}
  return {engine,pending,tick};
}
const step=n=>({state:n+1,event:{score:n+1}});
test('event-driven adapters never schedule frames',t=>{
  const {engine,pending}=fixture(t);
  engine.startNew();assert.equal(engine.getState(),'playing');assert.equal(pending.size,0);
});
test('pause, hidden resume, stale callback, restart and destruction',t=>{
  const {engine,pending,tick}=fixture(t,step);
  engine.startNew();tick(0);tick(11);assert.equal(engine.gameState,1);
  const stale=pending.values().next().value;
  engine.pause();assert.equal(pending.size,0);
  document.hidden=true;engine.resume();assert.equal(engine.getState(),'paused');
  document.hidden=false;engine.resume();tick(9000);assert.equal(engine.gameState,1);
  engine.restart();stale(9100);assert.equal(engine.gameState,0);assert.equal(pending.size,1);
  engine.quitToMenu();assert.equal(pending.size,0);
  engine.startNew();engine.destroy();engine.destroy();engine.startNew();
  assert.equal(engine.getState(),'destroyed');assert.equal(pending.size,0);
});
test('completion stops catch-up and counts once',t=>{
  const {engine,pending,tick}=fixture(t,()=>({state:1,event:{score:1,result:{outcome:'win'}}}));
  engine.startNew();tick(0);tick(50);
  assert.equal(engine.getState(),'results');assert.equal(engine.completedRuns,1);assert.equal(pending.size,0);
});
test('simulation failure cancels scheduling',t=>{
  const {engine,pending,tick}=fixture(t,()=>{throw Error('fixture')});
  engine.startNew();tick(0);tick(20);
  assert.equal(engine.getState(),'error');assert.equal(pending.size,0);
});

test('return to arcade stops simulation before calling the host and cannot return after destroy', t => {
  const {engine, pending} = fixture(t, step);
  let returns = 0;
  engine.options.onReturn = () => {
    returns++;
    assert.equal(pending.size, 0);
    assert.equal(engine.getState(), 'menu');
  };
  engine.startNew();
  engine.returnToArcade();
  assert.equal(returns, 1);
  engine.destroy();
  engine.returnToArcade();
  assert.equal(returns, 1);
});

test('destroy during newGame cannot resurrect the engine', t => {
  const {engine, pending} = fixture(t, step);
  engine.adapter.newGame = () => { engine.destroy(); return 42; };
  engine.startNew();
  assert.equal(engine.getState(), 'destroyed');
  assert.equal(engine.gameState, null);
  assert.equal(pending.size, 0);
});

test('a stale pause callback cannot replace the new session panel', t => {
  const {engine, pending} = fixture(t, step);
  let pausePanels = 0;
  engine.ui.showPause = () => pausePanels++;
  engine.adapter.render = (_state, active) => { if (!active) engine.restart(); };
  engine.startNew();
  engine.pause();
  assert.equal(engine.getState(), 'playing');
  assert.equal(pausePanels, 0);
  assert.equal(pending.size, 1);
});

test('score callback that destroys the engine cannot write to its retired HUD', t => {
  const {engine, pending} = fixture(t, step);
  let hudWrites = 0;
  engine.ui.setScore = () => hudWrites++;
  engine.adapter.score = () => { engine.destroy(); return 0; };
  engine.startNew();
  assert.equal(engine.getState(), 'destroyed');
  assert.equal(hudWrites, 0);
  assert.equal(pending.size, 0);
});

test('a superseded action render cannot write an old score or fail the new session', t => {
  const {engine, pending} = fixture(t, step);
  const scores = [];
  engine.ui.setScore = score => scores.push(score);
  engine.adapter.act = () => ({state: 42, event: {score: 42}});
  engine.adapter.render = state => {
    if (state === 42) { engine.restart(); throw new Error('stale render error'); }
  };
  engine.startNew();
  engine.act('input');
  assert.equal(engine.getState(), 'playing');
  assert.deepEqual(scores, [0, 0]);
  assert.equal(pending.size, 1);
});

test('hidden document blocks input and fixed updates before visibility event delivery', t => {
  const {engine, pending, tick} = fixture(t, step);
  let actions = 0;
  engine.adapter.act = () => { actions++; return null; };
  engine.startNew();
  document.hidden = true;
  engine.act('input');
  assert.equal(actions, 0);
  assert.equal(engine.getState(), 'paused');
  assert.equal(pending.size, 0);
  document.hidden = false;
  engine.resume();
  tick(0);
  document.hidden = true;
  tick(20);
  assert.equal(engine.gameState, 0);
  assert.equal(engine.getState(), 'paused');
  assert.equal(pending.size, 0);
});

test('load reports failure when initial loop scheduling fails', async t => {
  const {engine, pending} = fixture(t, step);
  engine.store = {read: () => ({data: 5})};
  engine.options.loopOptions.raf = () => { throw new Error('scheduler unavailable'); };
  const result = await engine.loadFromSlot('1');
  assert.equal(result.ok, false);
  assert.equal(engine.getState(), 'error');
  assert.equal(pending.size, 0);
});

test('load validation that closes the engine cannot resurrect it', async t => {
  const {engine, pending} = fixture(t, step);
  engine.store = {read: () => { engine.destroy(); return {data: 5}; }};
  const result = await engine.loadFromSlot('1');
  assert.equal(result.ok, false);
  assert.equal(engine.getState(), 'destroyed');
  assert.equal(pending.size, 0);
});

test('synchronous adapter input during initial render is ignored', t => {
  const {engine, pending} = fixture(t, step);
  let actions = 0;
  engine.adapter.act = () => { actions++; return null; };
  engine.adapter.render = (_state, active) => { if (active) engine.act('input'); };
  engine.startNew();
  assert.equal(actions, 0);
  assert.equal(pending.size, 1);
  engine.act('input');
  assert.equal(actions, 1);
});

test('shared input edges survive zero-step renders and are consumed exactly once in catch-up updates', t => {
  const {engine,pending,tick}=fixture(t,step);
  let edge=true;
  const seen=[];
  const input={setEnabled(on){if(!on)edge=false},pollGamepads(){},endFrame(){edge=false},destroy(){}};
  engine.input=input;
  engine.adapter.fixedUpdate=(n,dt,actual)=>{
    assert.equal(actual,input);
    seen.push(edge);
    return {state:n+1,event:{score:n+1}};
  };
  engine.startNew();
  edge=true;
  tick(0);tick(5);
  assert.equal(edge,true,"render-only scheduler ticks must not consume a press");
  tick(35);
  assert.deepEqual(seen,[true,false,false]);
  engine.pause();
  assert.equal(pending.size,0);
  assert.equal(edge,false);
});

test('opt-in shared input is disabled on a terminal result and destroyed with its engine',t=>{
  const {engine,tick,pending}=fixture(t,()=>({state:1,event:{score:1,result:{outcome:'win'}}}));
  let enabled=false,destroys=0;
  engine.input={setEnabled(on){enabled=on},pollGamepads(){},endFrame(){},destroy(){destroys++}};
  engine.adapter.focus=()=>{};
  engine.startNew();assert.equal(enabled,true);
  tick(0);tick(10);assert.equal(enabled,false);assert.equal(pending.size,0);
  engine.destroy();engine.destroy();assert.equal(destroys,1);
});

test('performance integration records unclamped rendered intervals and preserves history on resume',async t=>{
  const {PerformanceMonitor}=await import('../dist/core/PerformanceMonitor.js');
  const {engine,tick}=fixture(t,step);
  engine.settings.quality='auto';
  engine.options.loopOptions.maxDeltaMs=20;
  engine.options.loopOptions.targetFps=30;
  engine.performanceMonitor=new PerformanceMonitor({targetFps:30,warmupFrames:1,hysteresisFrames:1,degradeCooldownMs:0});
  const rendered=[];engine.adapter.renderFrame=(_s,settings)=>rendered.push(settings.quality);
  engine.startNew();tick(0);tick(100);
  const p=engine.getDiagnostics().performance;
  assert.equal(p.fps,10);assert.equal(p.simulationStepsInWindow,2);assert.equal(p.droppedSimulationMsTotal,80);
  assert.equal(p.effectiveQuality,'medium');assert.equal(engine.getSettings().quality,'auto');
  tick(134);assert.equal(rendered.at(-1),'medium');
  engine.updateSettings({quality:'high'});assert.equal(engine.getEffectiveQuality(),'high');
  const beforePause=engine.getDiagnostics().performance;
  engine.pause();
  document.hidden=true;engine.resume();assert.equal(engine.getState(),'paused');
  assert.equal(engine.getDiagnostics().performance,beforePause);
  document.hidden=false;engine.resume();tick(9000);
  assert.equal(engine.getDiagnostics().performance.sampleCount,beforePause.sampleCount);
  assert.equal(engine.getDiagnostics().performance.droppedSimulationMsTotal,beforePause.droppedSimulationMsTotal);
  engine.restart();assert.equal(engine.getDiagnostics().performance.sampleCount,0);
  engine.destroy();engine.performanceMonitor.recordFrame({intervalMs:16});
  assert.equal(engine.getDiagnostics().performance.sampleCount,0);
});


test('opt-in audio follows gameplay lifecycle and settings without affecting old adapters',t=>{
  const {engine}=fixture(t,step);
  const actions=[];
  engine.audio={
    pauseAll(){actions.push('pause')}, resumeAll(){actions.push('resume')},
    stopMusic(opts){assert.equal(opts.fadeOutMs,0);actions.push('stopMusic');return Promise.resolve()},
    stopAllSfx(){actions.push('stopSfx')},dispose(){actions.push('dispose')},
    setMasterVolume(v){actions.push(v)},setMuted(v){actions.push(v)},getStats(){return {supported:true}}
  };
  engine.startNew();assert.equal(actions.at(-1),'resume');
  engine.updateSettings({masterVolume:.25,muted:true});assert.deepEqual(actions.slice(-2),[.25,true]);
  engine.pause();assert.equal(actions.at(-1),'pause');
  engine.resume();assert.equal(actions.at(-1),'resume');
  engine.quitToMenu();assert.deepEqual(actions.slice(-2),['stopMusic','stopSfx']);
  engine.destroy();assert.equal(actions.at(-1),'dispose');assert.equal(engine.audio,null);
});

test('engine exposes asset diagnostics and disposes shared assets on destroy even if adapter teardown throws', t => {
  const {engine} = fixture(t, step);
  let disposed=0;
  engine.assets={getStats:()=>({pending:1}),dispose:()=>disposed++};
  assert.deepEqual(engine.getDiagnostics().assets,{pending:1});
  engine.adapter.destroy=()=>{throw Error('adapter teardown')};
  assert.throws(()=>engine.destroy(),/adapter teardown/);
  assert.equal(disposed,1);
  assert.equal(engine.getDiagnostics().assets,null);
});
test('startup manifest gates game start, reports real progress, and hands results to the adapter', async t => {
  const {engine,pending}=fixture(t,step);
  engine.state='loading';
  engine.adapter.assets=[{key:'hit',kind:'audio',url:'hit.wav'}];
  let finish,received,shown=0;
  engine.ui.updateLoading=(done,total)=>{assert.equal(done,1);assert.equal(total,1)};
  engine.ui.showMenu=()=>shown++;
  engine.adapter.onAssetsLoaded=r=>received=r;
  engine.assets={loadManifest:async(_specs,opts)=>{
    opts.onProgress({loaded:1,failed:0,cancelled:0,total:1});
    return new Promise(resolve=>finish=resolve);
  },dispose(){}};
  const ready=engine.prepareAssets();
  engine.startNew();assert.equal(engine.getState(),'loading');assert.equal(pending.size,0);
  assert.equal((await engine.loadFromSlot('1')).ok,false);
  finish({loaded:new Map([['hit',new ArrayBuffer(2)]]),failed:[],cancelled:false});
  await ready;assert.ok(received);assert.equal(engine.getState(),'menu');assert.equal(shown,1);
  engine.startNew();assert.equal(engine.getState(),'playing');
});
test('required asset failure prevents start, destroys assets, and shows nonrecoverable error', async t => {
  const {engine,pending}=fixture(t,step);
  engine.state='loading';engine.adapter.assets=[{key:'x',kind:'text',url:'x'}];
  let disposed=0,errors=0;
  engine.ui.showError=(_message,recoverable)=>{assert.equal(recoverable,false);errors++};
  engine.assets={loadManifest:async()=>({loaded:new Map(),failed:[{key:'x',optional:false}],cancelled:true}),dispose:()=>disposed++};
  await engine.prepareAssets();assert.equal(errors,1);assert.equal(engine.getState(),'error');
  assert.equal(disposed,1);engine.startNew();assert.equal(pending.size,0);
});
test('destroy while startup manifest pending cannot resurrect menu or call asset handler', async t => {
  const {engine}=fixture(t,step);
  engine.state='loading';engine.adapter.assets=[{key:'x',kind:'text',url:'x'}];
  let finish,shown=0,received=0;
  engine.ui.showMenu=()=>shown++;engine.adapter.onAssetsLoaded=()=>received++;
  engine.assets={loadManifest:()=>new Promise(resolve=>finish=resolve),dispose(){}};
  const ready=engine.prepareAssets();engine.destroy();
  finish({loaded:new Map(),failed:[],cancelled:false});await ready;
  assert.equal(engine.getState(),'destroyed');assert.equal(shown,0);assert.equal(received,0);
});
