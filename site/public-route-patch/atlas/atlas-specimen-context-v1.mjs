// SpecimenContext: single source of active specimen state (Phase A).
// Stage vocabulary reuses the specimen controller's STAGES; handoff aliases
// (stretch/early_flower/...) map onto it instead of forking vocabulary.
import { STAGES, STAGE_LABELS } from './atlas-specimen-controller-v1.js';
export const SEXES = ['female', 'male', 'hermaphrodite'];
export const MORPHOTYPES = ['indica_leaning', 'sativa_leaning', 'hybrid'];
export const REPRESENTATIONS = ['procedural', 'approved_glb'];
export const FIDELITIES = ['schematic', 'educational', 'photoreal'];
const STAGE_ALIASES = { stretch: 'pre_flower', early_flower: 'flowering', mid_flower: 'flowering', late_flower: 'flowering', veg: 'vegetative', sprouting: 'germination' };
const TYPE_ALIASES = { indica: 'indica_leaning', sativa: 'sativa_leaning', 'indica-leaning': 'indica_leaning', 'sativa-leaning': 'sativa_leaning' };
export const DEFAULT_CONTEXT = Object.freeze({ stage: 'flowering', sex: 'female', morphotype: 'hybrid', representation: 'procedural', fidelity: 'educational' });
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
export function normalizeContext(input = {}) {
  const stageRaw = String(input.stage ?? '').toLowerCase();
  return {
    stage: pick(STAGE_ALIASES[stageRaw] ?? stageRaw, STAGES, DEFAULT_CONTEXT.stage),
    sex: pick(String(input.sex ?? '').toLowerCase(), SEXES, DEFAULT_CONTEXT.sex),
    morphotype: pick(TYPE_ALIASES[String(input.morphotype ?? input.type ?? '').toLowerCase()] ?? String(input.morphotype ?? input.type ?? '').toLowerCase(), MORPHOTYPES, DEFAULT_CONTEXT.morphotype),
    representation: pick(input.representation, REPRESENTATIONS, DEFAULT_CONTEXT.representation),
    fidelity: pick(input.fidelity, FIDELITIES, DEFAULT_CONTEXT.fidelity),
  };
}
export function contextFromSearch(search = '') {
  let p; try { p = new URLSearchParams(String(search).replace(/^\?/, '')); } catch { p = new URLSearchParams(); }
  return { context: normalizeContext({ stage: p.get('stage'), sex: p.get('sex'), type: p.get('type') ?? p.get('morphotype') }), focus: p.get('focus') || null };
}
export function contextToSearch(context, focus = null) {
  const c = normalizeContext(context); const p = new URLSearchParams();
  if (focus) p.set('focus', focus);
  if (c.stage !== DEFAULT_CONTEXT.stage) p.set('stage', c.stage);
  if (c.sex !== DEFAULT_CONTEXT.sex) p.set('sex', c.sex);
  if (c.morphotype !== DEFAULT_CONTEXT.morphotype) p.set('type', c.morphotype);
  const s = p.toString(); return s ? `?${s}` : '';
}
export const stageLabel = (stage) => STAGE_LABELS[normalizeContext({ stage }).stage];
export function createSpecimenContext(initial = {}) {
  let current = normalizeContext(initial); const listeners = new Set();
  return {
    get: () => ({ ...current }),
    set(patch = {}) { const next = normalizeContext({ ...current, ...patch }); const changed = JSON.stringify(next) !== JSON.stringify(current); current = next; if (changed) for (const fn of listeners) fn({ ...current }); return { ...current }; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
