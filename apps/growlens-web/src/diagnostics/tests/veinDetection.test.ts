import {it,expect} from 'vitest';
import {measureVeinCandidates} from '../vision/veinDetection';
const image=(values:number[])=>new Uint8ClampedArray(values.flatMap(v=>[v,v,v,255]));
it('returns zero gradient on a uniform region',()=>{
 const r=measureVeinCandidates(image(Array(9).fill(100)),3,3);
 expect(r.samples).toBe(1);expect(r.valid[4]).toBe(1);expect(r.magnitude[4]).toBeCloseTo(0);
});
it('measures a vertical intensity edge',()=>{
 const r=measureVeinCandidates(image([0,0,255,0,0,255,0,0,255]),3,3);
 expect(r.magnitude[4]).toBeCloseTo(1020);
});
it('excludes incomplete neighborhoods and rejects malformed masks',()=>{
 const p=image(Array(9).fill(100)),mask=new Uint8Array(9).fill(1);
 mask[0]=0;expect(measureVeinCandidates(p,3,3,mask).samples).toBe(0);
 mask[0]=2;expect(()=>measureVeinCandidates(p,3,3,mask)).toThrow();
});
