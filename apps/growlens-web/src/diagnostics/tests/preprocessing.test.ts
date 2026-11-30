import {it,expect} from 'vitest';
import {rgbToLab,rgbToHsv,luminanceEntropy} from '../vision/preprocessing';
it('converts D65 white and black',()=>{
 const w=rgbToLab(255,255,255);expect(w.l).toBeCloseTo(100);expect(w.a).toBeCloseTo(0);expect(w.b).toBeCloseTo(0);
 expect(rgbToLab(0,0,0).l).toBe(0);
});
it('converts primary red to reference Lab',()=>{const r=rgbToLab(255,0,0);expect(r.l).toBeCloseTo(53.24,2);expect(r.a).toBeCloseTo(80.09,2);expect(r.b).toBeCloseTo(67.20,2);});
it('represents achromatic hue as undefined',()=>{expect(rgbToHsv(128,128,128).h).toBeNull();expect(rgbToHsv(0,255,0)).toEqual({h:120,s:1,v:1});expect(()=>rgbToLab(-1,0,0)).toThrow();});
it('measures binary luminance entropy',()=>{const p=new Uint8ClampedArray([0,0,0,255,255,255,255,255]);expect(luminanceEntropy(p,2,1).entropy).toBe(1);expect(luminanceEntropy(p,2,1,new Uint8Array([1,0])).entropy).toBe(0);});
it('abstains on transparent samples',()=>expect(luminanceEntropy(new Uint8ClampedArray(4),1,1).entropy).toBeNull());
