import {describe,it,expect} from 'vitest';
import {diagnoseSymptoms} from './diagnostics';
describe('differential safeguards',()=>{
 it('does not diagnose without symptoms',()=>expect(diagnoseSymptoms([])).toEqual([]));
 it('includes iron uptake for young interveinal yellowing',()=>expect(diagnoseSymptoms(['new-growth-yellow','interveinal-yellowing']).some(r=>r.cause==='Possible iron uptake issue')).toBe(true));
 it('reduces confidence when conflicting moisture symptoms coexist',()=>{
 const results=diagnoseSymptoms(['drooping-wet-medium','drooping-dry-medium','slow-growth','lower-leaf-yellowing']);
 expect(results.some(r=>r.conflicts.length>0)).toBe(true);
 expect(results.filter(r=>r.conflicts.length>0).every(r=>r.confidence==='low')).toBe(true);
 });
});
