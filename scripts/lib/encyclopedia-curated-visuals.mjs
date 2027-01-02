import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { renderVisualCredit } from './encyclopedia-visual-attribution.mjs';

// Curated volume maps are the existing publisher's source of approved canonical
// rasters. This reader never writes approvals or promotes generated candidates.
export function curatedVisualInventory(root, entries = null) {
  const result = new Map();
  const mapRoot = path.join(root, 'site', 'wordpress', 'education', 'encyclopedia');
  if (!fs.existsSync(mapRoot)) return result;

  const read = file => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { return null; }
  };
  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const entryById = entries ? new Map(entries.map(entry => [entry.id, entry])) : null;
  const altControls = read(path.join(root, 'data', 'encyclopedia-approved-visual-alt-sources.json'));
  const bindings = altControls?.schemaVersion === 1 && Array.isArray(altControls.items) ? altControls.items : [];
  const altMaps = new Map();
  const mappings = new Map();

  for (const name of fs.readdirSync(mapRoot).filter(name => /^volume\d+-visual-map\.json$/i.test(name)).sort()) {
    const doc = read(path.join(mapRoot, name));
    if (!doc || doc.schemaVersion !== 1 || !Array.isArray(doc.items)) return new Map();
    for (const item of doc.items) {
      if (!item || typeof item !== 'object') return new Map();
      const rows = mappings.get(item.id) || [];
      rows.push({item, name});
      mappings.set(item.id, rows);
    }
  }

  for (const [id, rows] of mappings) {
    if (rows.length !== 1 || typeof id !== 'string' || !/^THC-ENC-\d{3,}$/.test(id)) continue;
    if (entryById && !entryById.has(id)) continue;
    const {item, name} = rows[0];
    const filename = item.assetPath;
    if (typeof filename !== 'string' || !filename.startsWith(id + '_') ||
        /[\\/]/.test(filename) || filename.includes('..') ||
        !/^THC-ENC-\d{3,}_.+\.(png|jpe?g|webp)$/i.test(filename)) continue;
    if (item.approved === false || item.retired === true) continue;

    const entry = entryById?.get(id);
    if (entry && item.title && clean(item.title) !== clean(entry.title)) continue;
    try { renderVisualCredit(item); } catch { continue; }

    const matching = bindings.filter(binding => binding?.id === id);
    if (matching.length !== 1 || matching[0].assetPath !== filename) continue;
    const altName = matching[0].altSourceMap;
    if (typeof altName !== 'string' || !/^[a-z0-9-]+-v6-visual-map\.json$/.test(altName)) continue;
    if (!altMaps.has(altName)) {
      const source = read(path.join(root, 'site', 'wordpress', 'education', altName));
      const valid = source?.schemaVersion === 1 && source.chapters &&
        typeof source.chapters === 'object' && Object.values(source.chapters).every(Array.isArray);
      altMaps.set(altName, valid ? Object.values(source.chapters).flat() : []);
    }
    const alts = altMaps.get(altName).filter(row => row?.file === filename);
    if (alts.length !== 1 || typeof alts[0].alt !== 'string' || !alts[0].alt.trim()) continue;

    const repositoryPath = 'site/wordpress/assets/infographics/' + filename;
    let bytes;
    try {
      const absolute = path.join(fs.realpathSync(root), repositoryPath);
      if (!fs.lstatSync(absolute).isFile() || fs.realpathSync(absolute) !== absolute) continue;
      bytes = fs.readFileSync(absolute);
    } catch { continue; }

    const lower = filename.toLowerCase();
    const validImage = lower.endsWith('.png')
      ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : lower.endsWith('.webp')
        ? bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP'
        : bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!validImage) continue;

    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    if (item.sha256 !== undefined && item.sha256 !== sha256) continue;
    if (item.bytes !== undefined && item.bytes !== bytes.length) continue;

    result.set(id, {
      lessonId: id,
      approvedAssetId: 'curated:' + id + ':' + filename,
      repositoryPath,
      sha256,
      digest: sha256,
      bytes: bytes.length,
      exists: true,
      integrity: true,
      approved: true,
      assetQaStatus: 'approved',
      approvalSource: 'curated_volume_map',
      sourceMap: 'site/wordpress/education/encyclopedia/' + name,
      altText: alts[0].alt,
      integrityBasis: item.sha256 !== undefined ? 'recorded_sha256' : 'curated_filename_and_raster_format'
    });
  }
  return result;
}

export function mergeCuratedVisuals(ledgerAssets, curated) {
  const combined = [...ledgerAssets];
  if (curated && !combined.some(asset => asset.repositoryPath === curated.repositoryPath)) combined.push(curated);
  return combined;
}
