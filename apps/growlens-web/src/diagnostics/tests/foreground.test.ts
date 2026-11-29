import {it,expect} from 'vitest';
import {estimateForeground} from '../vision/segmentation';
it('separates green pixels from neutral background',()=>{
 const r=estimateForeground(new Uint8ClampedArray([0,255,0,255,128,128,128,255]),2,1);
 expect([...r.mask]).toEqual([1,0]);expect(r.coverage).toBe(0.5);
});
it('abstains on uniform images',()=>{
 expect(estimateForeground(new Uint8ClampedArray([0,255,0,255]),1,1).status).toBe('unresolved');
});
it('ignores transparent pixels and rejects invalid dimensions',()=>{
 expect(estimateForeground(new Uint8ClampedArray([0,255,0,0]),1,1).coverage).toBeNull();
 expect(()=>estimateForeground(new Uint8ClampedArray(4),2,1)).toThrow();
});
