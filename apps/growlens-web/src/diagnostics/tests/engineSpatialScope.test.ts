import {it,expect} from 'vitest';
import {runDiagnosticEngine} from '../diagnosticEngine';
const records=[
 {code:'white-powder',state:'present',source:'user',specimenId:'a'},
 {code:'white-powder',state:'absent',source:'user',specimenId:'b'},
 {code:'white-powder',state:'absent',source:'user'}
] as const;
it('does not mix plants or unknown specimen evidence',()=>{
 const r=runDiagnosticEngine(records,{},Date.now(),{specimenId:'a'});
 expect(r.conflicts).toEqual([]);
 expect(r.results.length).toBeGreaterThan(0);
 expect(r.spatial.excluded.length).toBe(1);
 expect(r.spatial.unassigned.length).toBe(1);
});
it('requires explicit scope when identified observations exist',()=>{
 expect(runDiagnosticEngine(records).results).toEqual([]);
});
it('preserves legacy unscoped observations',()=>{
 expect(runDiagnosticEngine([{code:'white-powder',state:'present',source:'user'}]).results.length).toBeGreaterThan(0);
});
