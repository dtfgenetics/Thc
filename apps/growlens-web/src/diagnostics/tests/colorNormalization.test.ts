import {it,expect} from 'vitest';
import {normalizeNeutralReference} from '../vision/colorNormalization';
it('corrects a known neutral reference without mutating original',()=>{
 const p=new Uint8ClampedArray(Array.from({length:4},()=>[80,100,120,255]).flat());
 const r=normalizeNeutralReference(p,2,2,new Uint8Array([1,1,1,1]));
 expect(r.status).toBe('corrected');expect([...r.pixels.slice(0,4)]).toEqual([100,100,100,255]);expect(p[0]).toBe(80);
});
it('abstains on insufficient or clipped reference samples',()=>{
 const p=new Uint8ClampedArray([255,100,100,255]);
 expect(normalizeNeutralReference(p,1,1,new Uint8Array([1])).status).toBe('unresolved');
});
it('rejects invalid masks',()=>expect(()=>normalizeNeutralReference(new Uint8ClampedArray(4),1,1,new Uint8Array([2]))).toThrow());
