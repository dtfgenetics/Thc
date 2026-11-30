import {it,expect} from 'vitest';
import {measureAffectedArea} from '../guidance/severity';
it('uses tissue area rather than image area',()=>{
 expect(measureAffectedArea(new Uint8Array([1,1,0,0]),new Uint8Array([1,0,1,0]))).toEqual({tissuePixels:2,affectedPixels:1,outsidePixels:1,fraction:0.5});
});
it('does not interpret missing tissue as healthy',()=>{
 expect(measureAffectedArea(new Uint8Array([0]),new Uint8Array([0])).fraction).toBeNull();
});
it('rejects malformed masks',()=>{
 expect(()=>measureAffectedArea(new Uint8Array([2]),new Uint8Array([0]))).toThrow();
 expect(()=>measureAffectedArea(new Uint8Array([1]),new Uint8Array(2))).toThrow();
});
