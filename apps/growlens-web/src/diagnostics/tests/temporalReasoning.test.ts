import {runDiagnosticEngine} from '../diagnosticEngine';
import {it,expect} from 'vitest';
import {assessTemporalEvidence,partitionEvidenceByTime} from '../reasoning/temporalReasoning';
import type {Evidence} from '../evidence/evidenceSchema';
const r:Evidence={code:'white-powder',source:'user',state:'present',observedAt:'2026-01-01T00:00:00Z'};
it('reports elapsed age without changing evidence state',()=>{
 const result=assessTemporalEvidence([r],Date.parse('2026-01-02T00:00:00Z'))[0];
 expect(result.ageMs).toBe(86400000);expect(result.state).toBe('present');
});
it('marks future and undated observations unresolved',()=>{
 expect(assessTemporalEvidence([r],0)[0].ageMs).toBeNull();
 expect(assessTemporalEvidence([{...r,observedAt:undefined}],0)[0].timing).toBe('unresolved');
});

it('future observations cannot influence historical diagnosis',()=>{
 expect(runDiagnosticEngine([r],{},0).results).toEqual([]);
 expect(runDiagnosticEngine([r],{},Date.parse('2026-01-02T00:00:00Z')).results.length).toBeGreaterThan(0);
});

it('retains historical observation alongside unresolved future record',()=>{
 const future:Evidence={...r,state:'absent',observedAt:'2026-01-03T00:00:00Z'};
 const report=assessTemporalEvidence([r,future],Date.parse('2026-01-02T00:00:00Z'));
 expect(report).toHaveLength(2);
 expect(report[0]).toMatchObject({state:'present',ageMs:86400000});
 expect(report[1]).toMatchObject({state:'absent',timing:'unresolved'});
});

it('partitions boundary, malformed and future timestamps consistently',()=>{
 const asOf=Date.parse(r.observedAt!);
 const malformed:Evidence={...r,observedAt:'invalid'};
 const undated:Evidence={...r,observedAt:undefined};
 const future:Evidence={...r,observedAt:'2026-01-02T00:00:00Z'};
 expect(partitionEvidenceByTime([r,malformed,undated,future],asOf)).toEqual({eligible:[r,malformed,undated],future:[future]});
 expect(()=>partitionEvidenceByTime([],NaN)).toThrow();
});
