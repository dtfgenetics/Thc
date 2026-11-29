import {describe,it,expect} from 'vitest';
import {measurePhoto,measureSharpness,connectedRegions,suggestObservations,validatePhoto} from './photoEvidence';
describe('photo evidence',()=>{
 it('measures opaque green and yellow pixels',()=>{
  const m=measurePhoto(new Uint8ClampedArray([0,255,0,255,255,255,0,255,0,0,0,0]));
  expect(m.green).toBe(.5);expect(m.yellow).toBe(.5);expect(m.limited).toBe(true);
 });
 it('rejects empty and transparent samples',()=>{
  expect(()=>measurePhoto(new Uint8ClampedArray())).toThrow();
  expect(()=>measurePhoto(new Uint8ClampedArray([0,0,0,0]))).toThrow();
 });
});

it('excludes neutral background from candidate color denominator',()=>{
 const m=measurePhoto(new Uint8ClampedArray([0,255,0,255,255,255,0,255,128,128,128,255]));
 expect(m.candidateCoverage).toBe(2/3);expect(m.candidateYellow).toBe(.5);
 expect(measurePhoto(new Uint8ClampedArray([128,128,128,255])).candidateYellow).toBeNull();
});

it('measures spatial detail without treating transparent edges as detail',()=>{
 const p=new Uint8ClampedArray(36);for(let i=3;i<p.length;i+=4)p[i]=255;
 expect(measureSharpness(p,3,3)).toBe(0);
 p[16]=p[17]=p[18]=255;
 expect(measureSharpness(p,3,3)).toBeGreaterThan(0);
 p[19]=0;expect(measureSharpness(p,3,3)).toBeNull();
 expect(()=>measureSharpness(p,4,3)).toThrow();
});

it('keeps diagonal and row-boundary pixels separate',()=>{
 expect(connectedRegions(new Uint8Array([1,0,1,0,1,0]),3,2).map(r=>r.area)).toEqual([1,1,1]);
 expect(connectedRegions(new Uint8Array([1,1,0,1,0,0]),3,2)).toEqual([{area:3,left:0,right:1,top:0,bottom:1,perimeter:8,centroidX:1/3,centroidY:1/3}]);
 expect(connectedRegions(new Uint8Array(4),2,2)).toEqual([]);
 expect(()=>connectedRegions(new Uint8Array(4),3,2)).toThrow();
});

it('filters isolated brown pixels but retains connected patches',()=>{
 const p=new Uint8ClampedArray(4*4*4);for(let i=0;i<16;i++)p.set([128,128,128,255],i*4);
 for(const i of [0,1,4,15])p.set([128,64,16,255],i*4);
 const m=measurePhoto(p,4,4);expect(m.brownRegionCount).toBe(1);expect(m.largestBrownRegion).toBe(3);expect(m.discardedBrownRegions).toBe(1);
});

it('only suggests observations for adequate candidate color coverage',()=>{
 const p=new Uint8ClampedArray(400);for(let i=0;i<100;i++)p.set([255,255,0,255],i*4);
 expect(suggestObservations(measurePhoto(p,10,10)).map(s=>s.code)).toContain('interveinal-yellowing');
 expect(suggestObservations(measurePhoto(p.slice(0,4)))).toEqual([]);
});

it('rejects incomplete dimensions and empty files',()=>{
 const p=new Uint8ClampedArray([0,255,0,255]);
 expect(()=>measurePhoto(p,1)).toThrow();
 expect(()=>measurePhoto(p,2,1)).toThrow();
 expect(()=>validatePhoto({type:'image/png',size:0})).toThrow();
 expect(()=>validatePhoto({type:'image/png',size:1})).not.toThrow();
});
