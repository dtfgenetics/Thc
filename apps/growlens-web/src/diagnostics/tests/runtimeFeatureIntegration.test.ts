import {it,expect} from 'vitest';
import {measurePhotoDescriptors} from '../../photoEvidence';
it('reports foreground candidates separately from original exposure',()=>{
 const p=new Uint8ClampedArray([0,255,0,255,128,128,128,255]);
 const r=measurePhotoDescriptors(p,2,1);
 expect(r.exposure.samples).toBe(2);
 expect(r.foregroundCandidate.coverage).toBe(0.5);
 expect(r.foregroundCandidate.regionCount).toBe(1);
 expect(r.foregroundCandidate.largestRegion?.area).toBe(1);
});
it('respects explicit mask and abstains on uniform selected pixels',()=>{
 const p=new Uint8ClampedArray([0,255,0,255,128,128,128,255]);
 const r=measurePhotoDescriptors(p,2,1,new Uint8Array([1,0]));
 expect(r.exposure.samples).toBe(1);expect(r.foregroundCandidate.status).toBe('unresolved');
 expect(r.regionCoverage).toBe(0.5);
});
