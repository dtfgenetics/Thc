import {it,expect} from 'vitest';
import {measureTexture} from '../vision/textureAnalysis';
it('measures uniform and contrasting opaque pixels',()=>{
 expect(measureTexture(new Uint8ClampedArray([0,0,0,255,0,0,0,255]),2,1)).toEqual({pairs:1,meanSquaredContrast:0});
 expect(measureTexture(new Uint8ClampedArray([0,0,0,255,255,255,255,255]),2,1).meanSquaredContrast).toBeCloseTo(65025);
});
it('excludes masked and transparent neighbors',()=>{
 const p=new Uint8ClampedArray([0,0,0,255,255,255,255,255]);
 expect(measureTexture(p,2,1,new Uint8Array([1,0]))).toEqual({pairs:0,meanSquaredContrast:null});
 p[7]=0;
 expect(measureTexture(p,2,1).pairs).toBe(0);
});
it('rejects malformed dimensions and masks',()=>{
 expect(()=>measureTexture(new Uint8ClampedArray(4),2,1)).toThrow();
 expect(()=>measureTexture(new Uint8ClampedArray(4),1,1,new Uint8Array([2]))).toThrow();
});
