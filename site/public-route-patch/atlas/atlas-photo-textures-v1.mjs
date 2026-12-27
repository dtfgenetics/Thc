// Plate-derived PBR textures for the procedural specimen.
// Baked offline by scripts/bake-atlas-photo-textures.py from Donald-approved
// plates (photorealistic generated imagery, isPhotograph=false — not
// photographs). Real plate pixels (leaf veins, trichome frost, stem ribs,
// root fibre) as albedo/normal/roughness; the specimen stays stylized and
// is never claimed photoreal. Payloads ship as .webp.b64 (snapshot push is
// UTF-8 only); materialized .webp is tried first. Any failure leaves the
// procedural canvas textures in place — this layer is pure enhancement.

export const PHOTO_TEXTURE_SURFACES = Object.freeze(['leaf', 'flower', 'stem', 'root']);
export const PHOTO_TEXTURE_CHANNELS = Object.freeze(['albedo', 'normal', 'roughness']);
// Texture repeat per surface: frost/rib detail reads finer than one tile
// per organ; leaflets keep 1:1 so the midrib/vein layout matches blade UVs.
export const PHOTO_TEXTURE_REPEAT = Object.freeze({
  leaf: [1, 1], flower: [2, 2], stem: [3, 1], root: [2, 1],
});

const ASSETS_BASE = new URL('./assets/', import.meta.url);

async function fetchTexture(THREE, name, { srgb, repeat, anisotropy }) {
  const urls = [
    new URL(`${name}.webp`, ASSETS_BASE),
    new URL(`${name}.webp.b64`, ASSETS_BASE),
  ];
  let blob = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      if (url.pathname.endsWith('.b64')) {
        const text = (await res.text()).trim();
        const bin = atob(text);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        blob = new Blob([bytes], { type: 'image/webp' });
      } else {
        blob = await res.blob();
      }
      break;
    } catch { /* try next form */ }
  }
  if (!blob) return null;
  const bitmap = await createImageBitmap(blob);
  const tex = new THREE.Texture(bitmap);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  tex.name = `AtlasPhotoTex:${name}`;
  tex.needsUpdate = true;
  return tex;
}

// Load all surfaces; resolves to { leaf: {map, normalMap, roughnessMap}, … }
// with nulls for anything unavailable. Never rejects.
export async function loadPhotoTextures(THREE, { anisotropy = 8 } = {}) {
  const out = {};
  await Promise.all(PHOTO_TEXTURE_SURFACES.map(async (surface) => {
    const repeat = PHOTO_TEXTURE_REPEAT[surface];
    const [map, normalMap, roughnessMap] = await Promise.all([
      fetchTexture(THREE, `atlas-tex-${surface}-albedo`, { srgb: true, repeat, anisotropy }),
      fetchTexture(THREE, `atlas-tex-${surface}-normal`, { srgb: false, repeat, anisotropy }),
      fetchTexture(THREE, `atlas-tex-${surface}-roughness`, { srgb: false, repeat, anisotropy }),
    ]).catch(() => [null, null, null]);
    out[surface] = { map, normalMap, roughnessMap };
  }));
  return out;
}

// Swap plate-derived maps into existing materials. `bindings` maps a
// surface name to materials; material.color is reset toward white because
// the albedo already carries plate colour (tint variants keep their hue
// via the optional per-material tint stored in userData.photoTint).
export function applyPhotoTextures(textures, bindings) {
  let applied = 0;
  for (const [surface, materials] of Object.entries(bindings)) {
    const set = textures?.[surface];
    if (!set?.map) continue;
    for (const material of materials) {
      if (!material) continue;
      material.map = set.map;
      if (set.normalMap) material.normalMap = set.normalMap;
      if (set.roughnessMap) material.roughnessMap = set.roughnessMap;
      if (material.userData?.photoTint) material.color.setHex(material.userData.photoTint);
      material.needsUpdate = true;
      applied += 1;
    }
  }
  return applied;
}
