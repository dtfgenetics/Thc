// Per-structure close-up gallery: every approved picture that shows the
// selected part, one large view with its own explanation, thumbnails and
// prev/next to move between perspectives. Only manifest slots that are
// approved + enabled are ever shown (getApprovedVisuals); unapproved,
// disabled, superseded-alternate and license-held images cannot enter,
// because they are not approved slots in the manifest.
import { getApprovedVisuals, getApprovedVisualsByTag, renderVisualSlotCard } from './atlas-visual-assets-v1.mjs';
import { CONCEPTS, STAGE_KEYFRAMES, SEXES, MORPHOTYPES } from './atlas-standard-features-v1.mjs';

// Close-ups first, whole-plant reference plates last; within a family the
// plate whose first listed structure is this part leads.
const FAMILY_ORDER = ['ANA', 'MIC', 'DEV', 'PHY', 'DIA', 'ATLAS-REF'];
function familyRank(slotId) {
  const i = FAMILY_ORDER.findIndex((f) => slotId.startsWith(f));
  return i === -1 ? FAMILY_ORDER.length : i;
}
export function galleryForStructure(manifest, structureId) {
  const seen = new Set();
  return getApprovedVisuals(manifest, structureId)
    .filter((s) => !seen.has(s.slotId) && seen.add(s.slotId))
    .sort((a, b) =>
      (familyRank(a.slotId) - familyRank(b.slotId))
      || ((b.structureIds?.[0] === structureId) - (a.structureIds?.[0] === structureId))
      || a.slotId.localeCompare(b.slotId));
}

const prettify = (id) => String(id).replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
// Explore further: topics a picture is tagged with (concepts, growth
// stage, sex, plant type), resolved to plain-words explanations reused
// from atlas-standard-features-v1.mjs (single source). Unknown tag values
// get a label only, never invented copy.
export function topicsForSlot(slot) {
  const tags = slot?.tags ?? {}; const out = [];
  for (const id of tags.concepts ?? []) {
    const c = CONCEPTS.find((x) => x.id === id);
    out.push({ kind: 'concept', tag: 'concepts', id, label: c?.label ?? prettify(id), copy: c?.copy ?? null, structures: c?.structures ?? [] });
  }
  for (const id of tags.stages ?? []) {
    const s = STAGE_KEYFRAMES.find((x) => x.stage === id);
    out.push({ kind: 'stage', tag: 'stages', id, label: `Growth stage: ${s?.label ?? prettify(id)}`, copy: s?.copy ?? null, structures: [] });
  }
  for (const id of tags.sexes ?? []) {
    const s = SEXES[id];
    out.push({ kind: 'sex', tag: 'sexes', id,
      label: id === 'monoecious' ? 'Monoecious — both sexes on one plant' : `Sex: ${s?.label ?? prettify(id)}`,
      copy: s?.copy ?? (id === 'monoecious' ? 'Monoecious plants carry male and female flowers on the same individual, unlike the usual separate male and female cannabis plants.' : null),
      structures: s?.focusId ? [s.focusId] : [] });
  }
  for (const id of tags.morphotypes ?? []) {
    const m = MORPHOTYPES[id];
    out.push({ kind: 'morphotype', tag: 'morphotypes', id, label: `Plant type: ${m?.label ?? prettify(id)}`, copy: m?.copy ?? null, structures: [] });
  }
  return out;
}
// Concepts (systems) a part belongs to, tagged pictures or not — every
// part is one click into the whole-plant story.
export function conceptsForStructure(structureId) {
  return CONCEPTS.filter((c) => c.structures.includes(structureId))
    .map((c) => ({ kind: 'concept', tag: 'concepts', id: c.id, label: c.label, copy: c.copy, structures: c.structures }));
}
export function picturesForTopic(manifest, topic) {
  if (topic.slotIds?.length || topic.pairs?.length) {
    const want = topic.pairs ? topic.pairs.flatMap((p) => p.slots) : topic.slotIds;
    const byId = new Map(getApprovedVisuals(manifest).map((s) => [s.slotId, s]));
    return want.map((id) => byId.get(id)).filter(Boolean);
  }
  if (topic.kind === 'system') {
    // Representative pictures: approved plates whose main subject is one
    // of the system's parts, capped so the pop-up stays scannable.
    return getApprovedVisuals(manifest)
      .filter((s) => topic.structures?.includes(s.structureIds?.[0]))
      .slice(0, 12);
  }
  return getApprovedVisualsByTag(manifest, topic.tag, topic.id);
}

// --- Plant systems (data/systems.json, 16 topics) -------------------------
// The systems data was only loaded by the module/study pages, never by the
// plate panel or picture pop-ups. Panels now load it and pass it in; copy
// below is the systems.json copy itself (summary/observe/cautions/tools),
// never rewritten here. This map only says which parts belong to a system.
export const SYSTEM_STRUCTURES = Object.freeze({
  'seed-germination': ['ovary-ovule', 'root-tip', 'apical-meristem'],
  'root-system': ['root-system', 'root-crown', 'lateral-root', 'fine-roots', 'root-tip'],
  'stem-vascular': ['stem-vascular', 'xylem-pathway', 'phloem-pathway', 'internode'],
  'nodes-branching': ['nodes-branching', 'internode', 'axillary-bud', 'apical-meristem', 'preflower-site'],
  'leaf-module': ['leaf-module', 'leaflet', 'leaf-blade', 'leaf-margin', 'leaf-venation', 'petiole', 'stomatal-surface', 'sugar-leaf'],
  'photosynthesis-carbon': ['leaf-module', 'leaflet', 'leaf-blade', 'stomatal-surface'],
  'water-relations': ['root-system', 'fine-roots', 'xylem-pathway', 'stomatal-surface', 'leaf-module'],
  'mineral-nutrition': ['root-system', 'fine-roots', 'leaf-module', 'leaflet'],
  'flower-anatomy': ['flower-anatomy', 'bract', 'sugar-leaf', 'pistillate-flower', 'stigma', 'inflorescence-axis', 'preflower-site'],
  'trichomes-resin': ['trichomes-resin', 'capitate-stalked-trichome', 'trichome-gland-head', 'trichome-stalk', 'bract', 'sugar-leaf'],
  'reproductive-biology': ['reproductive-biology', 'preflower-site', 'pistillate-flower', 'stigma', 'ovary-ovule', 'flower-anatomy'],
  'genetics-phenotype': ['leaf-module', 'leaflet', 'internode', 'flower-anatomy'],
  'hormones-signaling': ['apical-meristem', 'axillary-bud', 'nodes-branching', 'preflower-site'],
  'environmental-physiology': ['leaf-module', 'stomatal-surface', 'root-system', 'flower-anatomy'],
  'stress-defense': ['leaf-module', 'leaflet', 'root-system', 'flower-anatomy', 'bract'],
  diagnostics: ['leaf-module', 'leaflet', 'root-system', 'stem-vascular', 'flower-anatomy'],
});
export function systemTopic(sys) {
  if (!sys?.id) return null;
  return {
    kind: 'system', id: sys.id, label: sys.title ?? prettify(sys.id),
    copy: sys.summary ?? null, structures: SYSTEM_STRUCTURES[sys.id] ?? [],
    sections: [
      { heading: 'What to observe', items: sys.observe ?? [] },
      { heading: 'Cautions', items: sys.cautions ?? [] },
      { heading: 'Key concepts', items: sys.concepts ?? [] },
    ].filter((s) => s.items.length),
    links: [
      ...(sys.route ? [{ label: `Open the full ${sys.title} lesson →`, href: sys.route }] : []),
      ...(sys.connectedTools ?? []).map((t) => ({ label: `Tool: ${t.label}`, href: t.route })),
    ],
    relatedSystems: sys.related ?? [],
  };
}
export function systemsForStructure(structureId, systems = []) {
  return (systems ?? []).filter((s) => (SYSTEM_STRUCTURES[s.id] ?? []).includes(structureId))
    .map(systemTopic).filter(Boolean);
}

// --- Orphan topics, paired comparisons, disorders, maturity ---------------
// Topics with ready evidence/plates but no clickable structure of their
// own (male flower/pollen, seed/germination, stipules), matched-pair
// comparisons from the approved generated crops, and DIA/MIC collections.
// Every picture is an approved manifest slot; copy is reused from
// atlas-standard-features-v1.mjs / structure info / plate content /
// systems.json, with honest generated-imagery labels on each card.
const stageCopy = (id) => STAGE_KEYFRAMES.find((s) => s.stage === id)?.copy ?? '';
export const EXTRA_TOPICS = Object.freeze([
  { kind: 'topic', id: 'male-flower-pollen', label: 'Male flower & pollen',
    copy: SEXES.male.copy, evidenceId: 'flower_male',
    slotIds: ['ANA-006', 'ANA-021', 'ANA-023', 'ANA-025', 'ANA-029', 'MIC-008', 'MIC-009'],
    structures: ['reproductive-biology', 'preflower-site', 'nodes-branching'],
    links: [{ label: 'Open the full Sex, Pollen, Fertilization & Seed lesson →', href: '/atlas/reproductive-biology/' }] },
  { kind: 'topic', id: 'seed-and-germination', label: 'Seed & germination',
    copy: `${stageCopy('seed')} ${stageCopy('germination')}`, evidenceId: 'seeds',
    slotIds: ['DEV-001', 'DEV-002', 'DEV-003', 'DEV-007', 'DEV-009', 'DEV-011', 'DEV-012', 'DEV-020', 'DEV-021'],
    structures: ['ovary-ovule', 'root-tip', 'apical-meristem'],
    links: [{ label: 'Open the full Seed & Germination lesson →', href: '/atlas/seed-germination/' }] },
  { kind: 'topic', id: 'stipules', label: 'Stipules',
    // Reused: atlas-journey-v1.mjs stipule lesson + ANA-007 plate copy.
    copy: 'Look beside the base of the petiole for narrow pointed appendages. A stipule can sit near a bud but does not grow into a branch. At each node, a pair of small pointed stipules flanks the base of the leaf stalk.',
    evidenceId: 'stipules', slotIds: ['ANA-007', 'ANA-002'],
    structures: ['nodes-branching', 'petiole', 'axillary-bud'],
    links: [{ label: 'Open the full Nodes, Meristems & Branching lesson →', href: '/atlas/nodes-branching/' }] },
  { kind: 'compare', id: 'compare-indica-sativa', label: 'Compare: indica-type vs sativa-type',
    copy: `${MORPHOTYPES.indica.copy} ${MORPHOTYPES.sativa.copy} These are morphology ranges shown in generated pictures, not species claims and not photographs.`,
    pairs: [
      { label: 'Whole plant', slots: ['ANA-036', 'ANA-031'] },
      { label: 'Fan leaf', slots: ['ANA-037', 'ANA-032'] },
      { label: 'Flower', slots: ['ANA-038', 'ANA-033'] },
      { label: 'Node & internode', slots: ['ANA-039', 'ANA-034'] },
      { label: 'Seed', slots: ['ANA-040', 'ANA-035'] },
    ],
    pairLabels: ['Indica-type', 'Sativa-type'],
    structures: ['leaf-module', 'leaflet', 'flower-anatomy', 'internode'],
    links: [{ label: 'Open the full Genotype, Phenotype & Variation lesson →', href: '/atlas/genetics-phenotype/' }] },
  { kind: 'compare', id: 'compare-male-female', label: 'Compare: male vs female',
    copy: `${SEXES.female.copy} ${SEXES.male.copy} Generated pictures, not photographs.`,
    pairs: [
      { label: 'Preflower', slots: ['ANA-021', 'ANA-022'] },
      { label: 'Whole plant', slots: ['ANA-023', 'ANA-024'] },
      { label: 'Flower dissection', slots: ['ANA-029', 'ANA-030'] },
    ],
    pairLabels: ['Male', 'Female'],
    structures: ['preflower-site', 'reproductive-biology', 'pistillate-flower'],
    links: [{ label: 'Open the full Sex, Pollen, Fertilization & Seed lesson →', href: '/atlas/reproductive-biology/' }] },
  { kind: 'compare', id: 'compare-seeded-unseeded', label: 'Compare: seeded vs unseeded flower',
    // Reused: atlas-structure-info-v1.mjs reproductive-biology overview.
    copy: 'Males release pollen; females catch pollen on their stigmas, and a fertilized ovule inside the ovary can grow into a seed. Without pollen, female flowers keep growing but make no seeds. Generated pictures, not photographs.',
    pairs: [{ label: 'Flower', slots: ['ANA-027', 'ANA-028'] }],
    pairLabels: ['Seeded', 'Unseeded'],
    structures: ['bract', 'ovary-ovule', 'stigma', 'flower-anatomy'],
    links: [{ label: 'Open the full Sex, Pollen, Fertilization & Seed lesson →', href: '/atlas/reproductive-biology/' }] },
  { kind: 'collection', id: 'disorders', label: 'Disorders & pest signs',
    copy: null, // filled from systems.json diagnostics summary when loaded
    slotIds: ['DIA-001', 'DIA-002', 'DIA-003', 'DIA-004', 'DIA-005', 'DIA-006', 'DIA-008', 'DIA-009', 'DIA-010', 'DIA-007'],
    structures: ['leaf-module', 'leaflet', 'root-system', 'flower-anatomy'],
    links: [{ label: 'Open the full Observation & Differential Diagnostics lesson →', href: '/atlas/diagnostics/' }] },
  { kind: 'collection', id: 'maturity-signs', label: 'Maturity signs',
    // Reused: structure-info trichome-gland-head overview + systems.json
    // flower-anatomy caution. Harvest/curing guidance has no reviewed
    // copy in the Atlas yet, so it is deliberately not included.
    copy: 'Heads start clear, often turn cloudy as the flower matures, and can turn amber later. Stigma color alone is not a complete maturity metric. Harvest and curing guidance is not included here yet — it needs reviewed copy first.',
    slotIds: ['MIC-002', 'MIC-004', 'MIC-005', 'DEV-017', 'DEV-018', 'DEV-019'],
    structures: ['trichomes-resin', 'trichome-gland-head', 'bract', 'stigma', 'flower-anatomy'],
    links: [{ label: 'Open the full Trichomes & Secretory Biology lesson →', href: '/atlas/trichomes-resin/' }] },
].map(Object.freeze));
export function extraTopicById(id, systems = []) {
  const t = EXTRA_TOPICS.find((x) => x.id === id);
  if (!t) return null;
  if (t.id === 'disorders' && !t.copy) {
    const diag = (systems ?? []).find((s) => s.id === 'diagnostics');
    return { ...t, copy: diag?.summary
      ? `${diag.summary} A photograph is a starting point, not a complete diagnosis. The last picture is a healthy baseline for comparison.`
      : 'Generated sign plates, not proof of a diagnosis. The last picture is a healthy baseline for comparison.' };
  }
  return t;
}
export function extraTopicsForStructure(structureId, systems = []) {
  return EXTRA_TOPICS.filter((t) => t.structures.includes(structureId))
    .map((t) => extraTopicById(t.id, systems));
}
export function extraTopicsForSlot(slot, systems = []) {
  return EXTRA_TOPICS.filter((t) => (t.slotIds ?? t.pairs?.flatMap((p) => p.slots) ?? []).includes(slot?.slotId))
    .map((t) => extraTopicById(t.id, systems));
}
// Plain evidence labels (same wording as the learning panel; duplicated
// here to avoid a circular import — panel imports this module).
const TIER_PLAIN = { measured: 'Measured on real plants', supported_representation: 'Backed by published sources', illustrative_approximation: 'Illustrative — drawn to explain, not measured' };
const REVIEW_PLAIN = { approved: 'checked by a person', in_review: 'being checked by a person', unreviewed: 'not yet checked by a person' };

// Shared topic view (dialog pop-up and plate panel section): title, copy,
// sections, parts, evidence, links, related systems, then pictures —
// matched pairs side by side for comparisons, thumbnails otherwise.
export function buildTopicView(doc, { manifest, content = null, topic, systems = [], evidenceById = null,
  basePath = '/atlas/assets/', onPicture = null, onStructure = null, onTopic = null,
  topicLabel = (id) => id } = {}) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const chip = (text, onClick) => { const b = el('button', 'atlas-gallery-topic', text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const parts = [el('h3', 'atlas-gallery-topic-title', topic.label)];
  if (topic.copy) parts.push(el('p', 'atlas-gallery-topic-copy', topic.copy));
  for (const sec of topic.sections ?? []) {
    parts.push(el('h4', 'atlas-gallery-heading', sec.heading));
    const ul = el('ul', 'atlas-topic-list');
    for (const item of sec.items) ul.append(el('li', null, item));
    parts.push(ul);
  }
  if (topic.structures?.length && onStructure) {
    const row = el('div', 'atlas-gallery-topics');
    row.append(el('span', 'atlas-gallery-topics-label', 'Parts in this topic:'));
    for (const id of topic.structures) {
      const b = chip(topicLabel(id), () => onStructure(id));
      b.dataset.structure = id; row.appendChild(b);
    }
    parts.push(row);
  }
  const entry = topic.evidenceId ? evidenceById?.get?.(topic.evidenceId) : null;
  if (entry) {
    parts.push(el('h4', 'atlas-gallery-heading', 'Evidence — How sure are we?'));
    parts.push(el('p', 'atlas-gallery-topic-copy',
      `${TIER_PLAIN[entry.evidenceTier] ?? entry.evidenceTier}. This entry is ${REVIEW_PLAIN[entry.reviewStatus ?? 'unreviewed']}.`
      + (entry.notes ? ` ${entry.notes}` : '')));
    const cites = (entry.sources ?? []).map((s) => s.citation).filter(Boolean);
    if (cites.length) {
      const ul = el('ul', 'atlas-topic-list');
      for (const c of cites) ul.append(el('li', null, c));
      parts.push(ul);
    }
  }
  if (topic.relatedSystems?.length && onTopic) {
    const row = el('div', 'atlas-gallery-topics');
    row.append(el('span', 'atlas-gallery-topics-label', 'Related systems:'));
    for (const id of topic.relatedSystems) {
      const sys = (systems ?? []).find((s) => s.id === id);
      if (!sys) continue;
      const b = chip(sys.title, () => onTopic(systemTopic(sys)));
      b.dataset.topic = `system:${id}`; row.appendChild(b);
    }
    if (row.children.length > 1) parts.push(row);
  }
  if (topic.links?.length) {
    const row = el('div', 'atlas-gallery-topics');
    for (const link of topic.links) {
      const a = el('a', 'atlas-gallery-topic atlas-gallery-lesson', link.label);
      a.href = link.href; row.appendChild(a);
    }
    parts.push(row);
  }
  const pics = picturesForTopic(manifest, topic);
  if (topic.pairs?.length) {
    const byId = new Map(pics.map((s) => [s.slotId, s]));
    for (const pair of topic.pairs) {
      parts.push(el('h4', 'atlas-gallery-heading', pair.label));
      const grid = el('div', 'atlas-compare-grid');
      pair.slots.forEach((slotId, i) => {
        const slot = byId.get(slotId);
        const cell = el('div', 'atlas-compare-cell');
        cell.append(el('p', 'atlas-compare-label', topic.pairLabels?.[i] ?? slot?.title ?? slotId));
        if (slot) {
          const card = renderVisualSlotCard(slot, doc, content?.plates?.[slot.slotId], basePath, { eager: false });
          if (card) { card.removeAttribute('id'); cell.append(card); }
          if (onPicture) cell.append(chip('Open picture', () => onPicture(slot)));
        } else cell.append(el('p', 'atlas-gallery-empty', 'No approved picture for this side yet.'));
        grid.append(cell);
      });
      parts.push(grid);
    }
    return parts;
  }
  parts.push(el('h4', 'atlas-gallery-heading',
    pics.length ? `Pictures for this topic (${pics.length})` : 'Pictures for this topic'));
  if (!pics.length) {
    parts.push(el('p', 'atlas-gallery-empty', 'No approved picture is tagged with this topic yet.'));
    return parts;
  }
  if (!onPicture) {
    // Panel section: show the pictures themselves, not just thumbnails.
    for (const slot of pics) {
      const card = renderVisualSlotCard(slot, doc, content?.plates?.[slot.slotId], basePath, { eager: false });
      if (card) { card.removeAttribute('id'); parts.push(card); }
    }
    return parts;
  }
  const grid = el('div', 'atlas-gallery-topic-pics');
  for (const slot of pics) {
    const b = el('button', 'atlas-gallery-thumb atlas-gallery-topic-pic');
    b.type = 'button'; b.dataset.slotId = slot.slotId;
    b.setAttribute('aria-label', `Open picture: ${slot.title ?? slot.slotId}`);
    const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    img.width = 88; img.height = 56;
    if (slot.payloadFile && typeof fetch === 'function') {
      img.addEventListener('error', () => {
        fetch(`${basePath}${slot.payloadFile}`).then((r) => r.text()).then((b64) => {
          const bin = atob(b64.trim()); const bytes = new Uint8Array(bin.length);
          for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
          img.src = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
        }).catch(() => b.classList.add('atlas-gallery-thumb--missing'));
      }, { once: true });
    }
    img.src = `${basePath}${slot.fileName}`;
    b.append(img, el('span', 'atlas-gallery-thumb-label', slot.title ?? slot.slotId));
    b.addEventListener('click', () => onPicture(slot));
    grid.appendChild(b);
  }
  parts.push(grid);
  return parts;
}

export function renderStructureGallery(doc, { manifest, content = null, structureId, label = 'this part', basePath = '/atlas/assets/', onTopic = null, topicLabel = (id) => id, explore = null } = {}) {
  const slots = galleryForStructure(manifest, structureId);
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const section = el('section', 'atlas-gallery');
  section.dataset.structure = structureId;
  section.dataset.galleryCount = String(slots.length);
  section.setAttribute('aria-label', `Close-up pictures of ${label}`);
  section.append(el('h4', 'atlas-gallery-heading',
    slots.length ? `Close-up pictures (${slots.length})` : 'Close-up pictures'));
  if (!slots.length) {
    section.append(el('p', 'atlas-gallery-empty', 'No approved picture for this part yet.'));
    return section;
  }
  const stage = el('div', 'atlas-gallery-stage');
  const nav = el('div', 'atlas-gallery-nav');
  const prev = el('button', 'atlas-gallery-btn', '← Previous');
  const next = el('button', 'atlas-gallery-btn', 'Next →');
  prev.type = next.type = 'button';
  prev.setAttribute('aria-label', 'Previous picture');
  next.setAttribute('aria-label', 'Next picture');
  const counter = el('span', 'atlas-gallery-counter');
  counter.setAttribute('aria-live', 'polite');
  nav.append(prev, counter, next);
  const thumbs = el('div', 'atlas-gallery-thumbs');
  thumbs.setAttribute('role', 'group');
  thumbs.setAttribute('aria-label', 'Choose a picture');
  let index = 0; let shownOnce = false;
  const thumbBtns = slots.map((slot, i) => {
    const b = el('button', 'atlas-gallery-thumb');
    b.type = 'button';
    b.dataset.slotId = slot.slotId;
    b.setAttribute('aria-label', `Picture ${i + 1} of ${slots.length}: ${slot.title ?? slot.slotId}`);
    b.setAttribute('aria-pressed', 'false');
    const img = el('img');
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    img.width = 88; img.height = 56;
    if (slot.payloadFile && typeof fetch === 'function') {
      img.addEventListener('error', () => {
        fetch(`${basePath}${slot.payloadFile}`).then((r) => r.text()).then((b64) => {
          const bin = atob(b64.trim()); const bytes = new Uint8Array(bin.length);
          for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
          img.src = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
        }).catch(() => b.classList.add('atlas-gallery-thumb--missing'));
      }, { once: true });
    }
    img.src = `${basePath}${slot.fileName}`;
    b.append(img, el('span', 'atlas-gallery-thumb-label', slot.title ?? slot.slotId));
    b.addEventListener('click', () => { show(i); openDialog({ type: 'picture', slot }, b); });
    thumbs.appendChild(b);
    return b;
  });
  function show(i) {
    index = ((i % slots.length) + slots.length) % slots.length;
    const slot = slots[index];
    // Only the first stage picture is eager; later prev/next pictures
    // load lazily so paging does not compete with the plate image.
    const card = renderVisualSlotCard(slot, doc, content?.plates?.[slot.slotId], basePath, { eager: !shownOnce });
    shownOnce = true;
    stage.replaceChildren(...(card ? [card] : []));
    counter.textContent = `Picture ${index + 1} of ${slots.length}: ${slot.title ?? slot.slotId}`;
    thumbBtns.forEach((b, j) => {
      b.classList.toggle('is-on', j === index);
      b.setAttribute('aria-pressed', j === index ? 'true' : 'false');
    });
    prev.disabled = next.disabled = slots.length < 2;
  }
  prev.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  thumbs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    show(index + (e.key === 'ArrowRight' ? 1 : -1));
    thumbBtns[index].focus();
  });
  // Pop-up dialog with a back stack: picture <-> topic views. A topic
  // (concept/stage/sex/plant type) explains itself, lists its parts and
  // shows every approved picture tagged with it, so exploration keeps
  // going inside the pop-up. Zoom scales the picture; drag pans it.
  const dialog = el('dialog', 'atlas-gallery-dialog');
  dialog.setAttribute('aria-label', `Picture pop-up: ${label}`);
  let lastThumb = null; let stack = [];
  const chip = (text, onClick, cls = 'atlas-gallery-topic') => {
    const b = el('button', cls, text); b.type = 'button';
    b.addEventListener('click', onClick); return b;
  };
  const closeBtn = () => {
    const b = el('button', 'atlas-gallery-dialog-close', '× Close');
    b.type = 'button'; b.setAttribute('aria-label', 'Close picture pop-up');
    b.addEventListener('click', () => dialog.close()); return b;
  };
  const backBtn = () => stack.length ? chip('← Back', () => {
    const prev = stack.pop();
    if (prev.type === 'topic') fillTopic(prev.topic, false); else fillPicture(prev.slot, false);
    dialog.querySelector('.atlas-gallery-back')?.focus?.()
      ?? dialog.querySelector('.atlas-gallery-dialog-close')?.focus?.();
  }, 'atlas-gallery-btn atlas-gallery-back') : null;
  function openDialog(view, opener = null) {
    if (typeof dialog.showModal !== 'function') return false;
    lastThumb = opener ?? thumbBtns[index]; stack = [];
    if (view.type === 'topic') fillTopic(view.topic, false); else fillPicture(view.slot, false);
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.atlas-gallery-dialog-close')?.focus?.();
    return true;
  }
  function fillPicture(slot, push = true) {
    if (push && dialog._view) stack.push(dialog._view);
    dialog._view = { type: 'picture', slot };
    const inGallery = slots.findIndex((s) => s.slotId === slot.slotId);
    if (inGallery >= 0) show(inGallery);
    const card = renderVisualSlotCard(slot, doc, content?.plates?.[slot.slotId], basePath, { eager: true });
    if (card) card.removeAttribute('id');
    // Zoom + pan: button or double-click toggles 2x, drag pans while zoomed.
    const zoom = chip('🔍 Zoom in', () => {}, 'atlas-gallery-btn atlas-gallery-zoom');
    zoom.setAttribute('aria-pressed', 'false');
    zoom.setAttribute('aria-label', 'Zoom this picture in or out');
    const img = card?.querySelector('img');
    let zoomed = false;
    const setZoom = (on) => {
      zoomed = on;
      card?.classList.toggle('is-zoomed', on);
      zoom.textContent = on ? '🔍 Zoom out' : '🔍 Zoom in';
      zoom.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (img && !on) img.style.transform = '';
    };
    zoom.addEventListener('click', () => setZoom(!zoomed));
    if (img) {
      img.addEventListener('dblclick', () => setZoom(!zoomed));
      let drag = null;
      img.addEventListener('pointerdown', (e) => {
        if (!zoomed) return;
        drag = { x: e.clientX, y: e.clientY, t: img.style.transform };
        img.setPointerCapture?.(e.pointerId);
      });
      img.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(drag.t);
        const dx = (m ? +m[1] : 0) + e.clientX - drag.x;
        const dy = (m ? +m[2] : 0) + e.clientY - drag.y;
        img.style.transform = `translate(${dx}px, ${dy}px) scale(2)`;
      });
      img.addEventListener('pointerup', () => { drag = null; });
    }
    const topics = (slot.structureIds ?? []).filter((id) => id !== structureId);
    const topicRow = el('div', 'atlas-gallery-topics');
    if (topics.length && onTopic) {
      topicRow.append(el('span', 'atlas-gallery-topics-label', 'Also in this picture:'));
      for (const id of topics) {
        const b = chip(topicLabel(id), () => { dialog.close(); onTopic(id); });
        b.dataset.structure = id; topicRow.appendChild(b);
      }
    }
    const exploreRow = el('div', 'atlas-gallery-topics atlas-gallery-explore');
    const slotTopics = topicsForSlot(slot);
    // Systems this part belongs to + orphan/compare/collection topics
    // this picture belongs to, so exploration never dead-ends.
    const moreTopics = [
      ...systemsForStructure(structureId, explore?.systems ?? []),
      ...extraTopicsForSlot(slot, explore?.systems ?? []),
    ];
    if (slotTopics.length || moreTopics.length || explore?.related?.length || explore?.lesson) {
      exploreRow.append(el('span', 'atlas-gallery-topics-label', 'Explore further:'));
      for (const t of [...slotTopics, ...moreTopics]) {
        const b = chip(t.label, () => fillTopic(t));
        b.dataset.topic = `${t.kind}:${t.id}`; exploreRow.appendChild(b);
      }
      if (onTopic) for (const rel of explore?.related ?? []) {
        const b = chip(`Related: ${rel.label}`, () => { dialog.close(); onTopic(rel.id); });
        b.dataset.structure = rel.id; exploreRow.appendChild(b);
      }
      if (explore?.lesson?.href) {
        const a = el('a', 'atlas-gallery-topic atlas-gallery-lesson', explore.lesson.label ?? 'Open the full lesson →');
        a.href = explore.lesson.href; exploreRow.appendChild(a);
      }
    }
    const parts = [closeBtn(), backBtn(), card, zoom, topicRow, exploreRow].filter(Boolean);
    if (inGallery >= 0 && slots.length > 1) {
      const step = (d) => { fillPicture(slots[(index + d + slots.length) % slots.length], false);
        dialog.querySelector(d < 0 ? '.atlas-gallery-dprev' : '.atlas-gallery-dnext')?.focus?.(); };
      const dPrev = chip('← Previous', () => step(-1), 'atlas-gallery-btn atlas-gallery-dprev');
      const dNext = chip('Next →', () => step(1), 'atlas-gallery-btn atlas-gallery-dnext');
      const dCounter = el('span', 'atlas-gallery-counter', `Picture ${index + 1} of ${slots.length}`);
      dCounter.setAttribute('aria-live', 'polite');
      const dNav = el('div', 'atlas-gallery-nav');
      dNav.append(dPrev, dCounter, dNext); parts.push(dNav);
    }
    dialog.replaceChildren(...parts);
  }
  function fillTopic(topic, push = true) {
    if (push && dialog._view) stack.push(dialog._view);
    dialog._view = { type: 'topic', topic };
    const view = buildTopicView(doc, { manifest, content, topic,
      systems: explore?.systems ?? [], evidenceById: explore?.evidenceById ?? null, basePath,
      onPicture: (slot) => fillPicture(slot),
      onStructure: onTopic ? (id) => { dialog.close(); onTopic(id); } : null,
      onTopic: (t) => fillTopic(t), topicLabel });
    dialog.replaceChildren(...[closeBtn(), backBtn(), ...view].filter(Boolean));
    dialog.querySelector('.atlas-gallery-dialog-close')?.focus?.();
  }
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { stack = []; dialog._view = null; lastThumb?.focus?.(); });
  dialog.addEventListener('keydown', (e) => {
    if (dialog._view?.type !== 'picture') return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = slots.findIndex((s) => s.slotId === dialog._view.slot.slotId);
    if (i < 0 || slots.length < 2) return;
    e.preventDefault();
    fillPicture(slots[(i + (e.key === 'ArrowRight' ? 1 : -1) + slots.length) % slots.length], false);
    dialog.querySelector('.atlas-gallery-dialog-close')?.focus?.();
  });
  const popBtn = el('button', 'atlas-gallery-btn', '⤢ Pop-up');
  popBtn.type = 'button';
  popBtn.setAttribute('aria-label', 'Open this picture in a pop-up');
  popBtn.addEventListener('click', () => openDialog({ type: 'picture', slot: slots[index] }, popBtn));
  nav.appendChild(popBtn);
  // Concepts this part belongs to — one click into the whole-plant
  // story, even when none of its pictures carries a concept tag.
  const concepts = conceptsForStructure(structureId);
  if (concepts.length) {
    const row = el('div', 'atlas-gallery-topics atlas-gallery-concepts');
    row.append(el('span', 'atlas-gallery-topics-label', 'Concepts:'));
    for (const c of concepts) {
      const b = chip(c.label.split(' — ')[0], (e) => openDialog({ type: 'topic', topic: c }, e.currentTarget));
      b.dataset.topic = `concept:${c.id}`; row.appendChild(b);
    }
    section.appendChild(row);
  }
  // Plant systems (systems.json) this part belongs to, plus orphan /
  // comparison / disorder / maturity topics for this part — all open in
  // the same pop-up, so the panel is never a dead end.
  const topicRow = (labelText, topics, cls) => {
    if (!topics.length) return;
    const row = el('div', `atlas-gallery-topics ${cls}`);
    row.append(el('span', 'atlas-gallery-topics-label', labelText));
    for (const t of topics) {
      const b = chip(t.label, (e) => openDialog({ type: 'topic', topic: t }, e.currentTarget));
      b.dataset.topic = `${t.kind}:${t.id}`; row.appendChild(b);
    }
    section.appendChild(row);
  };
  topicRow('Plant systems:', systemsForStructure(structureId, explore?.systems ?? []), 'atlas-gallery-systems');
  topicRow('More topics:', extraTopicsForStructure(structureId, explore?.systems ?? []), 'atlas-gallery-more-topics');
  // Filter long galleries (leaf-module has 47): search titles/labels or
  // show only pictures where this part is the main subject.
  if (slots.length > 8) {
    const bar = el('div', 'atlas-gallery-filter');
    const input = el('input', 'atlas-gallery-search');
    input.type = 'search'; input.placeholder = 'Filter pictures…';
    input.setAttribute('aria-label', `Filter pictures of ${label}`);
    const mainOnly = chip('Main subject only', () => {
      const on = mainOnly.getAttribute('aria-pressed') !== 'true';
      mainOnly.setAttribute('aria-pressed', on ? 'true' : 'false');
      applyFilter();
    }, 'atlas-gallery-btn atlas-gallery-mainonly');
    mainOnly.setAttribute('aria-pressed', 'false');
    const applyFilter = () => {
      const q = input.value.trim().toLowerCase();
      const main = mainOnly.getAttribute('aria-pressed') === 'true';
      let visible = 0;
      slots.forEach((slot, i) => {
        const labels = (content?.plates?.[slot.slotId]?.labels ?? []).join(' ');
        const hay = `${slot.title ?? ''} ${slot.slotId} ${labels}`.toLowerCase();
        const ok = (!q || hay.includes(q)) && (!main || slot.structureIds?.[0] === structureId);
        thumbBtns[i].hidden = !ok; if (ok) visible++;
      });
      counter.textContent = `${visible} of ${slots.length} pictures shown`;
    };
    input.addEventListener('input', applyFilter);
    bar.append(input, mainOnly);
    section.appendChild(bar);
  }
  section.append(stage, nav, thumbs, dialog);
  show(0);
  return section;
}
