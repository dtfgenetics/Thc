import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectCapabilities} from '../dist/core/CapabilityDetector.js';
function env({gl1=true,gl2=true,cores=8,memory=8,dpr=2,throwParameter=false}={}){
  const canvases=[],lost=[],store=new Map([['__thc_capability_probe__','existing']]);
  const storage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k)};
  const win={devicePixelRatio:dpr,AudioContext:class{},PointerEvent:class{},OffscreenCanvas:class{},ResizeObserver:class{},indexedDB:{open(){}},localStorage:storage,screen:{orientation:{}},matchMedia:()=>({matches:true})};
  const nav={hardwareConcurrency:cores,deviceMemory:memory,maxTouchPoints:5,getGamepads(){return []},gpu:{}};
  const doc={fullscreenEnabled:true,createElement(){
    const canvas={width:0,height:0,getContext(kind){
      if(kind==='2d')return {};
      if(kind==='webgl'&&!gl1||kind==='webgl2'&&!gl2)return null;
      return {MAX_TEXTURE_SIZE:1,getParameter(){if(throwParameter)throw Error('driver');return 8192;},getExtension(){return {loseContext(){lost.push(kind)}}}};
    }};canvases.push(canvas);return canvas;
  }};
  return {window:win,document:doc,navigator:nav,canvases,lost,store};
}
test('observes modern APIs and releases every temporary graphics resource',()=>{
  const e=env(),c=detectCapabilities(e);
  for(const key of ['canvas2d','webgl','webgl2','webgpu','touch','pointerEvents','hover','gamepad','reducedMotion','screenOrientationApi','fullscreenApi','audioContext','offscreenCanvas','resizeObserver','indexedDB','localStorage'])assert.equal(c[key],true,key);
  assert.equal(c.maxTextureSize,8192);assert.equal(c.hardwareConcurrency,8);assert.equal(c.deviceMemoryGB,8);
  assert.equal(c.recommendedQuality,'high');assert.equal(c.maxTouchPoints,5);assert.equal(c.devicePixelRatio,2);
  assert.equal(e.canvases.length,3);assert.ok(e.canvases.every(c=>c.width===0&&c.height===0));
  assert.deepEqual(e.lost,['webgl','webgl2']);assert.deepEqual([...e.store],[['__thc_capability_probe__','existing']]);
  assert.ok(Object.isFrozen(c));
});
test('missing environment is conservative with explicit unknown indicators',()=>{
  const c=detectCapabilities({window:null,document:null,navigator:null});
  assert.equal(c.recommendedQuality,'low');assert.equal(c.deviceMemoryGB,null);assert.equal(c.hardwareConcurrency,1);
  assert.equal(c.hardwareConcurrencyKnown,false);assert.equal(c.devicePixelRatioKnown,false);
  assert.equal(c.maxTextureSize,0);assert.equal(c.canvas2d,false);assert.equal(c.localStorage,false);assert.equal(c.webgpu,false);
});
test('independent GL2 support, missing memory, weak hardware and invalid DPR',()=>{
  assert.equal(detectCapabilities(env({gl1:false})).recommendedQuality,'high');
  const e=env();delete e.navigator.deviceMemory;
  assert.equal(detectCapabilities(e).recommendedQuality,'medium');assert.equal(detectCapabilities(e).deviceMemoryGB,null);
  assert.equal(detectCapabilities(env({cores:2,memory:1})).recommendedQuality,'low');
  assert.equal(detectCapabilities(env({gl1:false,gl2:false})).recommendedQuality,'low');
  assert.equal(detectCapabilities(env({dpr:100})).devicePixelRatio,8);
  assert.equal(detectCapabilities(env({dpr:NaN})).devicePixelRatioKnown,false);
});
test('throwing getters and blocked storage degrade safely',()=>{
  const e=env({throwParameter:true});
  Object.defineProperty(e.window,'localStorage',{get(){throw Error('blocked')}});
  Object.defineProperty(e.window,'indexedDB',{get(){throw Error('blocked')}});
  Object.defineProperty(e.navigator,'hardwareConcurrency',{get(){throw Error('blocked')}});
  const c=detectCapabilities(e);assert.equal(c.localStorage,false);assert.equal(c.indexedDB,false);
  assert.equal(c.hardwareConcurrencyKnown,false);assert.equal(c.maxTextureSize,0);assert.equal(c.webgl2,true);assert.equal(e.lost.length,2);
});
test('storage collision leaves pre-existing data untouched',()=>{
  const e=env();let writes=0;
  e.window.localStorage={getItem:()=> 'existing',setItem(){writes++},removeItem(){writes++}};
  assert.equal(detectCapabilities(e).localStorage,false);assert.equal(writes,0);
});
test('storage cleanup is attempted after a failed write/read',()=>{
  const e=env();let written=false,removed=false;
  e.window.localStorage={getItem(){if(written)throw Error('blocked');return null},setItem(){written=true},removeItem(){removed=true}};
  assert.equal(detectCapabilities(e).localStorage,false);assert.equal(removed,true);
});
