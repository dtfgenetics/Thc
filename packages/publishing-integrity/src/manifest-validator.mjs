export class MalformedManifestError extends Error {
  constructor(message) { super(message); this.name = 'MalformedManifestError'; }
}
export class InvalidRevisionError extends Error {
  constructor(value) { super('Invalid manifest revision: '+String(value)); this.name = 'InvalidRevisionError'; }
}
export function validateRevision(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new InvalidRevisionError(value);
  return value;
}
function record(value) {
  return value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function timestamp(value) {
  if (typeof value !== 'string') return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}
function requireValid(condition, message) {
  if (!condition) throw new MalformedManifestError(message);
}
export function validateManifest(manifest) {
  requireValid(record(manifest), 'Manifest must be a record');
  requireValid(manifest.version === 1, 'Unsupported manifest version');
  requireValid(timestamp(manifest.updatedAt), 'Invalid updatedAt timestamp');
  requireValid(record(manifest.entries), 'Entries must be a record');
  for (const [route, entry] of Object.entries(manifest.entries)) {
    requireValid(route.startsWith('/') && !/[\x00-\x1f\x7f]/.test(route), 'Invalid route');
    requireValid(record(entry) && entry.route === route, 'Entry route mismatch: '+route);
    requireValid(typeof entry.hash === 'string' && /^[a-f0-9]{64}$/.test(entry.hash), 'Invalid hash: '+route);
    requireValid(Number.isSafeInteger(entry.size) && entry.size >= 0, 'Invalid size: '+route);
    requireValid(timestamp(entry.publishedAt), 'Invalid publishedAt: '+route);
  }
  return manifest;
}
export function parseManifestEnvelope(raw) {
  let value;
  try { value = JSON.parse(raw); } catch { throw new MalformedManifestError('Invalid manifest JSON'); }
  requireValid(record(value), 'Manifest file must contain a record');
  if (Object.hasOwn(value,'revision') || Object.hasOwn(value,'manifest')) {
    validateRevision(value.revision);
    return {revision:value.revision, manifest:validateManifest(value.manifest)};
  }
  return {revision:0, manifest:validateManifest(value)};
}
