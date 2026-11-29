import { describe, expect, it } from 'vitest';
import { emptyState, normalizeState, parseBackup, serializeBackup } from './storage';

describe('GrowLens storage', () => {
  it('normalizes invalid data into a safe empty state', () => {
    expect(normalizeState(null)).toEqual(emptyState);
    expect(normalizeState({ plants: 'invalid' }).plants).toEqual([]);
  });

  it('round-trips a GrowLens backup', () => {
    const state = {
      ...structuredClone(emptyState),
      plants: [
        {
          id: 'plant-1',
          name: 'BM-01',
          strain: 'Blue Mango F3',
          stage: 'vegetative' as const,
          status: 'active' as const,
          spaceId: 'space-1',
          cycleId: 'cycle-1',
          startDate: '2026-07-13',
          notes: '',
          createdAt: '2026-07-13T12:00:00.000Z',
        },
      ],
    };

    expect(parseBackup(serializeBackup(state))).toEqual(state);
  });

  it('accepts a raw state backup for backwards compatibility', () => {
    const state = structuredClone(emptyState);
    expect(parseBackup(JSON.stringify(state))).toEqual(state);
  });
  it('rejects unrelated or malformed backups rather than silently clearing data', () => {
    for (const value of [null, [], {}, { state: null }, { plants: 'invalid' },
      { plants: [null] }, { schemaVersion: 999, plants: [] },
      { app: 'Other app', state: emptyState }, { plants: [], tasks: 'invalid' }]) {
      expect(() => parseBackup(JSON.stringify(value))).toThrow();
    }
  });

  it('rejects records that normalization would silently discard', () => {
    for (const key of ['irrigationRecords', 'feedingRecords', 'reservoirRecords', 'harvestRecords', 'observationOutcomes']) {
      expect(() => parseBackup(JSON.stringify({ schemaVersion: 2, [key]: [{}] }))).toThrow(/cannot be restored/);
    }
  });

  it('accepts a legacy partial state with a recognized collection', () => {
    expect(parseBackup(JSON.stringify({ schemaVersion: 1, plants: [] }))).toEqual(emptyState);
  });
});

describe('observation measurement persistence', () => {
 const observedAt='2026-11-29T12:00:00Z';
 const measurement={specimenId:'plant-1',tissueId:'leaf-1',protocolId:'rect-v1',observedAt,referencePixels:100,affectedPixels:25,outsidePixels:0};
 const observation={id:'obs-1',plantId:'plant-1',symptoms:[],notes:'',possibleCauses:[],createdAt:observedAt};
 it('round-trips legacy positive counts without losing inspection evidence',()=>{
  const state={...structuredClone(emptyState),observations:[{...observation,measurement}]};
  const restored=parseBackup(serializeBackup(state));
  expect(restored.observations[0].measurement).toEqual({...measurement,inspected:true});
  expect(normalizeState(restored)).toEqual(restored);
 });
 it('preserves unknown and confirmed zero independently',()=>{
  for(const inspected of [false,true]){
   const m={...measurement,affectedPixels:0,inspected};
   expect(parseBackup(serializeBackup({...emptyState,observations:[{...observation,measurement:m}]})).observations[0].measurement).toEqual(m);
  }
 });
 it('rejects mismatched specimen and invalid counts on import',()=>{
  for(const m of [{...measurement,specimenId:'other'},{...measurement,affectedPixels:101}]){
   const state={...emptyState,observations:[{...observation,measurement:m}]};
   expect(()=>parseBackup(JSON.stringify(state))).toThrow(/measurement/);
   expect(normalizeState(state).observations[0]).toEqual(observation);
  }
 });
 it('retains legacy observations without a measurement',()=>{
  expect(parseBackup(serializeBackup({...emptyState,observations:[observation]})).observations).toEqual([observation]);
 });
});
