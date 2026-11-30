import {it,expect} from 'vitest';
import {measurePhotoDescriptors} from '../../photoEvidence';
it('computes descriptors on uniform opaque pixels',()=>{
 const p=new Uint8ClampedArray(Array.from({length:9},()=>[0,255,0,255]).flat());
 const r=measurePhotoDescriptors(p,3,3);
 expect(r.green).toBe(1);expect(r.texture.pairs).toBe(12);
 expect(r.texture.meanSquaredContrast).toBe(0);
 expect(r.edgeSamples).toBe(1);expect(r.meanEdgeMagnitude).toBeCloseTo(0);
 expect(r.regionCoverage).toBeNull();
});
it('excludes masked background from every descriptor',()=>{
 const p=new Uint8ClampedArray([0,255,0,255,255,255,0,255]);
 const r=measurePhotoDescriptors(p,2,1,new Uint8Array([1,0]));
 expect(r.yellow).toBe(0);expect(r.regionCoverage).toBe(0.5);
 expect(r.texture.pairs).toBe(0);expect(r.meanEdgeMagnitude).toBeNull();
});
