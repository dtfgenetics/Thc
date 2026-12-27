// Clickable plate explorer: Donald's approved whole-plant plate (glass tank,
// roots exposed) as the accurate visual. Tap a marker -> the learning panel
// expands beside the plate (desktop) or below it (mobile) with definition,
// function, quick fact, related parts, picture and lesson link, reusing
// buildPanelModel so plate and 3D teach the same content. The plate is
// photorealistic generated imagery, not a photograph; markers are regions
// on the image, and microscopic parts say so in their panel copy.
import { buildPanelModel, RELATED_STRUCTURES } from './atlas-learning-panel-v1.mjs';
import { getApprovedVisuals } from './atlas-visual-assets-v1.mjs';
import { renderStructureGallery } from './atlas-structure-gallery-v1.mjs';
import { structureInfo } from './atlas-structure-info-v1.mjs';

export const PLATE_SLOT_ID = 'ATLAS-REF-005';
// Marker positions measured on the glass plate, percent of image w/h.
export const PLATE_HOTSPOTS = Object.freeze([
  { id: 'flower-anatomy', x: 51, y: 11, label: 'Top flower (cola)' },
  { id: 'stigma', x: 45, y: 7, label: 'Stigmas' },
  { id: 'trichomes-resin', x: 57, y: 16, label: 'Resin glands' },
  { id: 'bract', x: 48, y: 20, label: 'Bracts' },
  { id: 'sugar-leaf', x: 63, y: 25, label: 'Sugar leaf' },
  { id: 'pistillate-flower', x: 68, y: 30, label: 'Side flower' },
  { id: 'leaf-module', x: 24, y: 43, label: 'Fan leaf' },
  { id: 'petiole', x: 34, y: 38, label: 'Leaf stalk' },
  { id: 'leaflet', x: 74, y: 54, label: 'Leaflets' },
  { id: 'leaf-margin', x: 88, y: 58, label: 'Leaf edge' },
  { id: 'preflower-site', x: 57, y: 46, label: 'Preflower site' },
  { id: 'nodes-branching', x: 51, y: 55, label: 'Node' },
  { id: 'internode', x: 51, y: 49, label: 'Internode' },
  { id: 'stem-vascular', x: 51, y: 62, label: 'Stem' },
  { id: 'root-crown', x: 51, y: 71, label: 'Root crown' },
  { id: 'root-system', x: 51, y: 82, label: 'Root system' },
  { id: 'lateral-root', x: 64, y: 80, label: 'Side roots' },
  { id: 'fine-roots', x: 34, y: 88, label: 'Fine roots' },
  { id: 'root-tip', x: 47, y: 94, label: 'Root tips' },
].map(Object.freeze));

export function mountPlateExplorer(host, { loadJSON, evidenceIdFor = (x) => x, context = null, basePath = '/atlas/assets/' } = {}) {
  const doc = host.ownerDocument;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  host.replaceChildren();
  const stage = el('div', 'plate-stage');
  const panel = el('section', 'plate-panel');
  panel.setAttribute('aria-live', 'polite');
  panel.setAttribute('aria-label', 'Plant part details');
  host.append(stage, panel);
  let data = null; let lastPin = null; let selected = null;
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
      manifest: man, content, evidenceIdFor, context: context?.get ? context.get() : context };
    const slot = getApprovedVisuals(man).find((s) => s.slotId === PLATE_SLOT_ID);
    if (!slot) { stage.append(el('p', 'plate-missing', 'The clickable plate could not load. Use the 3D view and anatomy buttons instead.')); return data; }
    const fig = el('figure', 'plate-figure');
    const img = el('img', 'plate-img');
    img.alt = slot.alt; img.width = slot.widthPx; img.height = slot.heightPx; img.decoding = 'async';
    img.addEventListener('error', () => {
      fetch(`${basePath}${slot.payloadFile}`).then((r) => r.text()).then((b64) => {
        const bin = atob(b64.trim()); const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        img.src = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
      }).catch(() => fig.classList.add('plate-figure--missing'));
    }, { once: true });
    img.src = `${basePath}${slot.fileName}`;
    const wrap = el('div', 'plate-wrap');
    wrap.appendChild(img);
    fig.appendChild(wrap);
    for (const h of PLATE_HOTSPOTS) {
      const b = el('button', 'plate-pin');
      b.type = 'button'; b.dataset.structure = h.id;
      b.style.left = `${h.x}%`; b.style.top = `${h.y}%`;
      b.setAttribute('aria-label', `Learn about ${h.label}`);
      b.setAttribute('aria-expanded', 'false');
      b.append(el('span', 'plate-pin-dot'));
      b.addEventListener('click', () => select(h.id, b));
      wrap.appendChild(b);
    }
    const cap = el('figcaption', 'plate-caption',
      'Tap a marker to learn about that part. Photorealistic generated imagery, not a photograph; sizes are illustrative.');
    fig.appendChild(cap);
    stage.appendChild(fig);
    showIntro();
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
    panel.replaceChildren(
      el('h3', null, 'Click the plant'), journeyButton(),
      el('p', null, 'Tap any marker — flower, leaf, stem, node or roots — and this panel expands with what that part is, what it does, when you see it, and where to learn more.'));
  }
  async function select(id, pin = null) {
    await ready;
    if (!data) return null;
    if (context?.get) data.context = context.get();
    const m = buildPanelModel(id, data);
    if (!m) return null;
    selected = id; lastPin = pin ?? host.querySelector(`.plate-pin[data-structure="${id}"]`);
    for (const p of host.querySelectorAll('.plate-pin')) {
      const on = p.dataset.structure === id;
      p.classList.toggle('is-selected', on);
      p.setAttribute('aria-expanded', on ? 'true' : 'false');
    }
    panel.replaceChildren();
    const close = el('button', 'plate-panel-close', '× Close');
    close.type = 'button'; close.setAttribute('aria-label', 'Close part details');
    close.addEventListener('click', closePanel);
    panel.append(close, el('h3', null, m.title), el('p', 'plate-panel-def', m.definition ?? ''));
    panel.append(journeyButton(id));
    panel.append(el('h4', null, 'What it does'), el('p', null, m.function ?? ''));
    if (m.whenYouSeeIt) panel.append(el('h4', null, 'When you see it'), el('p', null, m.whenYouSeeIt));
    panel.append(el('p', 'plate-panel-note', m.stageNote));
    panel.appendChild(renderStructureGallery(doc, {
      manifest: data.manifest, content: data.content, structureId: id, label: m.label, basePath,
    }));
    panel.append(el('h4', null, 'How sure are we?'),
      el('p', null, m.evidenceEmpty
        ? 'No sources have been added for this part yet. Treat this as a plain-words overview.'
        : `${m.tierLabel}. This entry is ${m.reviewLabel}.`));
    if (m.related.length) {
      panel.append(el('h4', null, 'Related parts'));
      const row = el('div', 'plate-related');
      for (const rel of m.related) {
        const b = el('button', 'plate-related-btn', rel.label);
        b.type = 'button'; b.dataset.structure = rel.id;
        b.addEventListener('click', () => {
          if (PLATE_HOTSPOTS.some((h) => h.id === rel.id)) select(rel.id);
          else window.dispatchEvent(new CustomEvent('plant-atlas:focus', { detail: { id: rel.id } }));
        });
        row.appendChild(b);
      }
      panel.appendChild(row);
    }
    if (m.route) {
      const a = el('a', 'plate-lesson', `Open the full ${m.label} lesson →`);
      a.href = m.route; panel.appendChild(a);
    }
    panel.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    return m;
  }
  function closePanel() {
    selected = null;
    for (const p of host.querySelectorAll('.plate-pin')) { p.classList.remove('is-selected'); p.setAttribute('aria-expanded', 'false'); }
    showIntro(); lastPin?.focus?.();
  }
  const onKey = (e) => { if (e.key === 'Escape' && selected && !doc.querySelector('dialog.atlas-tour[open]')) closePanel(); };
  window.addEventListener('keydown', onKey);
  return { ready, select, closePanel, dispose: () => window.removeEventListener('keydown', onKey) };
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

