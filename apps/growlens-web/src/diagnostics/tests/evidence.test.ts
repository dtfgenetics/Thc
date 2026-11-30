import {it,expect} from 'vitest';
import {confirmedSymptoms} from '../evidence/evidenceSchema';
import {runDiagnosticEngine} from '../diagnosticEngine';
it('excludes inferred and contradictory observations',()=>{
 const records=[{code:'white-powder',state:'present',source:'user'},{code:'white-powder',state:'absent',source:'user'},{code:'rust-spots',state:'present',source:'image-inference'}] as const;
 expect(confirmedSymptoms(records)).toEqual([]);
 expect(runDiagnosticEngine(records).conflicts).toEqual(['white-powder']);
 expect(runDiagnosticEngine(records).results).toEqual([]);
});
