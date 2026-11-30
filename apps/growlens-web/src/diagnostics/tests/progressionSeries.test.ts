import {it,expect} from 'vitest';
import {progressionSeries} from '../guidance/progressionSeries';
const scope={specimenId:'p1',tissueId:'leaf1',protocolId:'rectangle-v1'};
const row=(day:number,fraction:number|null)=>({...scope,observedAt:new Date(Date.UTC(2026,10,day)).toISOString(),fraction});
it('orders comparable observations and excludes different specimens',()=>{
 const r=progressionSeries([row(3,.5),row(1,.25),{...row(2,.9),specimenId:'p2'}],scope);
 expect(r.excluded).toBe(1);expect(r.intervals[0].delta).toBe(.25);
});
it('does not choose between duplicate timestamps or interpolate missing measurements',()=>{
 const r=progressionSeries([row(1,.2),row(2,.3),row(2,.4),row(3,null)],scope);
 expect(r.ambiguous).toBe(2);expect(r.intervals[0].status).toBe('missing');
});
