import {expect,it} from 'vitest';
import {savedObservationEvidence} from '../evidence/savedObservations';
import type {Observation} from '../../types';
const now=Date.parse('2026-11-29T12:00:00Z');
const o:Observation={id:'1',plantId:'a',tissue:'leaf',locationOnPlant:'lower-canopy',symptoms:['yellow'],absentSymptoms:['webbing'],notes:'',possibleCauses:[],createdAt:new Date(now-1000).toISOString()};
it('retains only matching recent evidence',()=>{
 const records=savedObservationEvidence([o,{...o,plantId:'b'},{...o,tissue:'root'},{...o,locationOnPlant:'new-growth'},{...o,createdAt:new Date(now-90000000).toISOString()},{...o,createdAt:new Date(now+1000).toISOString()}],'a','leaf','lower-canopy',now);
 expect(records.map(r=>[r.code,r.state,r.specimenId])).toEqual([['yellow','present','a'],['webbing','absent','a']]);
});
it('does not assign unknown context',()=>expect(savedObservationEvidence([o],'a',undefined,'lower-canopy',now)).toEqual([]));
