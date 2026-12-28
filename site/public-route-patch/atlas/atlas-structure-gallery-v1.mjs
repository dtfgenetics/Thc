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
  return getApprovedVisualsByTag(manifest, topic.tag, topic.id);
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
    if (slotTopics.length || explore?.related?.length || explore?.lesson) {
      exploreRow.append(el('span', 'atlas-gallery-topics-label', 'Explore further:'));
      for (const t of slotTopics) {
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
    const pics = picturesForTopic(manifest, topic);
    const parts = [closeBtn(), backBtn(), el('h3', 'atlas-gallery-topic-title', topic.label)].filter(Boolean);
    if (topic.copy) parts.push(el('p', 'atlas-gallery-topic-copy', topic.copy));
    if (topic.structures?.length && onTopic) {
      const row = el('div', 'atlas-gallery-topics');
      row.append(el('span', 'atlas-gallery-topics-label', 'Parts in this topic:'));
      for (const id of topic.structures) {
        const b = chip(topicLabel(id), () => { dialog.close(); onTopic(id); });
        b.dataset.structure = id; row.appendChild(b);
      }
      parts.push(row);
    }
    parts.push(el('h4', 'atlas-gallery-heading',
      pics.length ? `Pictures for this topic (${pics.length})` : 'Pictures for this topic'));
    if (!pics.length) {
      parts.push(el('p', 'atlas-gallery-empty', 'No approved picture is tagged with this topic yet.'));
    } else {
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
        b.addEventListener('click', () => fillPicture(slot));
        grid.appendChild(b);
      }
      parts.push(grid);
    }
    dialog.replaceChildren(...parts);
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
