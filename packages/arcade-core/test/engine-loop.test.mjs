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
    events:new AbortController(),settings:{},bus:{clear:noop},
    ui:{showResults:noop,hidePanels:noop,showHud:noop,setScore:noop,showPause:noop,showMenu:noop,destroy:noop,showError:noop},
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
