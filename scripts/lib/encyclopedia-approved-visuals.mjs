import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function inspectApprovedVisual(root, asset) {
  const relative = String(asset.repositoryPath || '');
  const expected = `site/wordpress/assets/infographics/${asset.lessonId}_${String(asset.visualOrdinal).padStart(2,'0')}_${asset.visualRole}.png`;
  const controlled = /^THC-ENC-\d{3,}$/.test(asset.lessonId || '') &&
    Number.isInteger(asset.visualOrdinal) && asset.visualOrdinal >= 1 && asset.visualOrdinal <= 10 &&
    /^[a-z0-9][a-z0-9_-]*$/i.test(asset.visualRole || '') && relative === expected;
  const absolute = path.resolve(root, relative);
  const exists = Boolean(controlled && fs.existsSync(absolute) && fs.statSync(absolute).isFile() &&
    fs.realpathSync(absolute).startsWith(fs.realpathSync(root) + path.sep));
  const bytes = exists ? fs.readFileSync(absolute) : null;
  const digest = bytes ? crypto.createHash('sha256').update(bytes).digest('hex') : null;
  const integrity = Boolean(bytes && /^[a-f0-9]{64}$/.test(asset.sha256 || '') && digest === asset.sha256 &&
    bytes.length === asset.bytes && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a');
  return {...asset, controlled, exists, digest, integrity, approved: Boolean(asset.approvedAssetId) &&
    asset.assetQaStatus === 'approved' && asset.publicationAuthorized === false && integrity};
}

export function approvedVisualInventory(root, assets) {
  const groups = new Map();
  for (const asset of assets) {
    if (!groups.has(asset.lessonId)) groups.set(asset.lessonId, []);
    groups.get(asset.lessonId).push(inspectApprovedVisual(root, asset));
  }
  return groups;
}

export function uniqueApprovedVisuals(records) {
  return [...new Map(records.filter(asset => asset.approved).map(asset => [asset.repositoryPath, asset])).values()];
}
