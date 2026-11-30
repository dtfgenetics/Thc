import {describe,it,expect} from 'vitest';
import {isolateSpatialEvidence,type SpatialEvidence} from '../reasoning/spatialReasoning';
const a:SpatialEvidence={code:'white-powder',source:'user',state:'present',specimenId:'a',tissueId:'leaf-1'};
const b:SpatialEvidence={...a,state:'absent',specimenId:'b'};
describe('spatial evidence isolation',()=>{
 it('does not combine contradictory observations from different specimens',()=>{
 expect(isolateSpatialEvidence([a,b],{specimenId:'a'})).toEqual({selected:[a],unassigned:[],excluded:[b]});
 });
 it('keeps unknown identity separate',()=>{
 const unknown={...a,specimenId:undefined};
 expect(isolateSpatialEvidence([a,unknown],{specimenId:'a'}).unassigned).toEqual([unknown]);
 });
 it('isolates tissue while retaining unknown tissue separately',()=>{
 const other={...a,tissueId:'leaf-2'},unknown={...a,tissueId:undefined};
 expect(isolateSpatialEvidence([a,other,unknown],{specimenId:'a',tissueId:'leaf-1'})).toEqual({selected:[a],excluded:[other],unassigned:[unknown]});
 });
 it('rejects empty scope identifiers',()=>{
 expect(()=>isolateSpatialEvidence([],{specimenId:' '})).toThrow();
 expect(()=>isolateSpatialEvidence([],{specimenId:'a',tissueId:''})).toThrow();
 });
});
