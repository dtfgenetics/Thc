import {it,expect} from 'vitest';
import {compareFollowUp,type AreaObservation} from '../guidance/followUp';
const a:AreaObservation={specimenId:'a',tissueId:'leaf',protocolId:'mask-v1',observedAt:'2026-01-01T00:00:00Z',fraction:0.5};
const b:AreaObservation={...a,observedAt:'2026-01-02T00:00:00Z',fraction:0.25};
it('reports measured change without inferring recovery',()=>expect(compareFollowUp(a,b)).toEqual({status:'measured',delta:-0.25}));
it('rejects comparisons across scope, protocol or reversed time',()=>{
 for(const other of [{...b,specimenId:'b'},{...b,tissueId:'other'},{...b,protocolId:'v2'},a])expect(compareFollowUp(a,other).status).toBe('incomparable');
});
it('preserves missing values and rejects invalid fractions',()=>{
 expect(compareFollowUp(a,{...b,fraction:null})).toEqual({status:'missing',delta:null});
 expect(()=>compareFollowUp(a,{...b,fraction:2})).toThrow();
});
