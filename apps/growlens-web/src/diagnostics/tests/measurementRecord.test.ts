import {it,expect} from 'vitest';
import {normalizeMeasurementRecord,measurementFraction,toAreaObservation} from '../guidance/measurementRecord';
const row={specimenId:'plant-1',tissueId:'leaf-1',protocolId:'rect-v1',observedAt:'2026-11-29T12:00:00Z',referencePixels:100,affectedPixels:25,outsidePixels:5};
it('derives fractions from validated counts',()=>expect(measurementFraction(row)).toBe(.25));
it('rejects impossible counts and missing identity',()=>{
 expect(normalizeMeasurementRecord({...row,affectedPixels:101})).toBeNull();
 expect(normalizeMeasurementRecord({...row,tissueId:''})).toBeNull();
 expect(normalizeMeasurementRecord({...row,referencePixels:1.5})).toBeNull();
});
it('preserves unavailable measurements without division by zero',()=>expect(measurementFraction({...row,referencePixels:0,affectedPixels:0})).toBeNull());

it('requires specimen identity and preserves it in longitudinal observations',()=>{
 const {specimenId,...missing}=row;
 expect(normalizeMeasurementRecord(missing)).toBeNull();
 expect(normalizeMeasurementRecord({...row,specimenId:' '})).toBeNull();
 expect(toAreaObservation(row)).toEqual({specimenId,tissueId:row.tissueId,protocolId:row.protocolId,observedAt:row.observedAt,fraction:.25});
});

it('preserves unknown versus explicitly inspected zero through conversion',()=>{
 const zero={...row,affectedPixels:0,outsidePixels:0};
 expect(toAreaObservation(zero).fraction).toBeNull();
 expect(toAreaObservation({...zero,inspected:true}).fraction).toBe(0);
 expect(normalizeMeasurementRecord({...row,inspected:false})).toBeNull();
 expect(normalizeMeasurementRecord({...zero,inspected:'yes'})).toBeNull();
});
