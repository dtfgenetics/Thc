import {it,expect} from 'vitest';
import {measureAnnotatedArea} from '../guidance/annotatedArea';
const full={left:0,top:0,right:1,bottom:1};
const half={...full,right:.5};
it('counts overlapping annotations once',()=>{
 const r=measureAnnotatedArea(new Uint8ClampedArray(16).fill(255),2,2,full,[half,half]);
 expect(r.fraction).toBe(.5);expect(r.affectedPixels).toBe(2);
});
it('excludes transparent pixels and reports outside annotations',()=>{
 const p=new Uint8ClampedArray(16).fill(255);p[3]=0;
 const r=measureAnnotatedArea(p,2,2,half,[full]);
 expect(r.tissuePixels).toBe(1);expect(r.affectedPixels).toBe(1);expect(r.outsidePixels).toBe(2);
});
it('returns unavailable for an empty opaque denominator',()=>{
 expect(measureAnnotatedArea(new Uint8ClampedArray(4),1,1,full,[full]).fraction).toBeNull();
});

it('distinguishes uninspected tissue from confirmed zero affected area',()=>{
 const p=new Uint8ClampedArray(16).fill(255);
 expect(measureAnnotatedArea(p,2,2,full,[]).fraction).toBeNull();
 expect(measureAnnotatedArea(p,2,2,full,[],true).fraction).toBe(0);
 expect(()=>measureAnnotatedArea(p,2,2,full,[half],true)).toThrow();
});
