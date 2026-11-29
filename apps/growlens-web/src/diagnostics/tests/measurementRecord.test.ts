import {it,expect} from 'vitest';
import {normalizeMeasurementRecord,measurementFraction} from '../guidance/measurementRecord';
const row={tissueId:'leaf-1',protocolId:'rect-v1',observedAt:'2026-11-29T12:00:00Z',referencePixels:100,affectedPixels:25,outsidePixels:5};
it('derives fractions from validated counts',()=>expect(measurementFraction(row)).toBe(.25));
it('rejects impossible counts and missing identity',()=>{
 expect(normalizeMeasurementRecord({...row,affectedPixels:101})).toBeNull();
 expect(normalizeMeasurementRecord({...row,tissueId:''})).toBeNull();
 expect(normalizeMeasurementRecord({...row,referencePixels:1.5})).toBeNull();
});
it('preserves unavailable measurements without division by zero',()=>expect(measurementFraction({...row,referencePixels:0,affectedPixels:0})).toBeNull());
