import {it,expect} from 'vitest';
import {applyRegionMask} from '../vision/segmentation';
import {measurePhoto} from '../vision/colorAnalysis';
it('excludes background from color measurement without mutating input',()=>{
 const input=new Uint8ClampedArray([0,255,0,255,255,255,0,255]);
 const result=applyRegionMask(input,new Uint8Array([1,0]),2,1);
 expect(result.selected).toBe(1);
 expect(result.coverage).toBe(0.5);
 expect(measurePhoto(result.pixels,2,1).yellow).toBe(0);
 expect(input[7]).toBe(255);
});
it('rejects invalid dimensions and nonbinary masks',()=>{
 const input=new Uint8ClampedArray(4);
 expect(()=>applyRegionMask(input,new Uint8Array([2]),1,1)).toThrow();
 expect(()=>applyRegionMask(input,new Uint8Array([1]),2,1)).toThrow();
});
