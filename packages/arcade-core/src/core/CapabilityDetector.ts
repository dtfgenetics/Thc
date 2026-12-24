/** Capability observations and conservative startup hints, never a hardware benchmark. */
import type { EffectiveQuality } from './PerformanceMonitor.js';
export type RecommendedQuality=EffectiveQuality;
export interface DeviceCapabilities {
  readonly canvas2d:boolean;readonly webgl:boolean;readonly webgl2:boolean;readonly webgpu:boolean;readonly maxTextureSize:number;
  readonly touch:boolean;readonly maxTouchPoints:number;readonly pointerEvents:boolean;readonly hover:boolean;readonly gamepad:boolean;
  readonly devicePixelRatio:number;readonly devicePixelRatioKnown:boolean;readonly hardwareConcurrency:number;readonly hardwareConcurrencyKnown:boolean;readonly deviceMemoryGB:number|null;
  readonly reducedMotion:boolean;readonly screenOrientationApi:boolean;readonly fullscreenApi:boolean;readonly audioContext:boolean;readonly offscreenCanvas:boolean;readonly resizeObserver:boolean;
  readonly indexedDB:boolean;readonly localStorage:boolean;readonly recommendedQuality:RecommendedQuality;
}
export interface CapabilityEnvironment {readonly window?:Window|null;readonly document?:Document|null;readonly navigator?:Navigator|null}
function safe<T>(read:()=>T,fallback:T):T{try{return read();}catch{return fallback;}}
function positive(v:unknown):v is number{return typeof v==='number'&&Number.isFinite(v)&&v>0;}
function canvasProbe(doc:Document|null,kind:'2d'|'webgl'|'webgl2'){
  let canvas:HTMLCanvasElement|null=null;
  let gl:WebGLRenderingContext|WebGL2RenderingContext|null=null;
  try{
    canvas=doc?.createElement('canvas')??null;if(!canvas)return {supported:false,max:0};
    canvas.width=canvas.height=1;
    if(kind==='2d')return {supported:!!canvas.getContext('2d'),max:0};
    gl=kind==='webgl2'?canvas.getContext('webgl2'):canvas.getContext('webgl');
    if(!gl)return {supported:false,max:0};
    const max:unknown=safe(()=>gl!.getParameter(gl!.MAX_TEXTURE_SIZE),0);
    return {supported:true,max:positive(max)?Math.floor(max):0};
  }catch{return {supported:false,max:0};}
  finally{
    if(gl)safe(()=>gl!.getExtension('WEBGL_lose_context')?.loseContext(),undefined);
    if(canvas){safe(()=>{canvas!.width=0;},undefined);safe(()=>{canvas!.height=0;},undefined);}
  }
}
function storageProbe(win:Window|null):boolean{
  let storage:Storage|undefined,key:string|undefined;
  try{
    storage=win?.localStorage;if(!storage)return false;
    const k='__thc_capability_probe__:'+Math.random().toString(36).slice(2)+':'+Date.now();
    if(storage.getItem(k)!==null)return false; // never overwrite an existing record
    key=k;storage.setItem(k,'1');
    return storage.getItem(k)==='1';
  }catch{return false;}
  finally{if(storage&&key)safe(()=>storage!.removeItem(key!),undefined);}
}
export function detectCapabilities(env?:CapabilityEnvironment):DeviceCapabilities{
  // A caller can supply a partial environment, including explicit nulls.
  const win=env?safe(()=>env.window??null,null):safe(()=>globalThis.window??null,null);
  const doc=env?safe(()=>env.document??null,null):safe(()=>globalThis.document??null,null);
  const nav=env?safe(()=>env.navigator??null,null):safe(()=>globalThis.navigator??null,null);
  const w=win as (Window&{AudioContext?:unknown;webkitAudioContext?:unknown;PointerEvent?:unknown;OffscreenCanvas?:unknown;ResizeObserver?:unknown})|null;
  const n=nav as (Navigator&{deviceMemory?:unknown;gpu?:unknown})|null;
  const gl1=canvasProbe(doc,'webgl'),gl2=canvasProbe(doc,'webgl2');
  const canvas2d=canvasProbe(doc,'2d').supported;
  const rawPoints=safe(()=>n?.maxTouchPoints,undefined);
  const points=positive(rawPoints)?Math.floor(rawPoints):0;
  const rawDpr=safe(()=>w?.devicePixelRatio,undefined),rawCores=safe(()=>n?.hardwareConcurrency,undefined),rawMemory=safe(()=>n?.deviceMemory,undefined);
  const dprKnown=positive(rawDpr),coresKnown=positive(rawCores)&&rawCores>=1;
  const cores=coresKnown?Math.floor(rawCores):1,memory=positive(rawMemory)?rawMemory:null;
  const match=(q:string)=>safe(()=>w?.matchMedia(q).matches===true,false);
  const weak=!canvas2d&&!(gl1.supported||gl2.supported)||cores<=2||(memory!==null&&memory<2);
  const recommendedQuality:RecommendedQuality=weak||!(gl1.supported||gl2.supported)?'low':gl2.supported&&cores>=4&&memory!==null&&memory>=4?'high':'medium';
  return Object.freeze({
    canvas2d,webgl:gl1.supported,webgl2:gl2.supported,webgpu:safe(()=>typeof n?.gpu==='object'&&n.gpu!==null,false),maxTextureSize:Math.max(gl1.max,gl2.max),
    touch:points>0||safe(()=>!!w&&'ontouchstart' in w,false),maxTouchPoints:points,pointerEvents:safe(()=>typeof w?.PointerEvent==='function',false),hover:match('(hover: hover)'),
    gamepad:safe(()=>typeof n?.getGamepads==='function',false),devicePixelRatio:dprKnown?Math.min(8,Math.max(.5,rawDpr)):1,devicePixelRatioKnown:dprKnown,hardwareConcurrency:cores,hardwareConcurrencyKnown:coresKnown,deviceMemoryGB:memory,
    reducedMotion:match('(prefers-reduced-motion: reduce)'),screenOrientationApi:safe(()=>!!w?.screen?.orientation,false),
    fullscreenApi:safe(()=>doc?.fullscreenEnabled===true,false),
    audioContext:safe(()=>typeof w?.AudioContext==='function',false)||safe(()=>typeof w?.webkitAudioContext==='function',false),
    offscreenCanvas:safe(()=>typeof w?.OffscreenCanvas==='function',false),resizeObserver:safe(()=>typeof w?.ResizeObserver==='function',false),
    indexedDB:safe(()=>typeof w?.indexedDB?.open==='function',false),localStorage:storageProbe(win),recommendedQuality
  });
}
