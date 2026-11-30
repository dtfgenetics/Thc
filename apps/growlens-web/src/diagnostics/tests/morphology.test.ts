import {it,expect} from 'vitest';
import {measureMorphology} from '../vision/morphology';
it('measures a square region',()=>{
 const r=measureMorphology(new Uint8Array([1,1,1,1]),2,2)[0];
 expect(r.area).toBe(4);expect(r.perimeter).toBe(8);expect(r.gridCircularity).toBeCloseTo(Math.PI/4);
});
it('returns no descriptors for empty foreground',()=>expect(measureMorphology(new Uint8Array(4),2,2)).toEqual([]));
it('rejects nonbinary masks',()=>expect(()=>measureMorphology(new Uint8Array([2]),1,1)).toThrow());
