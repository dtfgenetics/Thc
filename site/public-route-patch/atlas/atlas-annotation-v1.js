// Plant Atlas annotation engine: the ONE marker system. It replaces the
// gold-ring sprites (same gold ring look, plus an evidence-tier dot) with
// real DOM buttons: >=44px hit area, keyboard focusable, popover with
// focus trap, behind-camera culling, translate3d positioning from a
// scratch vector. THREE is passed in; pure helpers are Node-testable.
import { TIER_COLORS, TIER_LABELS, evidenceIdForHotspot } from './atlas-specimen-controller-v1.js';

export const tierBadge = (entry) => ({
  label: TIER_LABELS[entry?.evidenceTier] || 'Illustrative',
  color: TIER_COLORS[entry?.evidenceTier] || TIER_COLORS.illustrative_approximation,
  reviewStatus: entry?.reviewStatus || 'unreviewed',
});

// NDC -> CSS pixels, or null when behind the camera / outside the frustum.
export function ndcToScreen(ndc, width, height) {
  if (!ndc || ndc.z < -1 || ndc.z > 1) return null;
  return { x: (ndc.x * 0.5 + 0.5) * width, y: (-ndc.y * 0.5 + 0.5) * height };
}

const escapeHTML = (value) => String(value ?? '')
  .replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function createAnnotationEngine(THREE, {
  host, camera, evidenceById = new Map(), onSelect = () => {}, requestRender = () => {}, plateLinks = new Map(),
} = {}) {
  const layer = document.createElement('div');
  layer.className = 'atlas-annotation-layer';
  layer.dataset.atlasAnnotations = '';
  layer.setAttribute('role', 'region');
  layer.setAttribute('aria-label', 'Plant structure annotations');
  host.appendChild(layer);
  const popover = document.createElement('div');
  popover.className = 'atlas-annotation-popover';
  popover.hidden = true;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-modal', 'false');
  popover.setAttribute('aria-live', 'polite');
  popover.setAttribute('aria-labelledby', 'atlas-annotation-title');
  host.appendChild(popover);
  const scratch = new THREE.Vector3();
  let items = [];
  let openId = null;
  let lastFocused = null;
  let specimenState = { stage: 'flowering', mode: 'whole', activeStructureId: null };

  const closePopover = (restoreFocus = true) => {
    popover.hidden = true;
    openId = null;
    for (const item of items) item.button.setAttribute('aria-expanded', 'false');
    if (restoreFocus && lastFocused?.focus) lastFocused.focus();
  };

  const openPopover = (item) => {
    const entry = evidenceById.get(evidenceIdForHotspot(item.structureId));
    const badge = tierBadge(entry);
    openId = item.structureId;
    lastFocused = item.button;
    for (const other of items) other.button.setAttribute('aria-expanded', String(other === item));
    const citations = (entry?.sources || []).map((s) => `<li>${escapeHTML(s.citation)}</li>`).join('');
    const media = (entry?.microscopyMedia || []).map((m) =>
      `<li><a href="${escapeHTML(m.url || m)}">${escapeHTML(m.label || 'Microscopy media')}</a></li>`).join('');
    popover.innerHTML = `
      <button type="button" class="atlas-annotation-close" aria-label="Close annotation">×</button>
      <strong id="atlas-annotation-title">${escapeHTML(entry?.displayName || item.label || item.structureId)}</strong>
      <p><span class="atlas-tier-badge" style="--tier:${badge.color}">${badge.label}</span>
      <span class="atlas-review-status">${escapeHTML(badge.reviewStatus)}</span></p>
      <p>${escapeHTML(entry?.notes || '')}</p>
      ${citations ? `<ul class="atlas-citations">${citations}</ul>` : ''}
      ${media ? `<ul class="atlas-media">${media}</ul>` : '<p class="atlas-media-empty">No microscopy media yet.</p>'}
      ${plateLinks.get(item.structureId) ? `<p><a class="atlas-annotation-plate" href="${escapeHTML(plateLinks.get(item.structureId))}">See reference plate</a></p>` : ''}
      <button type="button" class="atlas-annotation-isolate">Isolate this part</button>`;
    popover.hidden = false;
    popover.querySelector('.atlas-annotation-close')?.addEventListener('click', () => closePopover());
    popover.querySelector('.atlas-annotation-isolate')?.addEventListener('click', () => {
      onSelect(item.structureId, { mode: 'isolated' });
      closePopover(false);
    });
    popover.querySelector('.atlas-annotation-close')?.focus();
    requestRender();
  };

  const popoverKeydown = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); closePopover(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...popover.querySelectorAll('button, a[href]')].filter((el) => !el.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  popover.addEventListener('keydown', popoverKeydown);

  return {
    get count() { return items.length; },
    get openId() { return openId; },
    setAnnotations(list) {
      layer.replaceChildren();
      items = list.map((item) => {
        const entry = evidenceById.get(evidenceIdForHotspot(item.structureId));
        const badge = tierBadge(entry);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'atlas-annotation-marker';
        button.dataset.structureId = item.structureId;
        button.style.setProperty('--tier', badge.color);
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-haspopup', 'dialog');
        button.style.touchAction = 'manipulation';
        button.setAttribute('aria-label', `${item.label || entry?.displayName || item.structureId} annotation pin — evidence ${badge.label}, review ${badge.reviewStatus}. Activate to open details.`);
        button.innerHTML = '<span class="atlas-annotation-ring" aria-hidden="true"></span><span class="atlas-annotation-dot" aria-hidden="true"></span>';
        button.addEventListener('click', () => openPopover(record));
        layer.appendChild(button);
        const record = {
          ...item,
          button,
          anchor: item.anchor?.clone ? item.anchor.clone() : new THREE.Vector3(...(item.anchor || [0, 0, 0])),
          localOffset: item.localOffset || [0, 0, 0],
        };
        return record;
      });
      this.syncWithSpecimenState(specimenState);
      requestRender();
    },
    syncWithSpecimenState(state) {
      specimenState = { ...specimenState, ...state };
      for (const item of items) {
        const entry = evidenceById.get(evidenceIdForHotspot(item.structureId));
        const stageOk = !entry || entry.stageAvailability.includes(specimenState.stage);
        const modeOk = specimenState.mode !== 'isolated'
          || !specimenState.activeStructureId
          || item.structureId === specimenState.activeStructureId;
        item.visible = stageOk && modeOk;
        item.button.hidden = !item.visible;
        item.button.classList.toggle('is-active', item.structureId === specimenState.activeStructureId);
      }
      if (openId && !items.find((item) => item.structureId === openId)?.visible) closePopover(false);
    },
    update() {
      const rect = host.getBoundingClientRect();
      for (const item of items) {
        if (!item.visible) continue;
        scratch.copy(item.anchor).add(new THREE.Vector3(...item.localOffset));
        const view = scratch.clone().applyMatrix4(camera.matrixWorldInverse);
        if (view.z > -0.01) { item.button.style.opacity = '0'; item.button.style.pointerEvents = 'none'; continue; }
        scratch.project(camera);
        const point = ndcToScreen(scratch, rect.width, rect.height);
        if (!point) { item.button.style.opacity = '0'; item.button.style.pointerEvents = 'none'; continue; }
        item.button.style.opacity = '';
        item.button.style.pointerEvents = '';
        item.button.style.transform = `translate3d(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
    },
    close: () => closePopover(false),
    dispose() {
      popover.removeEventListener('keydown', popoverKeydown);
      layer.remove();
      popover.remove();
      items = [];
    },
  };
}
