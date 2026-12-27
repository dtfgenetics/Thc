// Per-structure close-up gallery: every approved picture that shows the
// selected part, one large view with its own explanation, thumbnails and
// prev/next to move between perspectives. Only manifest slots that are
// approved + enabled are ever shown (getApprovedVisuals); unapproved,
// disabled, superseded-alternate and license-held images cannot enter,
// because they are not approved slots in the manifest.
import { getApprovedVisuals, renderVisualSlotCard } from './atlas-visual-assets-v1.mjs';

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

export function renderStructureGallery(doc, { manifest, content = null, structureId, label = 'this part', basePath = '/atlas/assets/' } = {}) {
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
  let index = 0;
  const thumbBtns = slots.map((slot, i) => {
    const b = el('button', 'atlas-gallery-thumb');
    b.type = 'button';
    b.dataset.slotId = slot.slotId;
    b.setAttribute('aria-label', `Picture ${i + 1} of ${slots.length}: ${slot.title ?? slot.slotId}`);
    b.setAttribute('aria-pressed', 'false');
    const img = el('img');
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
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
    b.addEventListener('click', () => show(i));
    thumbs.appendChild(b);
    return b;
  });
  function show(i) {
    index = ((i % slots.length) + slots.length) % slots.length;
    const slot = slots[index];
    const card = renderVisualSlotCard(slot, doc, content?.plates?.[slot.slotId], basePath, { eager: true });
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
  section.append(stage, nav, thumbs);
  show(0);
  return section;
}
