import {it,expect} from 'vitest';
import {latestEvidence} from '../evidence/observationHistory';
import type {Evidence} from '../evidence/evidenceSchema';
const old:Evidence={code:'white-powder',state:'present',source:'user',observedAt:'2026-01-01T00:00:00Z'};
const newer:Evidence={...old,state:'absent',observedAt:'2026-01-02T00:00:00Z'};
it('retains the latest dated observation regardless of input order',()=>expect(latestEvidence([newer,old])).toEqual([newer]));
it('retains simultaneous contradictions',()=>expect(latestEvidence([newer,{...newer,state:'present'}])).toHaveLength(2));
it('does not invent ordering for undated evidence',()=>expect(latestEvidence([newer,{...old,observedAt:undefined}])).toHaveLength(2));
it('handles long histories without argument overflow',()=>expect(latestEvidence([...Array<Evidence>(150000).fill(old),newer])).toEqual([newer]));

it('unknown follow-up does not erase a dated observation',()=>expect(latestEvidence([old,{...newer,state:'unknown'}])).toEqual([old]));
it('confirmed absence supersedes earlier presence',()=>expect(latestEvidence([old,newer])).toEqual([newer]));
