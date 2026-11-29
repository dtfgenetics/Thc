import {describe,it,expect} from 'vitest';
import {measurePhoto} from './photoEvidence';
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
