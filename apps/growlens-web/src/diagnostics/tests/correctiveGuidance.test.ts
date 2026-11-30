import {it,expect} from 'vitest';
import {buildCorrectiveGuidance} from '../guidance/correctiveGuidance';
import {diagnoseSymptoms} from '../../diagnostics';
it('requests evidence when no hypotheses exist',()=>{
 expect(buildCorrectiveGuidance([]).status).toBe('collect-evidence');
});
it('does not authorize treatment from heuristic rankings',()=>{
 const results=diagnoseSymptoms(['white-powder']);
 expect(results.length).toBeGreaterThan(0);
 const g=buildCorrectiveGuidance([...results,...results]);
 expect(g.status).toBe('verify-hypotheses');expect(g.treatmentAuthorized).toBe(false);
 expect(g.checks.length).toBeGreaterThan(0);expect(new Set(g.checks).size).toBe(g.checks.length);
});
it('prioritizes contradictory evidence',()=>{
 expect(buildCorrectiveGuidance([],['white-powder']).status).toBe('resolve-conflicts');
});
