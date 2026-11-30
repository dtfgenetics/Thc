import {it,expect} from 'vitest';
import {runDiagnosticEngine} from '../diagnosticEngine';
it('never confirms a hypothesis from a single reported symptom',()=>{
 const result=runDiagnosticEngine([{code:'white-powder',state:'present',source:'user'}]);
 expect(result.results.length).toBeGreaterThan(0);
 expect(result.evidenceReview.confirmed).toBe(false);
 expect(result.evidenceReview.missing.every(r=>!r.codes.includes('white-powder'))).toBe(true);
});
it('does not treat inferred observations as confirmed',()=>{
 const result=runDiagnosticEngine([{code:'white-powder',state:'present',source:'image-inference'}]);
 expect(result.results).toEqual([]);
 expect(result.evidenceReview.confirmed).toBe(false);
});
