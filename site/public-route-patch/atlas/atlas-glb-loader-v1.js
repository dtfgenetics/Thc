// Validated GLB loading gates for Plant Atlas.
//
// The specimen is self-made procedural geometry. No external GLB ships, and
// none may load until EVERY gate below passes: manifest enabled, approved
// license + credit, same-origin /atlas/models/*.glb URL, recorded SHA-256
// and byte size within cap, triangle budget declared, and a named human
// reviewer + date. Any failed gate means "disabled" and the procedural
// specimen is used — never a partial or unverified external asset.

export const GLB_GATES = Object.freeze({
  maxBytes: 25 * 1024 * 1024,
  maxTriangles: 600_000,
  urlPattern: /^\/atlas\/models\/[A-Za-z0-9._-]+\.glb$/,
});

export function validateGlbManifest(manifest) {
  const reasons = [];
  const model = manifest?.preferredModel;
  if (!model || typeof model !== 'object') {
    return { ok: false, enabled: false, reasons: ['manifest has no preferredModel entry'] };
  }
  if (model.enabled !== true) reasons.push('preferredModel.enabled is not true (external GLB disabled)');
  if (!model.license || /pending/i.test(model.license)) reasons.push('license is not approved (missing or pending-approved-asset)');
  if (!model.credit) reasons.push('credit/attribution is missing');
  if (!GLB_GATES.urlPattern.test(model.url || '')) reasons.push('url must be a same-origin /atlas/models/*.glb path');
  if (!/^[0-9a-f]{64}$/i.test(model.sha256 || '')) reasons.push('sha256 of the GLB bytes is not recorded');
  if (!Number.isFinite(model.sizeBytes) || model.sizeBytes <= 0 || model.sizeBytes > GLB_GATES.maxBytes) {
    reasons.push(`sizeBytes must be recorded and within the ${GLB_GATES.maxBytes}-byte cap`);
  }
  if (!Number.isFinite(model.triangleCount) || model.triangleCount <= 0 || model.triangleCount > GLB_GATES.maxTriangles) {
    reasons.push(`triangleCount must be recorded and within the ${GLB_GATES.maxTriangles} budget`);
  }
  if (!model.reviewedBy || !/^\d{4}-\d{2}-\d{2}$/.test(model.reviewedAt || '')) {
    reasons.push('human reviewer (reviewedBy) and review date (reviewedAt) are not recorded');
  }
  return { ok: reasons.length === 0, enabled: model.enabled === true, reasons };
}

// GLB container sanity: magic "glTF", version 2, declared length matches.
export function inspectGlbHeader(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (view.length < 12) return { ok: false, reason: 'file too small to be a GLB' };
  const magic = String.fromCharCode(view[0], view[1], view[2], view[3]);
  if (magic !== 'glTF') return { ok: false, reason: `bad GLB magic: ${magic}` };
  const version = view[4] | (view[5] << 8) | (view[6] << 16) | (view[7] << 24);
  if (version !== 2) return { ok: false, reason: `unsupported GLB version: ${version}` };
  const declared = (view[8] | (view[9] << 8) | (view[10] << 16) | (view[11] << 24)) >>> 0;
  if (declared !== view.length) return { ok: false, reason: `GLB length mismatch: header ${declared} vs actual ${view.length}` };
  return { ok: true, version, length: declared };
}

export async function sha256Hex(bytes, subtle = globalThis.crypto?.subtle) {
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Loads and parses a GLB only when every gate passes. Returns
// { status: 'disabled'|'rejected'|'loaded', reasons, gltf? } and never
// throws for a disabled/rejected asset — caller falls back to procedural.
export async function loadValidatedGlb({ manifest, parse, fetchImpl = globalThis.fetch, subtle } = {}) {
  const gate = validateGlbManifest(manifest);
  if (!gate.ok) return { status: 'disabled', reasons: gate.reasons };
  const model = manifest.preferredModel;
  const response = await fetchImpl(model.url);
  if (!response?.ok) return { status: 'rejected', reasons: [`fetch failed: ${response?.status ?? 'no response'}`] };
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== model.sizeBytes) {
    return { status: 'rejected', reasons: [`size mismatch: manifest ${model.sizeBytes} vs actual ${bytes.length}`] };
  }
  const header = inspectGlbHeader(bytes);
  if (!header.ok) return { status: 'rejected', reasons: [header.reason] };
  const digest = await sha256Hex(bytes, subtle);
  if (!digest) return { status: 'rejected', reasons: ['SHA-256 unavailable in this browser; refusing unverified GLB'] };
  if (digest.toLowerCase() !== model.sha256.toLowerCase()) {
    return { status: 'rejected', reasons: ['SHA-256 mismatch against manifest'] };
  }
  const gltf = await parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  if (!gltf?.scene) return { status: 'rejected', reasons: ['GLB did not contain a scene'] };
  return { status: 'loaded', reasons: [], gltf, bytes: bytes.length };
}
