import {it,expect} from 'vitest';
import {evaluateMask} from '../vision/maskEvaluation';
it('computes confusion counts and overlap metrics',()=>{
 expect(evaluateMask(new Uint8Array([1,1,0,0]),new Uint8Array([1,0,1,0]))).toEqual({tp:1,fp:1,fn:1,tn:1,iou:1/3,dice:0.5,precision:0.5,recall:0.5,specificity:0.5});
});
it('does not reward empty masks with perfect overlap',()=>{
 const r=evaluateMask(new Uint8Array([0]),new Uint8Array([0]));
 expect(r.iou).toBeNull();expect(r.dice).toBeNull();expect(r.specificity).toBe(1);
});
it('rejects mismatched and nonbinary masks',()=>{
 expect(()=>evaluateMask(new Uint8Array([2]),new Uint8Array([1]))).toThrow();
 expect(()=>evaluateMask(new Uint8Array(2),new Uint8Array(1))).toThrow();
});
