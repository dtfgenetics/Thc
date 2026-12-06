import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function inspectApprovedVisual(root, asset) {
  const row = asset && typeof asset === 'object' && !Array.isArray(asset) ? asset : {};
  const relative = row.repositoryPath;
  const expected = `site/wordpress/assets/infographics/${row.lessonId}_${String(row.visualOrdinal).padStart(2,'0')}_${row.visualRole}.png`;
  const controlled = /^THC-ENC-\d{3,}$/.test(row.lessonId || '') &&
    Number.isInteger(row.visualOrdinal) && row.visualOrdinal >= 1 && row.visualOrdinal <= 10 &&
    /^[a-z0-9][a-z0-9_-]*$/i.test(row.visualRole || '') && relative === expected;
  let bytes = null;
  let readError = null;
  if (controlled) {
    try {
      const absolute = path.join(fs.realpathSync(root), relative);
      if (!fs.lstatSync(absolute).isFile() || fs.realpathSync(absolute) !== absolute) {
        readError = 'not a regular controlled file (symlink or non-file)';
      } else {
        bytes = fs.readFileSync(absolute);
      }
    } catch (error) {
      readError = error.code === 'ENOENT' ? 'missing approved raster' : 'unreadable approved raster';
    }
  }
  const exists = bytes !== null;
  const digest = exists ? crypto.createHash('sha256').update(bytes).digest('hex') : null;
  const byteCount = exists ? bytes.length : null;
  const pngSignatureValid = exists && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a';
  const integrity = Boolean(exists && /^[a-f0-9]{64}$/.test(row.sha256 || '') && digest === row.sha256 &&
    byteCount === row.bytes && pngSignatureValid);
  return {...row, controlled, exists, digest, byteCount, pngSignatureValid, readError, integrity, approved: Boolean(row.approvedAssetId) &&
    row.assetQaStatus === 'approved' && row.publicationAuthorized === false && integrity};
}

export function approvedVisualInventory(root, assets) {
  const groups = new Map();
  for (const asset of assets) {
    const record = inspectApprovedVisual(root, asset);
    if (!groups.has(record.lessonId)) groups.set(record.lessonId, []);
    groups.get(record.lessonId).push(record);
  }
  return groups;
}

export function uniqueApprovedVisuals(records) {
  return [...new Map(records.filter(asset => asset.approved).map(asset => [asset.repositoryPath, asset])).values()];
}
