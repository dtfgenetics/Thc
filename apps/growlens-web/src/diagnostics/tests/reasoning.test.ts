import {it,expect} from 'vitest';
import {diagnoseSymptoms} from '../../diagnostics';
import {symptomGroup} from '../knowledge/symptomRelationships';
it('groups overlapping curl descriptions',()=>{
 expect(symptomGroup('canoeing')).toBe(symptomGroup('leaf-edges-curl-up'));
 expect(symptomGroup('webbing')).not.toBe(symptomGroup('stippling'));
});
it('does not count absent observations as present',()=>{
 expect(diagnoseSymptoms(['white-powder'],{},['white-powder'])).toEqual([]);
});
it('does not inflate scores for overlapping curl descriptions',()=>{
 const a=diagnoseSymptoms(['leaf-edges-curl-up']);
 const b=diagnoseSymptoms(['leaf-edges-curl-up','canoeing']);
 for(const r of a){const other=b.find(x=>x.cause===r.cause);if(other)expect(other.confidence).toBe('low');}
});
