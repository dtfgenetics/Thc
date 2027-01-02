// Per-structure learning panel in plain words: what it is, what it does,
// when you see it, a picture (approved plate), how sure we are (evidence
// tier + sources), related parts, and the full lesson link.
// Honesty rules: marker vs modeled is stated plainly; unreviewed evidence
// is never described as human-checked; missing plates/evidence say so.
import { getApprovedVisuals } from './atlas-visual-assets-v1.mjs';
import { galleryForStructure, renderStructureGallery } from './atlas-structure-gallery-v1.mjs';
import { structureInfo } from './atlas-structure-info-v1.mjs';
import { structureScience } from './atlas-structure-science-v1.mjs';
import { normalizeContext, stageLabel, contextToSearch } from './atlas-specimen-context-v1.mjs';
export const REPRESENTATION_LABELS = {
  'direct-3d': 'Built in 3D — a lifelike model, not a scan of a real plant',
  'semantic-3d-anchor': 'Marker only — the ring shows where it is; the part itself is too small to build separately',
  'micro-reference': 'Marker only — this detail is microscopic; see the picture below',
};
export const TIER_LABELS_PLAIN = {
  measured: 'Measured on real plants',
  supported_representation: 'Backed by published sources',
  illustrative_approximation: 'Illustrative — drawn to explain, not measured',
};
export const REVIEW_LABELS_PLAIN = {
  approved: 'checked by a person',
  in_review: 'being checked by a person',
  unreviewed: 'not yet checked by a person',
};
// Related parts (concept links, not mesh links): chips jump the camera and
// panel to a neighbouring structure so learning follows the plant.
export const RELATED_STRUCTURES = Object.freeze({
  'root-system': ['root-crown', 'lateral-root', 'fine-roots', 'root-tip'],
  'root-tip': ['fine-roots', 'lateral-root', 'root-system'],
  'root-crown': ['root-system', 'stem-vascular'],
  'lateral-root': ['root-system', 'fine-roots', 'root-tip'],
  'fine-roots': ['root-tip', 'root-system', 'xylem-pathway'],
  'stem-vascular': ['xylem-pathway', 'phloem-pathway', 'nodes-branching', 'internode'],
  'xylem-pathway': ['root-system', 'stem-vascular', 'leaf-venation'],
  'phloem-pathway': ['leaf-module', 'stem-vascular', 'axillary-bud'],
  'nodes-branching': ['internode', 'axillary-bud', 'preflower-site', 'petiole'],
  'internode': ['nodes-branching', 'stem-vascular'],
  'axillary-bud': ['apical-meristem', 'nodes-branching', 'preflower-site'],
  'apical-meristem': ['axillary-bud', 'nodes-branching', 'leaf-module'],
  'leaf-module': ['leaflet', 'petiole', 'leaf-blade', 'leaf-venation'],
  'leaflet': ['leaf-module', 'leaf-margin', 'leaf-blade', 'leaf-venation'],
  'leaf-blade': ['leaflet', 'stomatal-surface', 'leaf-venation'],
  'leaf-margin': ['leaflet', 'leaf-blade'],
  'leaf-venation': ['leaflet', 'petiole', 'xylem-pathway'],
  'petiole': ['leaf-module', 'nodes-branching', 'leaf-venation'],
  'stomatal-surface': ['leaf-blade', 'leaf-module'],
  'flower-anatomy': ['bract', 'pistillate-flower', 'sugar-leaf', 'inflorescence-axis'],
  'bract': ['pistillate-flower', 'stigma', 'ovary-ovule', 'trichomes-resin'],
  'sugar-leaf': ['bract', 'trichomes-resin', 'flower-anatomy'],
  'pistillate-flower': ['bract', 'stigma', 'ovary-ovule', 'preflower-site'],
  'stigma': ['pistillate-flower', 'bract', 'ovary-ovule'],
  'ovary-ovule': ['pistillate-flower', 'stigma', 'reproductive-biology'],
  'preflower-site': ['nodes-branching', 'pistillate-flower', 'reproductive-biology'],
  'inflorescence-axis': ['flower-anatomy', 'bract', 'stem-vascular'],
  'reproductive-biology': ['preflower-site', 'pistillate-flower', 'ovary-ovule'],
  'trichomes-resin': ['capitate-stalked-trichome', 'bract', 'sugar-leaf'],
  'capitate-stalked-trichome': ['trichome-gland-head', 'trichome-stalk', 'trichomes-resin'],
  'trichome-gland-head': ['capitate-stalked-trichome', 'trichome-stalk'],
  'trichome-stalk': ['capitate-stalked-trichome', 'trichome-gland-head'],
});
const SEX_PLAIN = { female: 'female', male: 'male', hermaphrodite: 'hermaphrodite' };
const TYPE_PLAIN = { indica_leaning: 'indica-leaning', sativa_leaning: 'sativa-leaning', hybrid: 'hybrid' };
export function buildPanelModel(id, { hotspots = [], anatomy = [], evidenceById = new Map(), evidenceIdFor = (x) => x, manifest = null, context = null } = {}) {
  const ctx = normalizeContext(context ?? {});
  const hotspot = hotspots.find((h) => h.id === id);
  if (!hotspot) return null;
  const reg = anatomy.find((a) => a.id === id);
  const entry = evidenceById.get(evidenceIdFor(id));
  const plates = manifest ? getApprovedVisuals(manifest, id) : [];
  const info = structureInfo(id);
  const labelFor = (rid) => hotspots.find((h) => h.id === rid)?.label ?? structureInfo(rid)?.title ?? rid;
  const availableAtStage = entry?.stageAvailability ? entry.stageAvailability.includes(ctx.stage) : null;
  return {
    id, structureId: id, title: info?.title ?? hotspot.label, label: hotspot.label, detail: hotspot.detail,
    definition: info?.summary ?? hotspot.detail ?? null,
    function: info?.overview ?? hotspot.copy ?? null, copy: hotspot.copy,
    whenYouSeeIt: info?.whenYouSeeIt ?? null,
    lessonLink: hotspot.route ?? null, route: hotspot.route, context: ctx,
    stageNote: `You are looking at the ${stageLabel(ctx.stage)} stage of a ${SEX_PLAIN[ctx.sex]} ${TYPE_PLAIN[ctx.morphotype]} plant.`
      + (availableAtStage === false
        ? ' This part is not usually present at this stage — the marker shows where it forms later.'
        : ''),
    availableAtStage,
    evidence: entry ? { tier: entry.evidenceTier ?? null, reviewStatus: entry.reviewStatus ?? 'unreviewed', notes: entry.notes ?? null } : null,
    evidenceEmpty: !entry,
    evidenceName: entry?.displayName ?? null,
    tierLabel: entry ? (TIER_LABELS_PLAIN[entry.evidenceTier] ?? entry.evidenceTier) : null,
    reviewLabel: REVIEW_LABELS_PLAIN[entry?.reviewStatus ?? 'unreviewed'],
    representation: reg?.representation ?? null,
    representationLabel: REPRESENTATION_LABELS[reg?.representation] ?? 'How this part is shown is not recorded yet',
    limitation: reg?.limitation ?? null,
    tier: entry?.evidenceTier ?? null, reviewStatus: entry?.reviewStatus ?? 'unreviewed',
    notes: entry?.notes ?? null,
    citations: (entry?.sources ?? []).map((s) => s.citation).filter(Boolean),
    plate: plates[0] ?? null, plateCount: plates.length, plates: manifest ? galleryForStructure(manifest, id) : plates,
    science: structureScience(id),
    related: (RELATED_STRUCTURES[id] ?? []).map((rid) => ({ id: rid, label: labelFor(rid) })),
  };
}
// Scientific expansion shared by the plate wire-map panel and the 3D
// learning panel: terminology, location, development, function, common
// identification mistakes, then evidence and sources exactly as the
// registry states them (tier + review status, never upgraded).
export function renderScienceSections(doc, m) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const out = [];
  const section = (heading, text) => { if (text) out.push(el('h4', 'atlas-panel-heading', heading), el('p', null, text)); };
  section('Terminology', m.science?.terminology);
  section('Where it is', m.science?.location);
  section('Development', m.science?.development);
  section('Function — What it does', m.function);
  // Plain heading for the existing where-to-look copy (no new facts).
  if (m.whenYouSeeIt) section('What to look for — When you see it', m.whenYouSeeIt);
  section('Common identification mistakes', m.science?.mistakes);
  section('Check it on a real plant', m.science?.observe);
  section('How it connects', m.science?.connects);
  out.push(el('h4', 'atlas-panel-heading', 'Evidence — How sure are we?'));
  out.push(el('p', 'atlas-panel-evidence', m.evidenceEmpty
    ? 'No sources have been added for this part yet. Treat this as a plain-words overview.'
    : `${m.tierLabel}. This entry is ${m.reviewLabel}.` + (m.notes ? ` ${m.notes}` : '')));
  out.push(el('p', 'atlas-panel-representation',
    m.representationLabel + '.' + (m.limitation ? ` ${m.limitation}` : '')));
  if (m.citations?.length) {
    out.push(el('h4', 'atlas-panel-heading', 'Sources'));
    const ul = el('ul', 'atlas-panel-citations');
    for (const c of m.citations) ul.append(el('li', null, c));
    out.push(ul);
  }
  return out;
}
export function mountLearningPanel(host, { loadJSON, evidenceIdFor, context = null, updateUrl = true } = {}) {
  const specimenContext = context && typeof context.get === 'function' ? context : null;
  let lastFocus = null;
  host.setAttribute('aria-live', 'polite');
  let data = null;
  const ready = (async () => {
    const [hot, ana, ev, man, content, sys] = await Promise.all([
      loadJSON('/atlas/data/hotspots-v4.json', { hotspots: [] }),
      loadJSON('/atlas/data/anatomy-registry-v1.json', { structures: [] }),
      loadJSON('/atlas/data/evidence-registry-v1.json', { structures: [] }),
      loadJSON('/atlas/assets/atlas-visual-manifest-v1.json', { slots: [] }),
      loadJSON('/atlas/data/atlas-plate-content-v1.json', { plates: {} }),
      loadJSON('/atlas/data/systems.json', { systems: [] }),
    ]);
    data = { hotspots: hot.hotspots ?? [], anatomy: ana.structures ?? [],
      evidenceById: new Map((ev.structures ?? []).map((e) => [e.structureId, e])),
      manifest: man, content, systems: sys.systems ?? [], evidenceIdFor, context: specimenContext ? specimenContext.get() : context };
    return data;
  })();
  let showToken = 0;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  async function show(id) { lastFocus = document.activeElement;
    const token = ++showToken;
    await ready;
    if (token !== showToken) return null;
    if (specimenContext) data.context = specimenContext.get();
    const m = buildPanelModel(id, data);
    if (!m) { host.hidden = true; return null; }
    host.replaceChildren();
    const close = el('button', 'atlas-panel-close', '× Close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close learning panel');
    close.addEventListener('click', () => { host.hidden = true; lastFocus?.focus?.(); });
    host.append(close, el('h3', null, m.title));
    host.append(el('p', 'atlas-panel-detail', m.definition ?? ''));
    host.append(el('p', 'atlas-panel-stage', m.stageNote));
    host.appendChild(renderStructureGallery(document, {
      manifest: data.manifest, content: data.content, structureId: m.id, label: m.label,
      onTopic: (id) => show(id),
      topicLabel: (id) => data.hotspots.find((h) => h.id === id)?.label ?? structureInfo(id)?.title ?? id,
      explore: { related: m.related, systems: data.systems, evidenceById: data.evidenceById, lesson: m.route ? { href: m.route, label: `Open the full ${m.label} lesson →` } : null },
    }));
    host.append(...renderScienceSections(document, m));
    if (m.related.length) {
      host.append(el('h4', 'atlas-panel-heading', 'Related parts'));
      const row = el('div', 'atlas-panel-related');
      for (const rel of m.related) {
        const b = el('button', 'atlas-panel-related-btn', rel.label);
        b.type = 'button'; b.dataset.structure = rel.id;
        b.addEventListener('click', () => window.dispatchEvent(
          new CustomEvent('plant-atlas:focus', { detail: { id: rel.id } })));
        row.appendChild(b);
      }
      host.appendChild(row);
    }
    if (m.route) {
      const a = el('a', 'atlas-panel-lesson', `Open the full ${m.label} lesson →`);
      a.href = m.route;
      host.appendChild(a);
    }
    host.hidden = false;
    if (updateUrl && typeof history !== 'undefined' && typeof location !== 'undefined') { try { history.replaceState(null, '', location.pathname + contextToSearch(m.context, m.id) + location.hash); } catch {} }
    return m;
  }
  const onSelection = (e) => { if (!e.detail?.id) return; lastFocus = document.activeElement; if (e.detail.id === 'whole') { host.hidden = true; return; } show(e.detail.id); };
  const onKey = (e) => { if (e.key === 'Escape' && !host.hidden) { host.hidden = true; lastFocus?.focus?.(); } };
  window.addEventListener('plant-atlas:selection', onSelection);
  window.addEventListener('keydown', onKey);
  return { show, ready, dispose() { window.removeEventListener('plant-atlas:selection', onSelection); window.removeEventListener('keydown', onKey); } };
}
