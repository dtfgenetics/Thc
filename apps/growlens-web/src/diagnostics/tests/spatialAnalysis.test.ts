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
it('rejects invalid masks',()=>expect(()=>filterSmallRegions(new Uint8Array([2]),1,1,1)).toThrow());

import {edgeOrientation,summarizeRegionAreas} from '../vision/spatialAnalysis';
it('measures horizontal gradient orientation on a vertical edge',()=>{
 const p=new Uint8ClampedArray(Array.from({length:9},(_,i)=>{const v=i%3===2?255:0;return [v,v,v,255]}).flat());
 const r=edgeOrientation(p,3,3);expect(r.samples).toBe(1);expect(r.bins?.[0]).toBe(1);
});
it('abstains on flat or excluded neighborhoods',()=>{
 const p=new Uint8ClampedArray(36).fill(255);expect(edgeOrientation(p,3,3).bins).toBeNull();
});
it('summarizes region sizes without inventing empty statistics',()=>{
 expect(summarizeRegionAreas([4,1,2,3])).toEqual({count:4,total:10,mean:2.5,median:2.5,largest:4});
 expect(summarizeRegionAreas([]).median).toBeNull();expect(()=>summarizeRegionAreas([0])).toThrow();
});
