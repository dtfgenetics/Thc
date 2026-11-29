import {expect,it} from 'vitest';
import {emptyState,saveState,loadState,serializeBackup,parseBackup} from '../../storage';
const observation={id:'obs-1',plantId:'plant-1',symptoms:['yellow'],absentSymptoms:['webbing'],tissue:'leaf' as const,locationOnPlant:'lower-canopy' as const,notes:'Inspected',possibleCauses:[],createdAt:'2026-11-29T12:00:00Z'};
it('preserves explicit negative evidence and identity through local storage',()=>{
 let raw:string|null=null;
 const storage={setItem:(_key:string,value:string)=>{raw=value;},getItem:(_key:string)=>raw};
 saveState({...emptyState,observations:[observation]},storage);
 expect(loadState(storage).observations).toEqual([observation]);
});
it('preserves new and legacy observations through backup recovery',()=>{
 const {absentSymptoms,...legacy}=observation;
 const state={...emptyState,observations:[observation,{...legacy,id:'legacy'}]};
 expect(parseBackup(serializeBackup(state)).observations).toEqual(state.observations);
});
