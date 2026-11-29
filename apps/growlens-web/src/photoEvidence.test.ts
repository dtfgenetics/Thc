import {describe,it,expect} from 'vitest';
import {measurePhoto,measureSharpness,connectedRegions} from './photoEvidence';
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
 expect(connectedRegions(new Uint8Array([1,1,0,1,0,0]),3,2)).toEqual([{area:3,left:0,right:1,top:0,bottom:1}]);
 expect(connectedRegions(new Uint8Array(4),2,2)).toEqual([]);
 expect(()=>connectedRegions(new Uint8Array(4),3,2)).toThrow();
});
