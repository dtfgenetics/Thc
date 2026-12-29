// Selected flowering specimen with a clickable SVG wire-map: region
// polygons traced over the plant replace the old numbered pins. Modes:
// wire map, transparent, internal anatomy, and an exploded schematic.
// Percent coordinates refer to the full untrimmed PNG.
import { buildPanelModel, RELATED_STRUCTURES, renderScienceSections } from './atlas-learning-panel-v1.mjs';
import { renderStructureGallery, buildTopicView, EXTRA_TOPICS, extraTopicById, systemTopic } from './atlas-structure-gallery-v1.mjs';
import { structureInfo } from './atlas-structure-info-v1.mjs';
import { PLATE_REGIONS, WIRE_MAP_MODES, polygonPoints, regionCentroid, isMode } from './atlas-wire-map-v1.mjs';

export const PLATE_SLOT_ID = 'ATLAS-REF-005';
// Legacy marker anchors (kept for journey/other consumers); the wire-map
// regions in atlas-wire-map-v1.mjs are the click targets now.
export const PLATE_HOTSPOTS = Object.freeze([
  { id: 'flower-anatomy', x: 50, y: 9, label: 'Top flower (cola)' },
  { id: 'stigma', x: 24, y: 17, label: 'Stigmas' },
  { id: 'trichomes-resin', x: 72, y: 16, label: 'Resin glands' },
  { id: 'bract', x: 44, y: 29, label: 'Bracts' },
  { id: 'sugar-leaf', x: 60, y: 13, label: 'Sugar leaf' },
  { id: 'pistillate-flower', x: 82, y: 36, label: 'Side flower' },
  { id: 'leaf-module', x: 18, y: 45, label: 'Fan leaf' },
  { id: 'petiole', x: 33, y: 51, label: 'Leaf stalk' },
  { id: 'leaflet', x: 71, y: 51, label: 'Leaflets' },
  { id: 'leaf-margin', x: 90, y: 46, label: 'Leaf edge' },
  { id: 'preflower-site', x: 54, y: 39, label: 'Preflower site' },
  { id: 'nodes-branching', x: 49, y: 55, label: 'Node' },
  { id: 'internode', x: 50, y: 47, label: 'Internode' },
  { id: 'stem-vascular', x: 50, y: 64, label: 'Stem' },
  { id: 'root-crown', x: 50, y: 71, label: 'Root crown' },
  { id: 'root-system', x: 49, y: 82, label: 'Root system' },
  { id: 'lateral-root', x: 63, y: 79, label: 'Side roots' },
  { id: 'fine-roots', x: 34, y: 87, label: 'Fine roots' },
  { id: 'root-tip', x: 49, y: 97, label: 'Root tips' },
].map(Object.freeze));
export { PLATE_REGIONS, WIRE_MAP_MODES };

const SVG_NS = 'http://www.w3.org/2000/svg';

export function mountPlateExplorer(host, { loadJSON, evidenceIdFor = (x) => x, context = null, basePath = '/atlas/assets/' } = {}) {
  const doc = host.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  host.replaceChildren();
  const stage = el('div', 'plate-stage');
  const panel = el('section', 'plate-panel');
  panel.setAttribute('aria-live', 'polite');
  panel.setAttribute('aria-label', 'Plant part details');
  host.append(stage, panel);
  let data = null; let lastRegion = null; let selected = null; let mode = 'wire';
  const params = new URLSearchParams(doc.location?.search ?? '');
  if (isMode(params.get('atlasMode'))) mode = params.get('atlasMode');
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
      manifest: man, content, systems: sys.systems ?? [], evidenceIdFor, context: context?.get ? context.get() : context };
    const fig = el('figure', 'plate-figure');
    const modeBar = el('div', 'plate-mode-bar');
    modeBar.setAttribute('role', 'group');
    modeBar.setAttribute('aria-label', 'Plant view mode');
    const modeNote = el('p', 'plate-mode-note');
    modeNote.setAttribute('aria-live', 'polite');
    const modeBtns = WIRE_MAP_MODES.map((m) => {
      const b = el('button', 'plate-mode-btn', m.label);
      b.type = 'button'; b.dataset.mode = m.id;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => setMode(m.id));
      modeBar.appendChild(b);
      return b;
    });
    const img = el('img', 'plate-img');
    img.alt = 'Flowering cannabis illustration with exposed roots';
    img.width = 1024; img.height = 1536; img.decoding = 'async';
    img.fetchPriority = 'high'; img.loading = 'eager';
    img.style.backgroundColor = '#000';
    img.addEventListener('error', () => {
      img.src = '/wp-content/uploads/2026/12/specimen.png';
    }, { once: true });
    img.src = '/atlas/specimen/specimen.png';
    const wrap = el('div', 'plate-wrap');
    wrap.dataset.mode = mode;
    wrap.appendChild(img);
    // Wire-map overlay: one polygon per region, small regions painted last
    // so they win clicks where outlines overlap.
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'plate-wiremap');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'Clickable wire-map regions of the plant');
    const status = el('p', 'plate-region-status', 'Click a region of the plant.');
    host._plateStatus = status;
    status.setAttribute('aria-live', 'polite');
    for (const r of PLATE_REGIONS) {
      const poly = doc.createElementNS(SVG_NS, 'polygon');
      poly.setAttribute('class', `plate-region plate-region--${r.group} plate-region--${r.layer}`);
      poly.setAttribute('points', polygonPoints(r));
      poly.setAttribute('vector-effect', 'non-scaling-stroke');
      poly.dataset.structure = r.id;
      poly.dataset.layer = r.layer;
      poly.setAttribute('tabindex', '0');
      poly.setAttribute('role', 'button');
      poly.setAttribute('aria-label', `Learn about ${r.label}`);
      poly.setAttribute('aria-expanded', 'false');
      poly.setAttribute('aria-pressed', 'false');
      const title = doc.createElementNS(SVG_NS, 'title');
      title.textContent = r.label;
      poly.appendChild(title);
      const c = regionCentroid(r);
      const text = doc.createElementNS(SVG_NS, 'text');
      text.setAttribute('class', `plate-region-label plate-region-label--${r.layer}`);
      text.setAttribute('x', String(c.x));
      text.setAttribute('y', String(c.y));
      text.setAttribute('text-anchor', 'middle');
      text.textContent = r.label;
      const activate = () => select(r.id, poly);
      poly.addEventListener('click', activate);
      poly.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); return; }
        // Arrow keys cycle the visible regions (hidden internal regions
        // are skipped); Home/End jump to the first/last visible region.
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step === undefined && e.key !== 'Home' && e.key !== 'End') return;
        e.preventDefault();
        const visible = [...svg.querySelectorAll('.plate-region:not(.is-hidden-region)')];
        if (!visible.length) return;
        const i = visible.indexOf(poly);
        const next = e.key === 'Home' ? visible[0]
          : e.key === 'End' ? visible[visible.length - 1]
          : visible[((i + step) % visible.length + visible.length) % visible.length];
        next.focus();
      });
      const announce = () => { status.textContent = r.label; };
      poly.addEventListener('pointerenter', announce);
      poly.addEventListener('focus', announce);
      svg.append(poly, text);
    }
    wrap.appendChild(svg);
    fig.append(modeBar, modeNote, wrap, status);
    const cap = el('figcaption', 'plate-caption',
      'Region outlines are teaching guides traced over the plant, not exact boundaries. Photorealistic generated imagery, not a photograph; sizes are illustrative. Microscopic parts (trichome head and stalk) open from Related parts and picture pop-ups.');
    fig.appendChild(cap);
    const compare = el('a', 'plate-related-btn', 'Compare flower types');
    compare.href = '/plant-atlas-video/#flower-types';
    fig.appendChild(compare);
    stage.appendChild(fig);
    function setMode(next) {
      mode = next;
      wrap.dataset.mode = mode;
      for (const b of modeBtns) {
        const on = b.dataset.mode === mode;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      modeNote.textContent = WIRE_MAP_MODES.find((m) => m.id === mode)?.note ?? '';
      for (const poly of svg.querySelectorAll('.plate-region')) {
        const internal = poly.dataset.layer === 'internal';
        const clickable = !internal || mode !== 'wire';
        poly.classList.toggle('is-hidden-region', !clickable);
        poly.setAttribute('tabindex', clickable ? '0' : '-1');
        poly.setAttribute('aria-hidden', clickable ? 'false' : 'true');
        const r = PLATE_REGIONS.find((x) => x.id === poly.dataset.structure);
        const label = poly.nextElementSibling;
        const t = mode === 'exploded' ? `translate(${r.explode.dx} ${r.explode.dy})` : '';
        poly.setAttribute('transform', t);
        if (label?.classList?.contains('plate-region-label')) label.setAttribute('transform', t);
      }
    }
    host._setPlateMode = setMode;
    setMode(mode);
    showIntro();
    const startPart = params.get('atlasPart');
    const focusPart = startPart ?? params.get('focus');
    if (focusPart?.startsWith('topic:')) showTopic(focusPart.slice(6));
    else if (focusPart && data.hotspots.some((h) => h.id === focusPart)) select(focusPart);
    return data;
  })();
  function journeyButton(id) {
    const b = el('button', 'plate-related-btn', id ? 'Explore close-ups & lessons →' : 'Open guided tour · Roots to flowers →');
    b.type = 'button';
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const { openJourney } = await import('./atlas-journey-v1.mjs');
        if (b.isConnected) openJourney(doc, id);
      } catch {
        b.textContent = 'Lessons unavailable · Retry';
      } finally { b.disabled = false; }
    });
    return b;
  }
  function showIntro() {
    const picker = el('select', 'plate-part-picker');
    picker.setAttribute('aria-label', 'Find a plant part');
    const first = el('option', null, 'Find a part…'); first.value = '';
    picker.appendChild(first);
    const partGroup = el('optgroup'); partGroup.label = 'Plant parts';
    for (const h of [...(data?.hotspots ?? [])].sort((a, b) => a.label.localeCompare(b.label))) {
      const o = el('option', null, h.label); o.value = h.id; partGroup.appendChild(o);
    }
    picker.appendChild(partGroup);
    // Topics with no clickable region of their own, comparisons,
    // disorders, maturity, and all 16 plant systems.
    const topicGroup = el('optgroup'); topicGroup.label = 'Topics & comparisons';
    for (const t of EXTRA_TOPICS) {
      const o = el('option', null, t.label); o.value = `topic:${t.id}`; topicGroup.appendChild(o);
    }
    picker.appendChild(topicGroup);
    const systemGroup = el('optgroup'); systemGroup.label = 'Plant systems';
    for (const sys of data?.systems ?? []) {
      const o = el('option', null, sys.title); o.value = `topic:system:${sys.id}`; systemGroup.appendChild(o);
    }
    picker.appendChild(systemGroup);
    picker.addEventListener('change', () => {
      if (!picker.value) return;
      if (picker.value.startsWith('topic:')) showTopic(picker.value.slice(6));
      else select(picker.value);
    });
    panel.replaceChildren(
      el('h3', null, 'Click the plant'), journeyButton(), picker,
      el('p', null, 'Click any outlined region — flower, leaf, stem, node or roots — and this panel expands with its terminology, location, development, function, common identification mistakes, evidence and sources. Switch to Transparent or Internal to click inside parts like the xylem and phloem. Every picture pop-up opens its topics — concepts, growth stage, sex, plant type and plant systems — with more pictures to explore. The picker also opens male flower & pollen, seed & germination, stipules, side-by-side comparisons, disorders and maturity signs.'));
  }
  async function select(id, region = null) {
    await ready;
    if (!data) return null;
    if (context?.get) data.context = context.get();
    const m = buildPanelModel(id, data);
    if (!m) return null;
    selected = id;
    try { const u = new URL(doc.location.href); u.searchParams.set('atlasPart', id);
      doc.defaultView?.history?.replaceState(null, '', u); } catch {}
    lastRegion = region ?? host.querySelector(`.plate-region[data-structure="${id}"]`);
    for (const p of host.querySelectorAll('.plate-region')) {
      const on = p.dataset.structure === id;
      p.classList.toggle('is-selected', on);
      p.setAttribute('aria-expanded', on ? 'true' : 'false');
      p.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) p.setAttribute('aria-current', 'true'); else p.removeAttribute('aria-current');
      p.nextElementSibling?.classList?.toggle('is-selected', on);
    }
    if (host._plateStatus) host._plateStatus.textContent = `Selected: ${m.label ?? m.title}`;
    panel.replaceChildren();
    const close = el('button', 'plate-panel-close', '× Close');
    close.type = 'button'; close.setAttribute('aria-label', 'Close part details');
    close.addEventListener('click', closePanel);
    panel.append(close, el('h3', null, m.title), el('p', 'plate-panel-def', m.definition ?? ''));
    panel.append(journeyButton(id));
    panel.append(el('p', 'plate-panel-note', m.stageNote));
    panel.appendChild(renderStructureGallery(doc, {
      manifest: data.manifest, content: data.content, structureId: id, label: m.label, basePath,
      // Every topic expands here, region or not (microscopic parts have
      // no surface region but still have a full panel).
      onTopic: (topicId) => select(topicId),
      explore: { related: m.related, systems: data.systems, evidenceById: data.evidenceById, lesson: m.route ? { href: m.route, label: `Open the full ${m.label} lesson →` } : null },
      topicLabel: (topicId) => data.hotspots.find((h) => h.id === topicId)?.label ?? structureInfo(topicId)?.title ?? topicId,
    }));
    panel.append(...renderScienceSections(doc, m));
    if (m.related.length) {
      panel.append(el('h4', null, 'Related parts'));
      const row = el('div', 'plate-related');
      for (const rel of m.related) {
        const b = el('button', 'plate-related-btn', rel.label);
        b.type = 'button'; b.dataset.structure = rel.id;
        b.addEventListener('click', () => {
          // Related parts without a surface region still expand here, so
          // microscopic structures are one click away, not a dead end.
          select(rel.id);
        });
        row.appendChild(b);
      }
      panel.appendChild(row);
    }
    if (m.route) {
      const a = el('a', 'plate-lesson', `Open the full ${m.label} lesson →`);
      a.href = m.route; panel.appendChild(a);
    }
    const reduced = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    panel.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    return m;
  }
  // Topic panel (orphan topics, comparisons, disorders, maturity, and
  // the 16 systems): same view as the picture pop-up, in the panel.
  async function showTopic(key) {
    await ready;
    if (!data) return null;
    const topic = key.startsWith('system:')
      ? systemTopic((data.systems ?? []).find((x) => x.id === key.slice(7)))
      : extraTopicById(key, data.systems ?? []);
    if (!topic) return null;
    selected = `topic:${key}`;
    try { const u = new URL(doc.location.href); u.searchParams.set('atlasPart', `topic:${key}`);
      doc.defaultView?.history?.replaceState(null, '', u); } catch {}
    if (host._plateStatus) host._plateStatus.textContent = `Selected: ${topic.label}`;
    panel.replaceChildren();
    const close = el('button', 'plate-panel-close', '× Close');
    close.type = 'button'; close.setAttribute('aria-label', 'Close topic details');
    close.addEventListener('click', closePanel);
    panel.append(close);
    panel.append(...buildTopicView(doc, { manifest: data.manifest, content: data.content, topic,
      systems: data.systems ?? [], evidenceById: data.evidenceById, basePath,
      onStructure: (id) => select(id),
      onTopic: (t) => showTopic(t.kind === 'system' ? `system:${t.id}` : t.id),
      topicLabel: (id) => data.hotspots.find((h) => h.id === id)?.label ?? structureInfo(id)?.title ?? id }));
    const reduced = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    panel.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    return topic;
  }
  function closePanel() {
    selected = null;
    for (const p of host.querySelectorAll('.plate-region')) {
      p.classList.remove('is-selected');
      p.setAttribute('aria-expanded', 'false');
      p.setAttribute('aria-pressed', 'false');
      p.removeAttribute('aria-current');
      p.nextElementSibling?.classList?.remove('is-selected');
    }
    showIntro(); lastRegion?.focus?.();
  }
  const onKey = (e) => { if (e.key === 'Escape' && selected && !doc.querySelector('dialog[open]')) closePanel(); };
  window.addEventListener('keydown', onKey);
  return { ready, select, showTopic, closePanel, setMode: (m) => host._setPlateMode?.(m), dispose: () => window.removeEventListener('keydown', onKey) };
}

// Plate / 3D toggle: one clear choice, 44px, aria-pressed.
export function mountViewToggle(toggleHost, plateHost, viewport, { initialPlate = true } = {}) {
  const doc = toggleHost.ownerDocument;
  const mk = (label, pressed) => {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = 'atlas-view-btn'; b.textContent = label;
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    return b;
  };
  const plateBtn = mk('Plate view', true);
  const d3Btn = mk('3D view', false);
  toggleHost.replaceChildren(plateBtn, d3Btn);
  const set = (plate) => {
    plateHost.hidden = !plate;
    if (viewport) viewport.hidden = plate;
    plateBtn.setAttribute('aria-pressed', plate ? 'true' : 'false');
    d3Btn.setAttribute('aria-pressed', plate ? 'false' : 'true');
    if (!plate) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    plateBtn.classList.toggle('is-on', plate);
    d3Btn.classList.toggle('is-on', !plate);
  };
  plateBtn.addEventListener('click', () => set(true));
  d3Btn.addEventListener('click', () => set(false));
  set(initialPlate);
  if (!initialPlate) window.dispatchEvent(new Event('resize'));
  return { set };
}
export { RELATED_STRUCTURES, structureInfo };
