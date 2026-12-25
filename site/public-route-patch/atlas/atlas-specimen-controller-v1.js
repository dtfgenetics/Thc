// Plant Atlas specimen controller (plain JS, no Three.js import so the
// state logic is unit-testable in Node). The renderer passes THREE objects
// in; this module owns stage/mode/selection/sectioning state, evidence
// registry validation, exploded-view vectors, camera framing math and
// hash state.

export const STAGES = ['seed', 'germination', 'seedling', 'vegetative', 'pre_flower', 'flowering', 'senescence'];
export const STAGE_LABELS = {
  seed: 'Seed', germination: 'Sprouting', seedling: 'Seedling', vegetative: 'Growing',
  pre_flower: 'Pre-flower', flowering: 'Flowering', senescence: 'Senescence',
};
export const MODES = ['whole', 'isolated', 'exploded'];
export const MODE_LABELS = { whole: 'Whole', isolated: 'Isolate', exploded: 'Exploded' };
export const EVIDENCE_TIERS = ['measured', 'supported_representation', 'illustrative_approximation'];
export const TIER_LABELS = {
  measured: 'Measured', supported_representation: 'Supported', illustrative_approximation: 'Illustrative',
};
export const TIER_COLORS = {
  measured: '#57d977', supported_representation: '#5aa9e6', illustrative_approximation: '#e8b64c',
};
export const REVIEW_STATUSES = ['unreviewed', 'in_review', 'approved'];
export const REQUIRED_EVIDENCE_IDS = [
  'root_system', 'root_hairs', 'stem_anatomy', 'branches', 'leaves', 'leaf_serration',
  'leaf_venation', 'petioles', 'stipules', 'flower_female', 'flower_male', 'seeds',
  'meristems', 'trichomes', 'stomata', 'vascular_system',
];
// Organs with a cross-section cap shader (see atlas-sectioning-v1.js).
export const SECTIONABLE_ORGANS = ['stem_anatomy', 'leaves', 'flower_female', 'seeds', 'vascular_system'];

// Hotspot/semantic ids (hotspots-v4.json, 32 structures) -> evidence ids.
export const HOTSPOT_TO_EVIDENCE = {
  'root-system': 'root_system', 'root-tip': 'root_system', 'root-crown': 'root_system',
  'lateral-root': 'root_system', 'fine-roots': 'root_hairs',
  'stem-vascular': 'stem_anatomy', internode: 'stem_anatomy',
  'xylem-pathway': 'vascular_system', 'phloem-pathway': 'vascular_system',
  'nodes-branching': 'branches', 'axillary-bud': 'meristems', 'apical-meristem': 'meristems',
  'leaf-module': 'leaves', leaflet: 'leaves', 'leaf-blade': 'leaves',
  'leaf-margin': 'leaf_serration', 'leaf-venation': 'leaf_venation', petiole: 'petioles',
  'stomatal-surface': 'stomata',
  'flower-anatomy': 'flower_female', bract: 'flower_female', 'sugar-leaf': 'leaves',
  stigma: 'flower_female', 'pistillate-flower': 'flower_female', 'ovary-ovule': 'flower_female',
  'preflower-site': 'flower_female', 'inflorescence-axis': 'flower_female',
  'reproductive-biology': 'flower_female',
  'trichomes-resin': 'trichomes', 'capitate-stalked-trichome': 'trichomes',
  'trichome-gland-head': 'trichomes', 'trichome-stalk': 'trichomes',
  seeds: 'seeds', 'flower-male': 'flower_male',
};
export const evidenceIdForHotspot = (id) => HOTSPOT_TO_EVIDENCE[id] || id;
export const sectionOrganForHotspot = (id) => {
  const evidenceId = evidenceIdForHotspot(id);
  return SECTIONABLE_ORGANS.includes(evidenceId) ? evidenceId : null;
};

export function validateEvidenceRegistry(doc) {
  const errors = [];
  const warnings = [];
  const entries = Array.isArray(doc?.structures) ? doc.structures : null;
  if (!entries) return { errors: ['evidence registry needs a structures array'], warnings };
  if (doc.schemaVersion !== 1) errors.push('evidence registry schemaVersion must be 1');
  const ids = new Set();
  for (const entry of entries) {
    const id = entry?.structureId;
    if (!id || typeof id !== 'string') { errors.push('every evidence entry needs a structureId'); continue; }
    if (ids.has(id)) errors.push(`duplicate evidence structureId: ${id}`);
    ids.add(id);
    if (!entry.displayName) errors.push(`${id}: displayName is required`);
    if (!EVIDENCE_TIERS.includes(entry.evidenceTier)) errors.push(`${id}: evidenceTier must be one of ${EVIDENCE_TIERS.join(', ')}`);
    if (!REVIEW_STATUSES.includes(entry.reviewStatus)) errors.push(`${id}: reviewStatus must be one of ${REVIEW_STATUSES.join(', ')}`);
    if (!Array.isArray(entry.stageAvailability) || !entry.stageAvailability.length) {
      errors.push(`${id}: stageAvailability must be a non-empty array`);
    } else {
      for (const stage of entry.stageAvailability) {
        if (!STAGES.includes(stage)) errors.push(`${id}: unknown stage ${stage}`);
      }
    }
    if (!Array.isArray(entry.microscopyMedia)) errors.push(`${id}: microscopyMedia must be an array`);
    if (!Array.isArray(entry.sources) || !entry.sources.length) errors.push(`${id}: at least one source is required`);
    if (entry.reviewStatus === 'approved' && (!entry.reviewedBy || !/^\d{4}-\d{2}-\d{2}$/.test(entry.reviewedAt || ''))) {
      errors.push(`${id}: approved entries need reviewedBy and reviewedAt (YYYY-MM-DD)`);
    }
    for (const source of entry.sources || []) {
      if (!source?.citation) errors.push(`${id}: every source needs a citation`);
      if (/placeholder/i.test(source?.citation || '')) {
        if (entry.reviewStatus === 'approved') errors.push(`${id}: approved evidence cannot contain placeholder citations`);
        warnings.push(`${id}: placeholder citation — real source still needed (entry ${entry.reviewStatus}${entry.reviewedBy ? ` by ${entry.reviewedBy} ${entry.reviewedAt}` : ''})`);
      }
    }
    for (const [name, m] of Object.entries(entry.measurements || {})) {
      if (![m?.min, m?.max, m?.typical].every(Number.isFinite) || !m?.unit) {
        errors.push(`${id}: measurement ${name} needs finite min/max/typical and a unit`);
      } else if (!(m.min <= m.typical && m.typical <= m.max)) {
        errors.push(`${id}: measurement ${name} typical must sit inside min..max`);
      }
    }
  }
  for (const required of REQUIRED_EVIDENCE_IDS) {
    if (!ids.has(required)) errors.push(`evidence registry is missing required structure: ${required}`);
  }
  return { errors, warnings };
}

export const isAvailableAtStage = (entry, stage) =>
  Boolean(entry) && Array.isArray(entry.stageAvailability) && entry.stageAvailability.includes(stage);

// Deterministic exploded-view direction per organ id (stable across loads).
export function explodedVector(id) {
  let hash = 2166136261;
  for (const ch of String(id)) { hash ^= ch.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  const angle = ((hash >>> 0) % 360) * (Math.PI / 180);
  const lift = (((hash >>> 9) % 100) / 100 - 0.35) * 0.9;
  return [Math.cos(angle), lift, Math.sin(angle)];
}
export const explodedOffset = (id, amount, distance = 0.85) =>
  explodedVector(id).map((v) => v * amount * distance);

// Camera framing from a bounding sphere: distance that fits the sphere in
// both axes for the given fov/aspect, with margin.
export function frameDistance(radius, fovDeg = 31, aspect = 1, margin = 1.18) {
  const vFov = (fovDeg * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.4, aspect));
  return (radius / Math.sin(Math.min(vFov, hFov) / 2)) * margin;
}
export function frameSphere(center, radius, direction, fovDeg, aspect) {
  const d = frameDistance(radius, fovDeg, aspect);
  const len = Math.hypot(...direction) || 1;
  return {
    target: [...center],
    position: center.map((c, i) => c + (direction[i] / len) * d),
    distance: d,
  };
}

export function encodeHashState(state) {
  const parts = [`stage=${state.stage}`, `mode=${state.mode}`];
  if (state.activeStructureId) parts.push(`focus=${encodeURIComponent(state.activeStructureId)}`);
  if (state.sectioningActive) parts.push('cutaway=1');
  if (state.microscope) parts.push(`micro=${encodeURIComponent(state.microscope)}`);
  return `#${parts.join('&')}`;
}
export function decodeHashState(hash) {
  const out = {};
  for (const pair of String(hash || '').replace(/^#/, '').split('&')) {
    const [key, value] = pair.split('=');
    if (!key || value === undefined) continue;
    const decoded = decodeURIComponent(value);
    if (key === 'stage' && STAGES.includes(decoded)) out.stage = decoded;
    if (key === 'mode' && MODES.includes(decoded)) out.mode = decoded;
    if (key === 'focus') out.activeStructureId = decoded;
    if (key === 'cutaway') out.sectioningActive = decoded === '1';
    if (key === 'micro') out.microscope = decoded;
  }
  return out;
}

export function createSpecimenController({ evidence = [], onChange = () => {}, initial = {} } = {}) {
  const byId = new Map(evidence.map((entry) => [entry.structureId, entry]));
  const state = {
    stage: STAGES.includes(initial.stage) ? initial.stage : 'flowering',
    mode: MODES.includes(initial.mode) ? initial.mode : 'whole',
    activeStructureId: initial.activeStructureId || null,
    sectioningActive: false,
    sectionOrgan: null,
    microscope: null,
  };
  const emit = (reason) => onChange({ ...state }, reason);
  const sectionEligible = () => {
    const organ = state.activeStructureId ? sectionOrganForHotspot(state.activeStructureId) : state.sectionOrgan;
    if (!organ) return null;
    const entry = byId.get(organ);
    return !entry || isAvailableAtStage(entry, state.stage) ? organ : null;
  };
  // Safe handoff: any change that makes the cutaway ineligible turns it off
  // in the same transition, never leaving a cap on a hidden organ.
  const guardSectioning = () => {
    if (!state.sectioningActive) return;
    const organ = sectionEligible();
    if (!organ) { state.sectioningActive = false; state.sectionOrgan = null; }
    else state.sectionOrgan = organ;
  };
  return {
    get state() { return { ...state }; },
    evidenceFor: (hotspotId) => byId.get(evidenceIdForHotspot(hotspotId)) || null,
    setEvidence(entries) {
      byId.clear();
      for (const entry of entries || []) byId.set(entry.structureId, entry);
      guardSectioning();
    },
    isHotspotAvailable(hotspotId) {
      const entry = byId.get(evidenceIdForHotspot(hotspotId));
      return !entry || isAvailableAtStage(entry, state.stage);
    },
    setStage(stage) {
      if (!STAGES.includes(stage) || stage === state.stage) return false;
      state.stage = stage;
      guardSectioning();
      emit('stage');
      return true;
    },
    setMode(mode) {
      if (!MODES.includes(mode) || mode === state.mode) return false;
      state.mode = mode;
      guardSectioning();
      emit('mode');
      return true;
    },
    setActiveStructure(id) {
      state.activeStructureId = id || null;
      guardSectioning();
      emit('selection');
    },
    setSectioning(active, organ = null) {
      if (!active) {
        if (!state.sectioningActive) return false;
        state.sectioningActive = false;
        state.sectionOrgan = null;
        emit('sectioning');
        return true;
      }
      const candidate = organ || sectionEligible() || 'stem_anatomy';
      if (!SECTIONABLE_ORGANS.includes(candidate)) return false;
      const entry = byId.get(candidate);
      if (entry && !isAvailableAtStage(entry, state.stage)) return false;
      state.sectioningActive = true;
      state.sectionOrgan = candidate;
      emit('sectioning');
      return true;
    },
    setMicroscope(id) {
      state.microscope = id || null;
      emit('microscope');
    },
    senescenceFactor() {
      return state.stage === 'senescence' ? 1 : state.stage === 'flowering' ? 0.25 : 0;
    },
  };
}
