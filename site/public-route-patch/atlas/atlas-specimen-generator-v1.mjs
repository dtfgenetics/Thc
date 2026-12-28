// Plant Atlas specimen generator: parametric procedural cannabis plant,
// built in-house, no external assets or copied meshes.
// createSpecimen(THREE, { t, sex, morphotype, seed, lod })
//   t: 0 seed -> 1 senescence (interpolated organ weights)
//   sex: 'female' | 'male' | 'hermaphrodite'
//   morphotype: 0 indica-leaning -> 1 sativa-leaning (continuum)
//   seed: deterministic mulberry32; lod: 0 low, 1 medium, 2 high
//   (LOD by regeneration: same seed/params, fewer instances + smaller maps)
// Every registry structure id gets named, raycast-selectable mesh(es) with
// userData.structureId + userData.gltfExtras (named-node extras pattern for
// a future glTF export). Microscopic/internal structures are small ring
// proxies at the right location, labelled approximate — location markers,
// not resolved anatomy. Proportions are illustrative tendencies only, not
// measured cultivar data. Surface detail comes from the in-code 26-map PBR
// set (atlas-pbr-textures-v1.mjs). Patterns applied (algorithm/UX only, no
// copied code/meshes): parametric LOD-by-regeneration + vertex wind,
// gene-vector pure resolve, cymose cola grammar (terminal cluster with
// paired lateral sub-clusters shrinking down the axis).
import { createPbrTextureSet } from './atlas-pbr-textures-v1.mjs';

export const STRUCTURE_IDS = Object.freeze([
  'root-system', 'root-tip', 'stem-vascular', 'nodes-branching',
  'apical-meristem', 'leaf-module', 'petiole', 'leaf-venation',
  'flower-anatomy', 'bract', 'sugar-leaf', 'reproductive-biology',
  'stigma', 'trichomes-resin', 'root-crown', 'lateral-root', 'fine-roots',
  'internode', 'axillary-bud', 'xylem-pathway', 'phloem-pathway', 'leaflet',
  'leaf-margin', 'leaf-blade', 'stomatal-surface', 'preflower-site',
  'pistillate-flower', 'ovary-ovule', 'inflorescence-axis',
  'capitate-stalked-trichome', 'trichome-gland-head', 'trichome-stalk',
]);
export const DISCLAIMER = 'Illustrative proportions only — not measured cultivar data. Microscopic structures are location proxies, not resolved anatomy.';
export const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
export function mulberry32(seed = 42042) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const ramp = (t, a, b) => smooth((t - a) / (b - a));
export function organWeights(t) {
  t = clamp01(t);
  return {
    seed: 1 - ramp(t, 0.04, 0.22),
    root: ramp(t, 0.02, 0.55),
    shoot: ramp(t, 0.08, 0.62),
    leaf: ramp(t, 0.14, 0.6),
    flower: ramp(t, 0.58, 0.82),
    senescence: ramp(t, 0.86, 1),
  };
}
export function stageAt(t) {
  t = clamp01(t);
  if (t < 0.06) return 'seed';
  if (t < 0.2) return 'germination';
  if (t < 0.38) return 'seedling';
  if (t < 0.62) return 'vegetative';
  if (t < 0.74) return 'pre_flower';
  if (t < 0.9) return 'flowering';
  return 'senescence';
}
export const STAGE_T = Object.freeze({ seed: 0, germination: 1 / 6, seedling: 2 / 6, vegetative: 3 / 6, pre_flower: 4 / 6, flowering: 5 / 6, senescence: 1 });
export function morphotypeFactors(m = 0.5) {
  m = clamp01(m);
  const lerp = (a, b) => a + (b - a) * m;
  return {
    leafletWidth: lerp(1.35, 0.68), stature: lerp(0.82, 1.18),
    internode: lerp(0.78, 1.28), spread: lerp(1.12, 0.9),
    leafletCount: Math.round(lerp(7, 9)),
  };
}
export function normalizeSpecimenParams(input = {}) {
  const sex = ['female', 'male', 'hermaphrodite'].includes(input.sex) ? input.sex : 'female';
  const lod = [0, 1, 2].includes(input.lod) ? input.lod : 1;
  return {
    t: clamp01(input.t ?? STAGE_T.flowering), sex,
    morphotype: clamp01(input.morphotype ?? 0.5),
    seed: Number.isFinite(input.seed) ? Math.trunc(input.seed) : 42042, lod,
  };
}
export function specimenParamsFromContext(context = {}, extra = {}) {
  const morph = { indica_leaning: 0.12, hybrid: 0.5, sativa_leaning: 0.88 }[context.morphotype] ?? 0.5;
  return normalizeSpecimenParams({
    t: STAGE_T[context.stage] ?? STAGE_T.flowering,
    sex: context.sex, morphotype: morph, ...extra,
  });
}
// Gene-vector pure resolve: params -> deterministic trait vector. Same input
// always resolves the same traits; createSpecimen consumes only this vector
// (plus organ weights), so growth is reproducible and unit-testable.
export function resolveGenes(input = {}) {
  const p = normalizeSpecimenParams(input);
  const mf = morphotypeFactors(p.morphotype);
  const rand = mulberry32(p.seed ^ 0x9e3779b9);
  const jitter = () => 0.92 + rand() * 0.16;
  return Object.freeze({
    ...p, stage: stageAt(p.t),
    leafletWidth: mf.leafletWidth * jitter(),
    stature: mf.stature * jitter(),
    internode: mf.internode,
    spread: mf.spread * jitter(),
    leafletCount: mf.leafletCount,
    branchAngle: 0.62 + rand() * 0.25, // radians from stem, illustrative
    colaDensity: 0.85 + rand() * 0.3,
    trichomeDensity: [90, 200, 340][p.lod],
    textureSize: [128, 192, 256][p.lod],
  });
}

// Vertex-shader wind (shared time uniform; amplitude grows with height so
// bases stay planted). Advance root.userData.windTime.value per frame.
export function applyWindShader(material, strength, flutter, timeUniform) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        float windH = clamp(position.y, 0.0, 1.6);
        float windPhase = position.x * 7.3 + position.z * 5.1 + position.y * 2.7;
        #ifdef USE_INSTANCING
          windPhase += instanceMatrix[3].x * 3.7 + instanceMatrix[3].y * 2.9 + instanceMatrix[3].z * 4.3;
          windH = clamp(windH + instanceMatrix[3].y * 0.15, 0.0, 1.8);
        #endif
        float gust = 0.65 + 0.35 * sin(uWindTime * 0.45 + windPhase * 0.22);
        float sway = sin(uWindTime * 1.35 + windPhase) * ${strength.toFixed(4)} * gust;
        float flut = sin(uWindTime * 3.9 + windPhase * 2.6) * ${flutter.toFixed(4)};
        transformed.x += (sway + flut) * windH * windH;
        transformed.z += (sway * 0.62 + flut * 0.5) * windH * windH;
        transformed.y -= abs(sway) * 0.35 * windH;
      }`,
    );
  };
  material.customProgramCacheKey = () => `atlas-gen-wind-${strength}-${flutter}`;
  return material;
}
// Renderer defaults that make the procedural PBR read as daylight foliage.
export function configureSpecimenRenderer(THREE, renderer, { mobile = false } = {}) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !mobile;
  if (THREE.PCFSoftShadowMap) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}
export function createSpecimenLighting(THREE, { shadows = true } = {}) {
  const group = new THREE.Group();
  group.name = 'SpecimenLighting';
  // Olive-leaning ground bounce to sit closer to the specimen plate.
  group.add(new THREE.HemisphereLight(0xfff3d9, 0x33402a, 1.5));
  const key = new THREE.DirectionalLight(0xffe9c4, 3.6);
  key.position.set(3.2, 5.5, 3.6);
  key.castShadow = shadows;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 0.1; key.shadow.camera.far = 20;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  group.add(key);
  const rim = new THREE.DirectionalLight(0xe4f5bc, 1.5); // backlight: leaf translucency
  rim.position.set(-2.5, 4.5, -4);
  group.add(rim);
  const fill = new THREE.DirectionalLight(0xc9d9b7, 0.7);
  fill.position.set(-3.5, 2.5, 3);
  group.add(fill);
  return group;
}

// --- Geometry helpers (all procedural, illustrative) ---
// Serrated leaflet: unit length along +Y, V-fold at the midrib, raised
// midrib column (venation geometry), forward-angled margin teeth, droop.
export function serratedLeafletGeometry(THREE, teeth = 12) {
  const rows = teeth * 2, cols = [-1, -0.5, 0, 0.5, 1];
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i <= rows; i += 1) {
    const t = i / rows;
    // Lanceolate envelope matching the renderer: widest near 38% from the
    // base, long tapering tip, deep sawtooth margin.
    const envelope = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.72))), 0.8) * (1 - t * 0.18);
    const tooth = i % 2 === 0 ? 1 : 0.7; // sawtooth margin
    for (const u of cols) {
      const edge = Math.abs(u) === 1;
      const half = 0.5 * envelope * (edge ? tooth : 1);
      const x = u * half;
      const y = t + (edge && i % 2 === 0 ? 0.012 : 0); // teeth angle toward tip
      const z = -Math.abs(u) * 0.055 * envelope + (u === 0 ? 0.018 : 0)
        + Math.sin(Math.PI * t) * 0.025 - t * t * t * 0.1;
      positions.push(x, y, z);
      uvs.push((u + 1) / 2, t);
    }
  }
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols.length - 1; j += 1) {
      const a = i * cols.length + j, b = a + cols.length;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
// Tapered tube along a curve; optional longitudinal ridging (stem ribs).
export function ridgedTubeGeometry(THREE, points, radius, { segments = 14, radial = 8, taper = 0.55, ridges = 0, ridgeAmp = 0.09 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => (q.isVector3 ? q : new THREE.Vector3(...q))));
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const centre = curve.getPointAt(t);
    const r = radius * (1 + (taper - 1) * t);
    for (let j = 0; j <= radial; j += 1) {
      const a = (j / radial) * Math.PI * 2;
      const ridge = ridges ? 1 + Math.cos(a * ridges) * ridgeAmp : 1;
      const dir = new THREE.Vector3()
        .addScaledVector(frames.normals[i], Math.cos(a))
        .addScaledVector(frames.binormals[i], Math.sin(a));
      const p = centre.clone().addScaledVector(dir, r * ridge);
      positions.push(p.x, p.y, p.z);
      uvs.push(t, j / radial);
    }
  }
  for (let i = 0; i < segments; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
// Teardrop bract (perigonal envelope narrowing to the stigma point).
export function bractGeometry(THREE, rings = 9, sides = 10) {
  const profile = [];
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings;
    const r = Math.max(0.001, 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.12)), 0.75) * (1 - t * 0.42));
    profile.push(new THREE.Vector2(r, t));
  }
  const geo = new THREE.LatheGeometry(profile, sides);
  geo.scale(1, 1, 0.82);
  return geo;
}

// Shared texture cache: regenerating 26 maps per slider tick is wasteful.
// Keyed by size/seed/senescence bucket; disposeSpecimen skips shared maps.
const textureCache = new Map();
function sharedTextures(THREE, genes, senescence) {
  const key = `${genes.textureSize}|${genes.seed}|${Math.round(senescence * 4)}`;
  if (!textureCache.has(key)) {
    if (textureCache.size > 4) { const [k, v] = textureCache.entries().next().value; v.dispose(); textureCache.delete(k); }
    const set = createPbrTextureSet(THREE, { size: genes.textureSize, seed: genes.seed, senescence });
    set.maps.forEach((m) => { m.userData.atlasShared = true; m.anisotropy = 8; });
    textureCache.set(key, set);
  }
  return textureCache.get(key);
}

export function createSpecimen(THREE, input = {}) {
  if (!THREE?.Group) throw new TypeError('createSpecimen(THREE, params) needs the three module');
  const genes = resolveGenes(input);
  const p = genes;
  const w = organWeights(p.t);
  const rand = mulberry32(p.seed);
  const detail = [0.55, 1, 1.25][p.lod];
  const root = new THREE.Group();
  root.name = 'PlantAtlasSpecimen';
  root.userData.specimen = { ...p, weights: w, disclaimer: DISCLAIMER };
  root.userData.gltfExtras = { disclaimer: DISCLAIMER, representation: 'procedural-illustrative' };
  const windTime = { value: 0 };
  root.userData.windTime = windTime;
  const groups = new Map();
  const groupFor = (id, representation = 'modeled') => {
    if (!groups.has(id)) {
      const g = new THREE.Group(); g.name = id;
      g.userData.structureId = id; g.userData.representation = representation;
      g.userData.gltfExtras = { structureId: id, representation };
      groups.set(id, g); root.add(g);
    }
    return groups.get(id);
  };
  const tex = sharedTextures(THREE, genes, w.senescence);
  root.userData.textureMaps = tex.count;
  const S = tex.surfaces;
  const phys = (surface, extra = {}) => new THREE.MeshPhysicalMaterial({
    map: S[surface].map, normalMap: S[surface].normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: S[surface].roughnessMap, roughness: 1, metalness: 0, ...extra,
  });
  const mats = {
    leaf: phys('leaf_upper', {
      side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.55, sheenColor: 0x9fd47a,
      clearcoat: 0.12, clearcoatRoughness: 0.5, thickness: 0.3,
      thicknessMap: S.leaf_upper.thicknessMap,
      attenuationColor: new THREE.Color(0x7fb85a), attenuationDistance: 0.55,
      specularIntensity: 0.6,
    }),
    leafLower: phys('leaf_lower', { side: THREE.DoubleSide, sheen: 0.4, sheenColor: 0xb9d98f }),
    stem: phys('stem', { normalScale: new THREE.Vector2(0.8, 0.8) }),
    root: phys('root'),
    bract: phys('bract', {
      sheen: 0.65, sheenRoughness: 0.45, sheenColor: 0xcfe39a,
      clearcoat: 0.14, thickness: 0.22, thicknessMap: S.bract.thicknessMap,
      attenuationColor: new THREE.Color(0x8fbc62), attenuationDistance: 0.4,
    }),
    stigma: phys('stigma', { sheen: 0.8, sheenColor: 0xffd9b0, emissive: 0x5a2408, emissiveIntensity: 0.1 }),
    sac: phys('bract', { color: 0xe6eec2 }),
    seed: phys('seed', { clearcoat: 0.25, clearcoatRoughness: 0.4 }),
    proxy: new THREE.MeshStandardMaterial({ color: 0xe8d98a, roughness: 0.4, transparent: true, opacity: 0.28, depthWrite: false }),
    trichome: phys('trichome', {
      transmission: 0.55, thickness: 0.04, ior: 1.4, transparent: true, opacity: 0.92,
      clearcoat: 0.6, iridescence: 0.35, iridescenceIOR: 1.3,
      emissive: 0x2a3316, emissiveIntensity: 0.15,
    }),
  };
  applyWindShader(mats.leaf, 0.014, 0.006, windTime);
  applyWindShader(mats.leafLower, 0.014, 0.006, windTime);
  applyWindShader(mats.bract, 0.006, 0.002, windTime);
  applyWindShader(mats.stigma, 0.01, 0.005, windTime);
  applyWindShader(mats.stem, 0.003, 0.001, windTime);
  // Per-leaflet tint variants (near-white multipliers, shared maps): real
  // canopies are never one flat green. Clones need the wind shader reapplied
  // because Material.clone() does not carry onBeforeCompile.
  const tintVariants = (base, tints) => tints.map(([r, g, b]) => {
    if (r === 1 && g === 1 && b === 1) return base;
    const m = base.clone();
    m.color = new THREE.Color(r, g, b);
    applyWindShader(m, 0.014, 0.006, windTime);
    return m;
  });
  // Slight olive shift toward the plate specimen (still stylized).
  const leafTints = tintVariants(mats.leaf, [[0.96, 1, 0.86], [0.86, 0.96, 0.74], [0.94, 1, 0.8], [0.8, 0.9, 0.68]]);
  const leafLowerTints = tintVariants(mats.leafLower, [[1, 1, 1], [0.9, 0.98, 0.85], [0.95, 1, 0.9]]);

  const add = (id, mesh, representation) => {
    mesh.name = id; mesh.userData.structureId = id;
    mesh.userData.representation = representation ?? groups.get(id)?.userData.representation ?? 'modeled';
    mesh.userData.gltfExtras = { structureId: id, representation: mesh.userData.representation };
    mesh.castShadow = true; mesh.receiveShadow = true;
    groupFor(id, mesh.userData.representation).add(mesh); return mesh;
  };
  const tube = (id, pts, radius, mat, rep, opts = {}) => add(id,
    new THREE.Mesh(ridgedTubeGeometry(THREE, pts, radius, { segments: Math.max(5, Math.round(12 * detail)), ...opts }), mat), rep);
  const ball = (id, pos, r, mat, scale = [1, 1, 1], rep) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, Math.round(12 * detail) + 4, 9), mat);
    m.position.set(...pos); m.scale.set(...scale); return add(id, m, rep);
  };
  // Small ring proxy: reads as a marker, not a fake organ.
  const marker = (id, pos, r = 0.035) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.22, 6, 18), mats.proxy);
    m.position.set(...pos); m.rotation.x = Math.PI / 3;
    m.castShadow = false;
    return add(id, m, 'approximate');
  };

  const H = 2.6 * genes.stature * Math.max(0.02, w.shoot);
  const nodes = Math.max(2, Math.round((3 + 6 * w.shoot) * detail));
  const nodeY = (i) => 0.15 + (H * (i + 1)) / (nodes + 0.5);
  const branchEnds = [];

  if (w.seed > 0.02) {
    const seedMesh = ball('ovary-ovule', [0, 0.09, 0], 0.15 * w.seed + 0.03, mats.seed, [0.78, 1.05, 0.62]);
    seedMesh.rotation.z = 0.35;
  }
  // Roots: tapered, branching, pale tips.
  if (w.root > 0.02) {
    const depth = 1.5 * w.root;
    tube('root-system', [[0, 0.16, 0], [0.03, -depth * 0.5, 0], [-0.02, -depth, 0.03]], 0.055, mats.root, undefined, { taper: 0.18, radial: 9 });
    ball('root-crown', [0, 0.15, 0], 0.075, mats.stem, [1.15, 0.8, 1.15]);
    const laterals = Math.round(8 * detail);
    for (let i = 0; i < laterals; i += 1) {
      const a = (i / laterals) * Math.PI * 2 + rand() * 0.5, len = (0.5 + rand() * 0.65) * w.root;
      const y0 = -0.08 - rand() * depth * 0.45;
      const end = [Math.cos(a) * len, y0 - 0.38 * w.root, Math.sin(a) * len];
      // Roots wander: perpendicular offsets + sag, never straight spokes.
      const px = -Math.sin(a), pz = Math.cos(a), wob = (rand() - 0.5) * 0.16;
      tube('lateral-root', [[0, y0, 0],
        [end[0] * 0.32 + px * wob, y0 - 0.1 - rand() * 0.06, end[2] * 0.32 + pz * wob],
        [end[0] * 0.68 - px * wob * 0.7, end[1] + 0.1, end[2] * 0.68 - pz * wob * 0.7],
        end], 0.024, mats.root, undefined, { taper: 0.25, segments: Math.round(10 * detail) });
      ball('root-tip', end, 0.017, mats.root, [0.8, 1.6, 0.8]);
      for (let j = 0; j < Math.round(4 * detail); j += 1) {
        const fa = a + (rand() - 0.5) * 1.2, fl = len * (0.3 + rand() * 0.35);
        const fw = (rand() - 0.5) * 0.08;
        tube('fine-roots', [end,
          [end[0] + Math.cos(fa) * fl * 0.45 - Math.sin(fa) * fw, end[1] - 0.08, end[2] + Math.sin(fa) * fl * 0.45 + Math.cos(fa) * fw],
          [end[0] + Math.cos(fa) * fl, end[1] - 0.24 * w.root, end[2] + Math.sin(fa) * fl]],
        0.008, mats.root, undefined, { taper: 0.2, segments: 7, radial: 5 });
      }
    }
  }
  // Stem (ridged), nodes, internodes, vascular proxies, buds, branches, apex.
  if (w.shoot > 0.02) {
    tube('stem-vascular', [[0, 0.1, 0], [0.03, H * 0.5, 0], [0, H, 0]], 0.052, mats.stem, undefined,
      { taper: 0.42, radial: 12, ridges: 6, segments: Math.round(22 * detail) });
    tube('xylem-pathway', [[0.02, 0.12, 0], [0.05, H * 0.5, 0], [0.02, H * 0.97, 0]], 0.011, mats.proxy, 'approximate', { taper: 0.6, radial: 6 });
    tube('phloem-pathway', [[-0.038, 0.12, 0.012], [-0.01, H * 0.5, 0.012], [-0.038, H * 0.97, 0.012]], 0.009, mats.proxy, 'approximate', { taper: 0.6, radial: 6 });
    for (let i = 0; i < nodes; i += 1) {
      const y = nodeY(i);
      ball('nodes-branching', [0, y, 0], 0.047, mats.stem, [1.25, 0.65, 1.25]);
      if (i < nodes - 1) {
        tube('internode', [[0, y, 0], [0.012, (y + nodeY(i + 1)) / 2, 0], [0, nodeY(i + 1), 0]], 0.044, mats.stem, undefined,
          { taper: 0.9, radial: 10, ridges: 6, segments: 6 });
      }
      const side = i % 2 ? 1 : -1;
      ball('axillary-bud', [side * 0.085, y + 0.05, 0], 0.04, mats.bract, [0.75, 1.35, 0.75]);
      ball('preflower-site', [-side * 0.08, y + 0.04, 0.03], 0.036, mats.bract, [0.8, 1.3, 0.8]);
      // Lateral branch from upper nodes, angled up (illustrative).
      if (i >= 2 && w.shoot > 0.35) {
        const a = i * 2.4 + rand() * 0.4;
        const blen = (0.55 - i / nodes * 0.22) * genes.spread * w.shoot;
        const end = [Math.cos(a) * blen, y + blen * Math.cos(genes.branchAngle) * 0.75, Math.sin(a) * blen];
        tube('nodes-branching', [[0, y, 0],
          [end[0] * 0.5, y + (end[1] - y) * 0.42, end[2] * 0.5], end],
        0.026, mats.stem, undefined, { taper: 0.35, radial: 8, ridges: 6 });
        branchEnds.push({ end, a, y });
      }
    }
    ball('apical-meristem', [0, H + 0.06, 0], 0.06, mats.bract, [0.8, 1.55, 0.8]);
    tube('inflorescence-axis', [[0, H * 0.7, 0], [0.02, H * 0.9, 0], [0, H + 0.03, 0]], 0.034, mats.stem, undefined,
      { taper: 0.5, radial: 9, ridges: 6 });
  }
  // Fan leaves: petiole + palmate serrated leaflets (V-fold, droop, veins).
  const leafletGeo = serratedLeafletGeometry(THREE, Math.round(10 * detail) + 4);
  const addFanLeaf = (base, a, scale) => {
    const petLen = 0.4 * genes.spread * scale;
    const tip = [base[0] + Math.cos(a) * petLen, base[1] + 0.09 * scale, base[2] + Math.sin(a) * petLen];
    tube('petiole', [base, [(base[0] + tip[0]) / 2, base[1] + 0.02, (base[2] + tip[2]) / 2], tip],
      0.016, mats.stem, undefined, { taper: 0.7, radial: 7, ridges: 5 });
    const fan = new THREE.Group();
    fan.position.set(...tip);
    fan.rotation.set(-0.55, -a + Math.PI / 2, 0, 'YXZ');
    groupFor('leaf-module').add(fan);
    const count = genes.leafletCount;
    for (let j = 0; j < count; j += 1) {
      const off = j - (count - 1) / 2;
      const len = (0.78 - Math.abs(off) * 0.1) * scale * genes.spread;
      const tints = j % 3 === 2 ? leafLowerTints : leafTints;
      const m = new THREE.Mesh(leafletGeo, tints[Math.floor(rand() * tints.length)]);
      const id = j === Math.floor(count / 2) ? 'leaflet' : 'leaf-module';
      m.name = id; m.userData.structureId = id; m.userData.representation = 'modeled';
      m.userData.gltfExtras = { structureId: id, representation: 'modeled' };
      m.castShadow = true; m.receiveShadow = true;
      m.scale.set(0.23 * genes.leafletWidth * len, len, len);
      m.rotation.z = off * 0.36;
      m.rotation.x = (rand() - 0.5) * 0.14;
      m.rotation.y = (rand() - 0.5) * 0.22; // leaflet twist, no two alike
      fan.add(m);
    }
    return tip;
  };
  if (w.leaf > 0.02) {
    const leafNodes = Math.max(1, Math.round(nodes * 0.8));
    let firstTip = null;
    for (let i = 0; i < leafNodes; i += 1) {
      const tip = addFanLeaf([0, nodeY(i), 0], i * 2.4 + rand() * 0.4, w.leaf * (0.75 + i / leafNodes * 0.35));
      if (!firstTip) firstTip = tip;
    }
    for (const b of branchEnds) addFanLeaf(b.end, b.a + 0.5, w.leaf * 0.5);
    if (firstTip) {
      marker('leaf-blade', [firstTip[0] * 1.18, firstTip[1] + 0.18, firstTip[2] * 1.18], 0.036);
      marker('leaf-margin', [firstTip[0] * 1.32, firstTip[1] + 0.28, firstTip[2] * 1.32], 0.03);
      marker('leaf-venation', [firstTip[0] * 1.18, firstTip[1] + 0.14, firstTip[2] * 1.18], 0.03);
      marker('stomatal-surface', [firstTip[0] * 1.22, firstTip[1] + 0.04, firstTip[2] * 1.22], 0.028);
    }
  }
  // Flowers. Cymose cola grammar: terminal axis clusters shrink toward the
  // tip, paired lateral sub-clusters at branch ends. Bracts/stigmas/
  // trichomes are instanced (density without draw-call blowup).
  const female = p.sex !== 'male', male = p.sex !== 'female';
  if (w.flower > 0.02) {
    const clusters = [];
    const axial = Math.round(7 * detail);
    for (let i = 0; i < axial; i += 1) {
      const t = i / Math.max(1, axial - 1);
      clusters.push({
        c: [(rand() - 0.5) * 0.1, H * (0.64 + 0.34 * t), (rand() - 0.5) * 0.1],
        r: (0.21 - t * 0.09) * genes.spread * genes.colaDensity * w.flower,
      });
    }
    for (const b of branchEnds.slice(-4)) {
      clusters.push({ c: [b.end[0], b.end[1] + 0.08, b.end[2]], r: 0.13 * genes.spread * w.flower });
    }
    const dummy = new THREE.Object3D();
    const bractXf = [], stigmaXf = [], sacXf = [], sacStalkXf = [], triHeads = [], triStalks = [];
    for (const { c, r } of clusters) {
      if (female) {
        ball('flower-anatomy', c, r * 0.72, mats.bract, [1, 1.45, 1]);
        ball('pistillate-flower', [c[0] + r * 0.55, c[1] + r * 0.3, c[2]], r * 0.42, mats.bract, [0.85, 1.4, 0.85]);
        marker('ovary-ovule', [c[0] + r * 0.5, c[1] + r * 0.1, c[2] + r * 0.3], 0.028);
        const nb = Math.round(30 * detail);
        for (let i = 0; i < nb; i += 1) {
          const a = rand() * Math.PI * 2, yy = (rand() * 2 - 1) * r * 1.15;
          const rr = r * (0.55 + rand() * 0.5) * Math.sqrt(Math.max(0.1, 1 - (yy / (r * 1.5)) ** 2));
          const pos = [c[0] + Math.cos(a) * rr, c[1] + yy, c[2] + Math.sin(a) * rr];
          dummy.position.set(...pos);
          dummy.rotation.set(Math.sin(a) * 0.55, -a, Math.cos(a) * 0.55);
          const s = r * (0.5 + rand() * 0.35);
          dummy.scale.set(s, s * 1.5, s);
          dummy.updateMatrix();
          bractXf.push(dummy.matrix.clone());
          if (i % 2 === 0) { // paired stigmas from bract tips
            for (const sgn of [-1, 1]) {
              dummy.position.set(pos[0] * 1.04, pos[1] + s * 1.35, pos[2] * 1.04);
              dummy.rotation.set(Math.sin(a) * 0.7 + sgn * 0.25, -a, Math.cos(a) * 0.7);
              dummy.scale.setScalar(r * 0.55);
              dummy.updateMatrix();
              stigmaXf.push(dummy.matrix.clone());
            }
          }
        }
        for (let i = 0; i < 2; i += 1) { // sugar leaves poking from cluster
          const a = rand() * Math.PI * 2;
          const sl = new THREE.Mesh(leafletGeo, mats.leafLower);
          sl.position.set(c[0] + Math.cos(a) * r, c[1] - r * 0.5, c[2] + Math.sin(a) * r);
          sl.scale.set(0.1, 0.3 * w.flower, 0.3 * w.flower);
          sl.rotation.set(-1.0, -a, 0.35, 'YXZ');
          add('sugar-leaf', sl);
        }
      }
      if (male) {
        const ns = Math.round(16 * detail);
        for (let i = 0; i < ns; i += 1) {
          const a = rand() * Math.PI * 2, rr = r * (0.7 + rand() * 0.7);
          const pos = [c[0] + Math.cos(a) * rr, c[1] - r * (0.4 + rand() * 0.9), c[2] + Math.sin(a) * rr];
          dummy.position.set(pos[0], pos[1] + r * 0.42, pos[2]);
          dummy.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
          dummy.scale.set(1, r * 3.2, 1); dummy.updateMatrix();
          sacStalkXf.push(dummy.matrix.clone());
          dummy.position.set(...pos);
          dummy.rotation.set(Math.PI, a, 0); // hanging sac
          dummy.scale.set(r * 0.42, r * 0.62, r * 0.42);
          dummy.updateMatrix();
          sacXf.push(dummy.matrix.clone());
        }
        ball('flower-anatomy', c, r * 0.4, mats.sac, [1, 1.2, 1]);
      }
      // Trichome field on cluster surface (proxy scale, labelled).
      const per = Math.max(4, Math.round(genes.trichomeDensity / clusters.length));
      for (let i = 0; i < per; i += 1) {
        const a = rand() * Math.PI * 2, yy = (rand() * 2 - 1) * r * 1.2;
        const rr = r * (0.85 + rand() * 0.35);
        const base = [c[0] + Math.cos(a) * rr, c[1] + yy, c[2] + Math.sin(a) * rr];
        const head = [base[0] + Math.cos(a) * 0.035, base[1] + 0.035, base[2] + Math.sin(a) * 0.035];
        dummy.position.set((base[0] + head[0]) / 2, (base[1] + head[1]) / 2, (base[2] + head[2]) / 2);
        dummy.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
        dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        triStalks.push(dummy.matrix.clone());
        dummy.position.set(...head);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.75 + rand() * 0.6); dummy.updateMatrix();
        triHeads.push(dummy.matrix.clone());
      }
    }
    const instanced = (id, geo, mat, xf, rep, tintSpread = 0) => {
      if (!xf.length) return null;
      const m = new THREE.InstancedMesh(geo, mat, xf.length);
      xf.forEach((matrix, i) => m.setMatrixAt(i, matrix));
      m.instanceMatrix.needsUpdate = true;
      if (tintSpread > 0 && m.setColorAt) {
        // Per-instance tint: bracts/stigmas/trichomes vary organ to organ.
        const c = new THREE.Color();
        for (let i = 0; i < xf.length; i += 1) {
          const v = 1 - rand() * tintSpread;
          c.setRGB(v, Math.min(1, v * (0.97 + rand() * 0.05)), v * (0.9 + rand() * 0.1));
          m.setColorAt(i, c);
        }
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      return add(id, m, rep);
    };
    instanced('bract', bractGeometry(THREE), mats.bract, bractXf, undefined, 0.28);
    const stigmaGeo = ridgedTubeGeometry(THREE, [[0, 0, 0], [0.12, 0.5, 0.05], [0.34, 1, 0.14]], 0.045,
      { segments: 7, radial: 5, taper: 0.35 });
    instanced('stigma', stigmaGeo, mats.stigma, stigmaXf, undefined, 0.22);
    instanced('reproductive-biology', bractGeometry(THREE, 7, 8), mats.sac, sacXf, undefined, 0.2);
    instanced('reproductive-biology', new THREE.CylinderGeometry(0.006, 0.008, 0.3, 5), mats.stem, sacStalkXf);
    instanced('trichome-stalk', new THREE.CylinderGeometry(0.004, 0.006, 0.055, 5), mats.trichome, triStalks, 'approximate');
    instanced('trichome-gland-head', new THREE.SphereGeometry(0.011, 10, 8), mats.trichome, triHeads, 'approximate', 0.18);
    // Capitate-stalked subset: merged stalk+head silhouette, labelled proxy.
    const capXf = triHeads.filter((_, i) => i % 3 === 0);
    instanced('capitate-stalked-trichome', new THREE.SphereGeometry(0.014, 10, 8), mats.trichome,
      capXf.map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(0.8, 1.6, 0.8))), 'approximate');
    marker('trichomes-resin', [0.22, H * 0.88, 0.12], 0.045);
    if (female && !groups.has('reproductive-biology')) {
      ball('reproductive-biology', [0.16, H * 0.82, 0], 0.055, mats.bract, [1, 1.3, 1]);
    }
    if (male && !female) { // female-structure ids stay present as labelled proxies
      marker('pistillate-flower', [0.24, H * 0.78, 0]);
      marker('bract', [0.28, H * 0.74, 0]);
      marker('stigma', [0.3, H * 0.82, 0]);
      marker('sugar-leaf', [0.32, H * 0.7, 0]);
      if (!groups.has('ovary-ovule')) marker('ovary-ovule', [0.26, H * 0.76, 0.05]);
    }
  }
  // Guarantee: every registry id selectable at every stage/sex.
  for (const id of STRUCTURE_IDS) {
    if (!groups.has(id)) marker(id, [0.34, Math.max(0.2, H * 0.5), 0]);
  }
  root.userData.drawCalls = countDrawCalls(root);
  root.userData.instanceCounts = {
    trichomeHeads: getSelectableMeshes(root)
      .filter((m) => m.isInstancedMesh && m.userData.structureId === 'trichome-gland-head')
      .reduce((sum, m) => sum + m.count, 0),
  };
  return root;
}
export function getSelectableMeshes(specimen) {
  const out = [];
  specimen?.traverse((o) => { if (o.isMesh && o.userData.structureId) out.push(o); });
  return out;
}
export function countDrawCalls(specimen) { return getSelectableMeshes(specimen).length; }
export function pickStructure(THREE, specimen, camera, ndc) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  const hit = ray.intersectObjects(getSelectableMeshes(specimen), false)[0];
  return hit?.object?.userData.structureId ?? null;
}
// Named-node manifest with glTF-style extras (export-ready, no exporter dep).
export function specimenManifest(specimen) {
  return getSelectableMeshes(specimen).map((m) => ({
    name: m.name,
    structureId: m.userData.structureId,
    representation: m.userData.representation,
    instanced: Boolean(m.isInstancedMesh),
    count: m.isInstancedMesh ? m.count : 1,
    extras: m.userData.gltfExtras ?? null,
  }));
}
export function disposeSpecimen(specimen) {
  specimen?.traverse((o) => {
    o.geometry?.dispose?.();
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m) => {
      if (!m) return;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'thicknessMap']) {
        if (m[key] && !m[key].userData?.atlasShared) m[key].dispose?.();
      }
      m.dispose?.();
    });
  });
}
