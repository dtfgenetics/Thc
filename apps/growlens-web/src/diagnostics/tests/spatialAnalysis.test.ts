import {it,expect} from 'vitest';
import {filterSmallRegions,measureRegionalDistribution} from '../vision/spatialAnalysis';
it('removes isolated components but preserves connected regions',()=>{
 const m=new Uint8Array([1,1,0,0,0,0,0,0,1]);
 const r=filterSmallRegions(m,3,3,2);expect([...r.mask]).toEqual([1,1,0,0,0,0,0,0,0]);expect(r.retained).toBe(1);expect(r.removed).toBe(1);expect(m[8]).toBe(1);
});
it('keeps diagonal pixels separate',()=>expect(filterSmallRegions(new Uint8Array([1,0,0,1]),2,2,2).removed).toBe(2));
it('normalizes affected pixels by tissue and reports outside pixels',()=>{
 const r=measureRegionalDistribution(new Uint8Array([1,0,0,0,1,0,0,0,0]),new Uint8Array([1,1,0,0,0,0,0,0,0]),3,3);
 expect(r.cells[0].fraction).toBe(1);expect(r.cells[4].fraction).toBe(0);expect(r.cells[1].fraction).toBeNull();expect(r.outside).toBe(1);
});
it('rejects invalid masks',()=>expect(filterSmallRegions(new Uint8Array([2]),1,1,1)).toThrow());
