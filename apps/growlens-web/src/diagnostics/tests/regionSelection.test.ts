import {it,expect} from 'vitest';
import {rectangularRegionMask} from '../vision/regionSelection';
it('selects the intended quadrant',()=>expect([...rectangularRegionMask(2,2,{left:.5,top:0,right:1,bottom:.5})]).toEqual([0,1,0,0]));
it('covers the full image at unit bounds',()=>expect([...rectangularRegionMask(3,2,{left:0,top:0,right:1,bottom:1})]).toEqual([1,1,1,1,1,1]));
it('rejects inverted or nonfinite bounds',()=>{
 expect(()=>rectangularRegionMask(2,2,{left:.8,top:0,right:.2,bottom:1})).toThrow();
 expect(()=>rectangularRegionMask(2,2,{left:NaN,top:0,right:1,bottom:1})).toThrow();
});
