import {it,expect} from 'vitest';
import {scientificCoverage,sourcesForCause} from '../knowledge/scientificSources';
it('tracks mapped and unmapped rules without implying entire rule validation',()=>{
 const c=scientificCoverage();
 expect(c.total).toBe(64);expect(c.mapped.length).toBe(2);expect(c.unmapped.length).toBe(62);
 expect(sourcesForCause('Possible powdery mildew')[0].scope).toBe('general-plant-pathology');
});
it('never invents sources for unknown causes',()=>{
 expect(sourcesForCause('unknown')).toEqual([]);expect(sourcesForCause('constructor')).toEqual([]);
});
