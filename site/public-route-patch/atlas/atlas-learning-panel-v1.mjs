// Per-structure expanded learning panel: click structure -> plate, definition,
// function, representation (marker vs modeled), evidence tier/citations, lesson link.
import { getApprovedVisuals, renderVisualSlotCard } from './atlas-visual-assets-v1.mjs';
import { structureInfo } from './atlas-structure-info-v1.mjs';
import { normalizeContext, stageLabel, contextToSearch } from './atlas-specimen-context-v1.mjs';
export const REPRESENTATION_LABELS = {
  'direct-3d': 'Modeled in 3D (illustrative geometry, not a scan)',
  'semantic-3d-anchor': 'Marker location only — tissue not separately modeled',
  'micro-reference': 'Location marker — detail is microscopic, see plate',
};
export function buildPanelModel(id, { hotspots = [], anatomy = [], evidenceById = new Map(), evidenceIdFor = (x) => x, manifest = null, context = null } = {}) {
  const ctx = normalizeContext(context ?? {});
  const hotspot = hotspots.find((h) => h.id === id);
  if (!hotspot) return null;
  const reg = anatomy.find((a) => a.id === id);
  const entry = evidenceById.get(evidenceIdFor(id));
  const plates = manifest ? getApprovedVisuals(manifest, id) : [];
  return {
    id, structureId: id, title: hotspot.label, label: hotspot.label, detail: hotspot.detail,
    definition: hotspot.detail ?? null, function: hotspot.copy ?? null, copy: hotspot.copy,
    lessonLink: hotspot.route ?? null, route: hotspot.route, context: ctx,
    stageNote: `Shown in the ${stageLabel(ctx.stage)} stage on a ${ctx.sex}, ${ctx.morphotype.replace('_','-')} specimen (${ctx.representation} representation). Stage-specific appearance beyond the registered copy is not curated yet.`,
    evidence: entry ? { tier: entry.evidenceTier ?? null, reviewStatus: entry.reviewStatus ?? 'unreviewed', notes: entry.notes ?? null } : null,
    evidenceEmpty: !entry,
    representation: reg?.representation ?? null,
    representationLabel: REPRESENTATION_LABELS[reg?.representation] ?? 'Representation not registered',
    limitation: reg?.limitation ?? null,
    tier: entry?.evidenceTier ?? null, reviewStatus: entry?.reviewStatus ?? 'unreviewed',
    notes: entry?.notes ?? null,
    citations: (entry?.sources ?? []).map((s) => s.citation).filter(Boolean),
    plate: plates[0] ?? null, plateCount: plates.length,
  };
}
export function mountLearningPanel(host, { loadJSON, evidenceIdFor, context = null, updateUrl = true } = {}) {
  const specimenContext = context && typeof context.get === 'function' ? context : null;
  let lastFocus = null;
  host.setAttribute('aria-live', 'polite');
  let data = null;
  const ready = (async () => {
    const [hot, ana, ev, man, content] = await Promise.all([
      loadJSON('/atlas/data/hotspots-v4.json', { hotspots: [] }),
      loadJSON('/atlas/data/anatomy-registry-v1.json', { structures: [] }),
      loadJSON('/atlas/data/evidence-registry-v1.json', { structures: [] }),
      loadJSON('/atlas/assets/atlas-visual-manifest-v1.json', { slots: [] }),
      loadJSON('/atlas/data/atlas-plate-content-v1.json', { plates: {} }),
    ]);
    data = { hotspots: hot.hotspots ?? [], anatomy: ana.structures ?? [],
      evidenceById: new Map((ev.structures ?? []).map((e) => [e.structureId, e])),
      manifest: man, content, evidenceIdFor, context: specimenContext ? specimenContext.get() : context };
    return data;
  })();
  let showToken = 0;
  async function show(id) { lastFocus = document.activeElement;
    const token = ++showToken;
    await ready;
    if (token !== showToken) return null;
    if (specimenContext) data.context = specimenContext.get();
    const m = buildPanelModel(id, data);
    if (!m) { host.hidden = true; return null; }
    host.replaceChildren();
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'atlas-panel-close'; close.textContent = '×';
    close.setAttribute('aria-label', 'Close learning panel');
    close.addEventListener('click', () => { host.hidden = true; lastFocus?.focus?.(); });
    const info = structureInfo(m.id);
    const h = document.createElement('h3'); h.textContent = info?.title ?? m.label;
    const detail = document.createElement('p'); detail.className = 'atlas-panel-detail'; detail.textContent = info?.summary ?? m.detail ?? '';
    const copy = document.createElement('p'); copy.textContent = info?.overview ?? m.copy ?? '';
    const when = document.createElement('p'); when.className = 'atlas-panel-when';
    when.textContent = info ? `When you see it: ${info.whenYouSeeIt}` : '';
    const rep = document.createElement('p'); rep.className = 'atlas-panel-representation';
    rep.textContent = m.representationLabel + (m.limitation ? ` ${m.limitation}` : '');
    const stage = document.createElement('p'); stage.className = 'atlas-panel-stage'; stage.textContent = m.stageNote;
    host.append(close, h, detail, copy, when, stage, rep);
    if (m.plate) {
      const card = renderVisualSlotCard(m.plate, document, data.content.plates?.[m.plate.slotId], '/atlas/assets/'); // payloadFile kept: plates ship as .png.b64, card decodes on PNG 404
      if (card) host.appendChild(card);
    } else {
      const p = document.createElement('p'); p.textContent = 'No approved plate for this structure yet.'; host.appendChild(p);
    }
    if (m.evidenceEmpty) { const p = document.createElement('p'); p.className='atlas-panel-evidence'; p.textContent='Evidence: not curated yet for this structure.'; host.appendChild(p); }
    if (m.tier) {
      const p = document.createElement('p'); p.className = 'atlas-panel-evidence';
      p.textContent = `Evidence: ${m.tier.replace(/_/g, ' ')} · review ${m.reviewStatus}` + (m.notes ? ` — ${m.notes}` : '');
      host.appendChild(p);
    }
    if (m.citations.length) {
      const ul = document.createElement('ul'); ul.className = 'atlas-panel-citations';
      for (const c of m.citations) { const li = document.createElement('li'); li.textContent = c; ul.appendChild(li); }
      host.appendChild(ul);
    }
    if (m.route) {
      const a = document.createElement('a'); a.href = m.route; a.textContent = `Open ${m.label} lesson →`;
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
