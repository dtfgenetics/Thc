// atlas-visual-assets-v1.mjs — visual slot loader. Refuses unapproved/disabled slots.
// Plates ship as .webp.b64 text payloads (binary cannot be snapshot-pushed);
// runtime tries the materialized WebP first, falls back to decoding the payload.
export const VISUAL_BASE_PATH = './assets/';
// Honest medium label for captions: simulated micrographs are generated
// imagery in a microscopy style, never authentic/calibrated microscopy.
export function mediumHonestyLabel(slot) {
  const medium = slot?.medium ?? 'generated imagery';
  if (String(medium).includes('simulated')) {
    return 'simulated micrograph (generated imagery, not authentic microscopy)';
  }
  return String(medium).replace(/-/g, ' ');
}
export function getApprovedVisuals(manifest, structureId = null) {
  return (manifest?.slots ?? []).filter((s) => {
    if (s.approvalStatus !== 'approved' || s.enabled !== true || !s.fileName) return false;
    if (!structureId) return true;
    return Array.isArray(s.structureIds) && s.structureIds.includes(structureId);
  });
}
export function getApprovedVisualsByTag(manifest, tag, value) {
  return getApprovedVisuals(manifest).filter((s) => {
    const v = s.tags?.[tag];
    return Array.isArray(v) ? v.includes(value) : v === value;
  });
}
export function plateHrefForStructure(manifest, structureId) {
  const [slot] = getApprovedVisuals(manifest, structureId);
  return slot ? `#plate-${slot.slotId.toLowerCase()}` : null;
}
async function decodePayload(url, fetchFn) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`payload ${res.status}`);
  const b64 = (await res.text()).trim();
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const type = url.endsWith('.webp.b64') ? 'image/webp' : url.endsWith('.png.b64') ? 'image/png' : 'application/octet-stream';
  return URL.createObjectURL(new Blob([bytes], { type }));
}
export function renderVisualSlotCard(slot, doc = globalThis.document, content = null, basePath = VISUAL_BASE_PATH, { eager = false } = {}) {
  if (!slot || slot.approvalStatus !== 'approved' || slot.enabled !== true) return null;
  const fig = doc.createElement('figure');
  fig.className = 'atlas-visual-slot atlas-media-card';
  fig.dataset.slotId = slot.slotId;
  fig.id = `plate-${slot.slotId.toLowerCase()}`;
  const img = doc.createElement('img');
  img.alt = slot.alt ?? '';
  if (slot.widthPx) img.width = slot.widthPx;
  if (slot.heightPx) img.height = slot.heightPx;
  img.loading = eager ? 'eager' : 'lazy'; img.decoding = 'async';
  if (slot.payloadFile && typeof fetch === 'function') {
    // Listener before src: a fast/cached 404 must not race past it, or the
    // .webp.b64 payload fallback never runs and the plate is broken.
    img.addEventListener('error', () => {
      decodePayload(`${basePath}${slot.payloadFile}`, fetch)
        .then((u) => { img.src = u; })
        .catch(() => { fig.classList.add('atlas-visual-slot--missing'); });
    }, { once: true });
  }
  img.src = `${basePath}${slot.fileName}`;
  fig.appendChild(img);
  if (slot.scaleOverlay) {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', slot.scaleOverlay.label ?? 'Scale bar (overlay, not to scale with inset)');
    svg.setAttribute('viewBox', '0 0 100 10');
    svg.setAttribute('class', 'atlas-scale-overlay');
    const line = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '0'); line.setAttribute('x2', '100');
    line.setAttribute('y1', '5'); line.setAttribute('y2', '5');
    line.setAttribute('stroke', 'currentColor');
    svg.appendChild(line);
    fig.appendChild(svg);
  }
  const cap = doc.createElement('figcaption');
  const tier = (content?.tier ?? slot.evidenceTier ?? 'supported_representation').replace(/_/g, ' ');
  const title = doc.createElement('strong'); title.textContent = slot.title ?? slot.slotId;
  cap.appendChild(title);
  if (content?.copy) { const p = doc.createElement('span'); p.textContent = content.copy; cap.appendChild(p); }
  if (content?.labels?.length) {
    const ul = doc.createElement('ul'); ul.className = 'atlas-plate-labels';
    ul.setAttribute('aria-label', 'Parts shown in this plate');
    for (const label of content.labels) { const li = doc.createElement('li'); li.textContent = label; ul.appendChild(li); }
    cap.appendChild(ul);
  }
  if (content?.limits) { const s = doc.createElement('small'); s.textContent = `Limits: ${content.limits}`; cap.appendChild(s); }
  const meta = doc.createElement('small');
  meta.textContent = `${slot.slotId} · ${tier} · ${mediumHonestyLabel(slot)} · not a photograph · not calibrated microscopy · no scale claimed · Approved visual (Donald, ${slot.approvedAt ?? '2026-12-25'}) · DTF Genetics / THC — Teaching Healthy Cultivation`;
  cap.appendChild(meta);
  fig.appendChild(cap);
  return fig;
}
export async function mountPlateGallery(host, { basePath = VISUAL_BASE_PATH, dataPath = './data/', fetchFn = fetch } = {}) {
  const [manifest, content] = await Promise.all([
    fetchFn(`${basePath}atlas-visual-manifest-v1.json`).then((r) => r.json()),
    fetchFn(`${dataPath}atlas-plate-content-v1.json`).then((r) => r.json()).catch(() => ({ plates: {} })),
  ]);
  const slots = getApprovedVisuals(manifest);
  for (const slot of slots) {
    const card = renderVisualSlotCard(slot, host.ownerDocument, content.plates?.[slot.slotId], basePath);
    if (card) host.appendChild(card);
  }
  host.dataset.plateCount = String(slots.length);
  return slots;
}
export default getApprovedVisuals;
