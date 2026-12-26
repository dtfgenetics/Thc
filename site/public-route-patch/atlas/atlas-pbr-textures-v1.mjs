// Plant Atlas procedural PBR texture set — generated in code, no external
// assets, deterministic from seed. 26-map plan:
//   8 surfaces (leaf upper/lower, stem, root, bract, stigma, trichome, seed)
//   x baseColor + normal + roughness = 24, plus translucency (thickness)
//   maps for leaf upper and bract = 26.
// Patterns are illustrative surface suggestion (veins, ridges, lenticels,
// bract scales, seed mottling), not measured microanatomy. THREE is passed
// in so this module stays importable and testable in Node.
//
// Base colours are baked from Donald-approved Plant Atlas plates (see
// PHOTO_PALETTE + scripts/bake-atlas-photo-palette.py). The plates are
// photorealistic generated imagery (manifest isPhotograph=false), not
// photographs: sampling their palette makes the specimen match the
// plates, it does not make the specimen photoreal — it stays stylized.

export const PBR_SURFACES = Object.freeze([
  'leaf_upper', 'leaf_lower', 'stem', 'root', 'bract', 'stigma', 'trichome', 'seed',
]);
export const PBR_CHANNELS = Object.freeze(['baseColor', 'normal', 'roughness']);
export const TEXTURE_PLAN = Object.freeze([
  ...PBR_SURFACES.flatMap((surface) => PBR_CHANNELS.map((channel) => Object.freeze({ surface, channel }))),
  Object.freeze({ surface: 'leaf_upper', channel: 'translucency' }),
  Object.freeze({ surface: 'bract', channel: 'translucency' }),
]); // 26 maps

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// Deterministic tileable value noise (integer lattice hash, wrapped period).
function lattice(ix, iy, period, seed) {
  let h = (seed ^ Math.imul(ix % period, 374761393) ^ Math.imul(iy % period, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function valueNoise(u, v, period, seed = 1) {
  const x = u * period, y = v * period;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy, period, seed), b = lattice(ix + 1, iy, period, seed);
  const c = lattice(ix, iy + 1, period, seed), d = lattice(ix + 1, iy + 1, period, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}
export function fbm(u, v, seed = 1, octaves = 4) {
  let sum = 0, amp = 0.55, period = 4, norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise(u, v, period, seed + i * 101);
    norm += amp; amp *= 0.5; period *= 2;
  }
  return sum / norm;
}

// Vein field for a leaflet UV (u across blade, v base->tip): 1 on a vein.
// Midrib plus lateral veins angling toward the margin teeth.
export function leafVeinField(u, v) {
  const midrib = Math.exp(-Math.pow((u - 0.5) * 26, 2));
  let lateral = 0;
  for (let i = 1; i <= 11; i += 1) {
    const t = i / 12;
    // Lateral vein centreline: v rises as |u-0.5| grows (toward tip+margin).
    const centreV = t + Math.abs(u - 0.5) * 0.16;
    const reach = 0.46 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    if (Math.abs(u - 0.5) < reach) {
      lateral = Math.max(lateral, Math.exp(-Math.pow((v - centreV) * 90, 2)) * (1 - Math.abs(u - 0.5) / (reach + 1e-6) * 0.45));
    }
  }
  return clamp01(Math.max(midrib, lateral * 0.85));
}


// Photo-palette bake (2026-12-26): median RGB at 15/50/85th luminance
// percentiles of hue-filtered pixels from the approved slots listed.
// Reproduce with scripts/bake-atlas-photo-palette.py.
export const PHOTO_PALETTE = Object.freeze({
  leaf_upper: { slots: ['ATLAS-REF-002', 'DEV-004'], deep: [0.231, 0.322, 0.165], mid: [0.357, 0.447, 0.271], bright: [0.522, 0.588, 0.388] },
  leaf_lower: { slots: ['ATLAS-REF-002', 'DEV-004'], deep: [0.231, 0.322, 0.165], mid: [0.357, 0.447, 0.271], bright: [0.522, 0.588, 0.388] },
  stem: { slots: ['ANA-002', 'ANA-014'], deep: [0.282, 0.337, 0.141], mid: [0.373, 0.424, 0.227], bright: [0.537, 0.6, 0.349] },
  root: { slots: ['ATLAS-REF-003', 'ANA-013'], deep: [0.42, 0.329, 0.235], mid: [0.533, 0.486, 0.42], bright: [0.8, 0.686, 0.529] },
  bract: { slots: ['ATLAS-REF-004', 'ANA-005'], deep: [0.149, 0.22, 0.051], mid: [0.318, 0.38, 0.176], bright: [0.486, 0.537, 0.357] },
  stigma: { slots: ['ANA-005', 'ANA-015'], deep: [0.506, 0.475, 0.404], mid: [0.733, 0.733, 0.706], bright: [0.835, 0.835, 0.816] },
  trichome: { slots: ['MIC-002', 'ATLAS-REF-004'], deep: [0.537, 0.569, 0.424], mid: [0.596, 0.62, 0.51], bright: [0.745, 0.749, 0.678] },
  seed: { slots: ['DEV-001', 'DEV-007'], deep: [0.318, 0.267, 0.196], mid: [0.451, 0.388, 0.325], bright: [0.784, 0.722, 0.569] },
});
// Plate colours are lit-scene colours; darken + saturate for albedo use
// under ACES tone mapping and the specimen's key/fill/rim lighting.
function photoStop(surface, stop, scale = 1, saturation = 1.3) {
  const c = PHOTO_PALETTE[surface][stop];
  const grey = (c[0] + c[1] + c[2]) / 3;
  return c.map((x) => clamp01((grey + (x - grey) * saturation) * scale));
}

const SURFACE_DEFS = {
  leaf_upper: { rough: [0.52, 0.78], heightScale: 1.6 },
  leaf_lower: { rough: [0.62, 0.86], heightScale: 2.0 },
  stem: { rough: [0.66, 0.9], heightScale: 1.8 },
  root: { rough: [0.82, 0.97], heightScale: 1.4 },
  bract: { rough: [0.55, 0.8], heightScale: 1.7 },
  stigma: { rough: [0.38, 0.6], heightScale: 1.1 },
  trichome: { rough: [0.08, 0.22], heightScale: 0.5 },
  seed: { rough: [0.42, 0.68], heightScale: 1.3 },
};

// Height (relief) at a UV point. Pure + deterministic; exported for tests.
export function pbrHeightAt(surface, u, v, seed = 42042, pre = null) {
  const n = pre?.n ?? fbm(u, v, seed + surface.length * 17);
  switch (surface) {
    case 'leaf_upper': return 0.45 + (pre?.vein ?? leafVeinField(u, v)) * 0.4 + (n - 0.5) * 0.14;
    case 'leaf_lower': return 0.4 + (pre?.vein ?? leafVeinField(u, v)) * 0.55 + (n - 0.5) * 0.12;
    case 'stem': return 0.5 + Math.sin(u * Math.PI * 2 * 9) * 0.16 + Math.sin(u * Math.PI * 2 * 23 + v * 6) * 0.05 + (n - 0.5) * 0.16;
    case 'root': return 0.5 + Math.sin(u * Math.PI * 2 * 7 + n * 3) * 0.1 + (n - 0.5) * 0.3;
    case 'bract': {
      const row = Math.floor(v * 8), colU = (u * 6 + (row % 2) * 0.5) % 1, rowV = (v * 8) % 1;
      const d = Math.hypot(colU - 0.5, (rowV - 0.35) * 1.25);
      return clamp01(0.75 - d * 0.85) * 0.7 + (n - 0.5) * 0.14 + (pre?.vein ?? leafVeinField(u, v)) * 0.12;
    }
    case 'stigma': return 0.5 + Math.sin(u * Math.PI * 2 * 48) * 0.12 + (n - 0.5) * 0.2;
    case 'trichome': return 0.5 + (n - 0.5) * 0.08;
    case 'seed': return 0.5 + (fbm(u, v, seed + 7, 3) - 0.5) * 0.35;
    default: return n;
  }
}

function baseColorAt(surface, u, v, seed, senescence, pre = null) {
  const n = pre?.n ?? fbm(u, v, seed + surface.length * 31);
  const fine = pre?.fine ?? valueNoise(u, v, 64, seed + 5);
  switch (surface) {
    case 'leaf_upper': case 'leaf_lower': {
      const lower = surface === 'leaf_lower';
      const deep = photoStop(surface, 'deep', lower ? 0.95 : 0.55);
      const bright = photoStop(surface, 'bright', lower ? 1.0 : 0.85);
      let c = mix3(deep, bright, clamp01(v * 0.65 + n * 0.55));
      const vein = pre?.vein ?? leafVeinField(u, v);
      c = mix3(c, photoStop(surface, 'bright', lower ? 1.15 : 0.95), vein * (lower ? 0.6 : 0.34));
      const margin = Math.pow(Math.abs(u - 0.5) * 2, 3);
      c = mix3(c, [0.05, 0.18, 0.07], margin * 0.35);
      if (senescence > 0) c = mix3(c, [0.72, 0.62, 0.28], senescence * (0.35 + margin * 0.5));
      return c;
    }
    case 'stem': {
      let c = mix3(photoStop('stem', 'deep', 0.7), photoStop('stem', 'bright', 0.9), clamp01(n * 0.8 + Math.sin(u * Math.PI * 2 * 9) * 0.12 + 0.1));
      if (fine > 0.93) c = mix3(c, [0.85, 0.82, 0.66], 0.6); // lenticel flecks
      return c;
    }
    case 'root': {
      let c = mix3(photoStop('root', 'deep', 0.95), photoStop('root', 'bright', 0.95), clamp01(u * 0.5 + n * 0.6));
      if (fine > 0.9) c = mix3(c, [0.5, 0.4, 0.28], 0.45);
      return c;
    }
    case 'bract': {
      let c = mix3(photoStop('bract', 'deep', 0.8), photoStop('bract', 'bright', 0.9), clamp01(v * 0.55 + n * 0.5));
      c = mix3(c, [0.78, 0.84, 0.58], (pre?.vein ?? leafVeinField(u, v)) * 0.3);
      if (fine > 0.96) c = mix3(c, [0.96, 0.97, 0.88], 0.55); // resin sparkle flecks
      if (senescence > 0) c = mix3(c, [0.66, 0.58, 0.3], senescence * 0.3);
      return c;
    }
    case 'stigma': {
      const warm = mix3([0.96, 0.88, 0.74], [0.9, 0.62, 0.38], clamp01(v * 0.7 + n * 0.35));
      const c = mix3(warm, photoStop('stigma', 'bright', 1.05, 1.1), 0.3);
      return mix3(c, [1, 0.96, 0.88], Math.max(0, Math.sin(u * Math.PI * 2 * 48)) * 0.18);
    }
    case 'trichome': return mix3(photoStop('trichome', 'bright', 1.12, 1.1), [1, 1, 0.97], n * 0.7);
    case 'seed': {
      const mottle = fbm(u, v, seed + 11, 3);
      let c = mix3(photoStop('seed', 'deep', 0.9), photoStop('seed', 'mid', 1.05), clamp01(mottle * 1.2));
      if (mottle > 0.62) c = mix3(c, photoStop('seed', 'bright', 0.95), 0.55); // pale pericarp patches
      const stripe = Math.exp(-Math.pow((u - 0.5) * 14, 2));
      return mix3(c, [0.8, 0.7, 0.52], stripe * 0.35);
    }
    default: return [n, n, n];
  }
}

function makeTexture(THREE, size, fill, { srgb = false, clamp = false, name = '' } = {}) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = fill((x + 0.5) / size, (y + 0.5) / size, x, y);
      const i = (y * size + x) * 4;
      data[i] = Math.round(clamp01(r) * 255);
      data[i + 1] = Math.round(clamp01(g) * 255);
      data[i + 2] = Math.round(clamp01(b) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.name = name;
  tex.needsUpdate = true;
  return tex;
}

// Build the full 26-map set. size is per-map edge (128 mobile .. 256 desktop).
export function createPbrTextureSet(THREE, { size = 256, seed = 42042, senescence = 0 } = {}) {
  if (!THREE?.DataTexture) throw new TypeError('createPbrTextureSet(THREE, opts) needs the three module');
  const S = [64, 128, 192, 256, 384, 512].includes(size) ? size : 256;
  const surfaces = {};
  const maps = [];
  // Precompute shared grids once: vein field + noise drive every surface,
  // so normal maps come from the height grid instead of re-sampling fbm.
  const veinGrid = new Float32Array(S * S);
  const noiseGrid = new Float32Array(S * S);
  const fineGrid = new Float32Array(S * S);
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) {
    const u = (x + 0.5) / S, v = (y + 0.5) / S, i = y * S + x;
    veinGrid[i] = leafVeinField(u, v);
    noiseGrid[i] = fbm(u, v, seed + 31, 3);
    fineGrid[i] = valueNoise(u, v, 64, seed + 5);
  }
  const preAt = (x, y) => { const i = y * S + x; return { n: noiseGrid[i], fine: fineGrid[i], vein: veinGrid[i] }; };
  for (const surface of PBR_SURFACES) {
    const def = SURFACE_DEFS[surface];
    const clamp = surface.startsWith('leaf') || surface === 'bract' || surface === 'seed';
    const entry = {};
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) {
      height[y * S + x] = pbrHeightAt(surface, (x + 0.5) / S, (y + 0.5) / S, seed, preAt(x, y));
    }
    entry.map = makeTexture(THREE, S, (u, v, x, y) => baseColorAt(surface, u, v, seed, senescence, preAt(x, y)),
      { srgb: true, clamp, name: `AtlasPBR:${surface}:baseColor` });
    entry.normalMap = makeTexture(THREE, S, (u, v, x, y) => {
      const xl = clamp ? Math.max(0, x - 1) : (x - 1 + S) % S;
      const xr = clamp ? Math.min(S - 1, x + 1) : (x + 1) % S;
      const yd = clamp ? Math.max(0, y - 1) : (y - 1 + S) % S;
      const yu = clamp ? Math.min(S - 1, y + 1) : (y + 1) % S;
      const dx = (height[y * S + xr] - height[y * S + xl]) * def.heightScale;
      const dy = (height[yu * S + x] - height[yd * S + x]) * def.heightScale;
      const inv = 1 / Math.hypot(dx, dy, 1);
      return [0.5 - dx * inv * 0.5, 0.5 + dy * inv * 0.5, 0.5 + inv * 0.5];
    }, { clamp, name: `AtlasPBR:${surface}:normal` });
    entry.roughnessMap = makeTexture(THREE, S, (u, v, x, y) => {
      const vein = surface.startsWith('leaf') || surface === 'bract' ? veinGrid[y * S + x] : 0;
      const r = lerp(def.rough[0], def.rough[1],
        clamp01(noiseGrid[y * S + x] * 0.85 + 0.1 - vein * 0.35)); // waxy veins smoother
      return [r, r, r];
    }, { clamp, name: `AtlasPBR:${surface}:roughness` });
    maps.push(entry.map, entry.normalMap, entry.roughnessMap);
    surfaces[surface] = entry;
  }
  // Translucency = thicknessMap data (green channel): veins/scale centres
  // thicker (brighter), thin blade between veins transmits more light.
  for (const surface of ['leaf_upper', 'bract']) {
    const tex = makeTexture(THREE, S, (u, v, x, y) => {
      const t = clamp01(0.22 + veinGrid[y * S + x] * 0.65 + noiseGrid[y * S + x] * 0.18);
      return [t, t, t];
    }, { clamp: true, name: `AtlasPBR:${surface}:translucency` });
    surfaces[surface].thicknessMap = tex;
    maps.push(tex);
  }
  return {
    surfaces, maps, count: maps.length, size: S,
    dispose() { maps.forEach((m) => m.dispose?.()); },
  };
}
