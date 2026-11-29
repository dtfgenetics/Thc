import {it,expect} from 'vitest';
import {advancedDescriptors} from '../vision/advancedDescriptors';
it('combines color and spatial measurements without asserting tissue',()=>{
 const p=new Uint8ClampedArray([255,255,255,255,0,0,0,255]);
 const r=advancedDescriptors(p,2,1);
 expect(r.samples).toBe(2);expect(r.meanLab?.l).toBeCloseTo(50,3);expect(r.entropy.entropy).toBe(1);expect(r.distribution).toBeNull();
});
it('excludes affected pixels outside the supplied region',()=>{
 const p=new Uint8ClampedArray(8).fill(255);
 const r=advancedDescriptors(p,2,1,new Uint8Array([1,0]),new Uint8Array([1,1]));
 expect(r.samples).toBe(1);expect(r.distribution?.outside).toBe(1);expect(r.areas?.total).toBe(1);
});

it('excludes transparent pixels from spatial denominators',()=>{
 const p=new Uint8ClampedArray([255,255,255,255,0,0,0,0]);
 const r=advancedDescriptors(p,2,1,new Uint8Array([1,1]),new Uint8Array([1,1]));
 expect(r.samples).toBe(1);expect(r.areas?.total).toBe(1);expect(r.distribution?.outside).toBe(1);
});
it('rejects an affected mask without a tissue denominator',()=>{
 expect(()=>advancedDescriptors(new Uint8ClampedArray(4),1,1,undefined,new Uint8Array([1]))).toThrow();
});
