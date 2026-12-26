// Plant Atlas specimen generator: parametric procedural cannabis plant.
// createSpecimen(THREE, { t, sex, morphotype, seed, lod })
//   t: 0 seed -> 1 senescence (interpolated organ weights)
//   sex: 'female' | 'male' | 'hermaphrodite'
//   morphotype: 0 indica-leaning -> 1 sativa-leaning (continuum)
//   seed: deterministic mulberry32; lod: 0 low, 1 medium, 2 high (<=400 draws)
// Every registry structure id gets named, raycast-selectable mesh(es) with
// userData.structureId. Microscopic/internal structures are small proxy
// meshes at the right location, labelled approximate in userData — they are
// location markers, not resolved anatomy. Proportions are illustrative
// tendencies only, not measured cultivar data. No external assets.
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
// Interpolated organ weights at lifecycle position t.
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
// Morphotype continuum factors (illustrative tendencies, Anderson-style
// leaflet width/length direction only; hybrids vary widely).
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
// Map SpecimenContext (atlas-specimen-context-v1) to generator params.
export function specimenParamsFromContext(context = {}, extra = {}) {
  const morph = { indica_leaning: 0.12, hybrid: 0.5, sativa_leaning: 0.88 }[context.morphotype] ?? 0.5;
  return normalizeSpecimenParams({
    t: STAGE_T[context.stage] ?? STAGE_T.flowering,
    sex: context.sex, morphotype: morph, ...extra,
  });
}

function proceduralTexture(THREE, seed, base, fleck, streaks = false) {
  const S = 64, data = new Uint8Array(S * S * 4), rand = mulberry32(seed);
  const c1 = new THREE.Color(base), c2 = new THREE.Color(fleck);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = streaks ? Math.abs(Math.sin((x / S) * Math.PI * 10)) * 0.5 + rand() * 0.5 : rand();
    const c = c1.clone().lerp(c2, n * 0.55), i = (y * S + x) * 4;
    data[i] = c.r * 255; data[i + 1] = c.g * 255; data[i + 2] = c.b * 255; data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, S, S);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  return tex;
}

export function createSpecimen(THREE, input = {}) {
  if (!THREE?.Group) throw new TypeError('createSpecimen(THREE, params) needs the three module');
  const p = normalizeSpecimenParams(input);
  const w = organWeights(p.t), mf = morphotypeFactors(p.morphotype);
  const rand = mulberry32(p.seed);
  const detail = [0.55, 1, 1.22][p.lod];
  const root = new THREE.Group();
  root.name = 'PlantAtlasSpecimen';
  root.userData.specimen = { ...p, stage: stageAt(p.t), weights: w, disclaimer: DISCLAIMER };
  const groups = new Map();
  const groupFor = (id, representation = 'modeled') => {
    if (!groups.has(id)) {
      const g = new THREE.Group(); g.name = id;
      g.userData.structureId = id; g.userData.representation = representation;
      groups.set(id, g); root.add(g);
    }
    return groups.get(id);
  };
  const sen = w.senescence;
  const leafCol = new THREE.Color(0x4d8a3e).lerp(new THREE.Color(0xb9a44e), sen * 0.75);
  const mats = {
    leaf: new THREE.MeshStandardMaterial({ map: proceduralTexture(THREE, p.seed + 1, leafCol.getHex(), 0x6fae4e, true), roughness: 0.72, side: THREE.DoubleSide }),
    stem: new THREE.MeshStandardMaterial({ map: proceduralTexture(THREE, p.seed + 2, 0x5d7a3c, 0x87a45c, true), roughness: 0.8 }),
    root: new THREE.MeshStandardMaterial({ map: proceduralTexture(THREE, p.seed + 3, 0xcbb691, 0x9a7d55), roughness: 0.95 }),
    bract: new THREE.MeshStandardMaterial({ map: proceduralTexture(THREE, p.seed + 4, 0x5c8a42, 0x9dbb6d), roughness: 0.65 }),
    stigma: new THREE.MeshStandardMaterial({ color: 0xf2c49b, roughness: 0.5 }),
    sac: new THREE.MeshStandardMaterial({ color: 0xd8e2a8, roughness: 0.6 }),
    seed: new THREE.MeshStandardMaterial({ map: proceduralTexture(THREE, p.seed + 5, 0x6b543a, 0x9a7d55), roughness: 0.55 }),
    proxy: new THREE.MeshStandardMaterial({ color: 0xe8d98a, roughness: 0.4, transparent: true, opacity: 0.32 }),
    trichome: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, transparent: true, opacity: 0.9 }),
  };
  const add = (id, mesh, representation) => {
    mesh.name = id; mesh.userData.structureId = id;
    mesh.userData.representation = representation ?? groups.get(id)?.userData.representation ?? 'modeled';
    groupFor(id, mesh.userData.representation).add(mesh); return mesh;
  };
  const tube = (id, pts, radius, mat, rep) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    return add(id, new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(4, Math.round(10 * detail)), radius, 6), mat), rep);
  };
  const ball = (id, pos, r, mat, scale = [1, 1, 1], rep) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, Math.round(10 * detail) + 4, 8), mat);
    m.position.set(...pos); m.scale.set(...scale); return add(id, m, rep);
  };

  const H = 2.6 * mf.stature * Math.max(0.02, w.shoot); // shoot height
  const nodes = Math.max(2, Math.round((3 + 6 * w.shoot) * detail));
  const nodeY = (i) => 0.15 + (H * (i + 1)) / (nodes + 0.5);

  // Seed / germination
  if (w.seed > 0.02) ball('ovary-ovule', [0, 0.08, 0], 0.16 * w.seed + 0.03, mats.seed, [0.8, 1.05, 0.65]);
  // Roots
  if (w.root > 0.02) {
    const depth = 1.5 * w.root;
    tube('root-system', [[0, 0.15, 0], [0.03, -depth * 0.5, 0], [-0.02, -depth, 0.03]], 0.045, mats.root);
    ball('root-crown', [0, 0.14, 0], 0.11, mats.root, [1, 0.8, 1]);
    const laterals = Math.round(7 * detail);
    for (let i = 0; i < laterals; i++) {
      const a = (i / laterals) * Math.PI * 2 + rand() * 0.5, len = (0.5 + rand() * 0.6) * w.root;
      const y0 = -0.1 - rand() * depth * 0.45;
      const end = [Math.cos(a) * len, y0 - 0.35 * w.root, Math.sin(a) * len];
      tube('lateral-root', [[0, y0, 0], [end[0] * 0.5, y0 - 0.12, end[2] * 0.5], end], 0.02, mats.root);
      ball('root-tip', end, 0.035, mats.root, [1, 1.4, 1]);
      for (let j = 0; j < Math.round(3 * detail); j++) {
        const fa = a + (rand() - 0.5), fl = len * (0.35 + rand() * 0.3);
        tube('fine-roots', [end, [end[0] + Math.cos(fa) * fl * 0.5, end[1] - 0.1, end[2] + Math.sin(fa) * fl * 0.5],
          [end[0] + Math.cos(fa) * fl, end[1] - 0.22 * w.root, end[2] + Math.sin(fa) * fl]], 0.007, mats.root);
      }
    }
  }
  // Stem, nodes, internodes, vascular proxies, buds, apex
  if (w.shoot > 0.02) {
    tube('stem-vascular', [[0, 0.1, 0], [0.03, H * 0.5, 0], [0, H, 0]], 0.05, mats.stem);
    tube('xylem-pathway', [[0.018, 0.12, 0], [0.045, H * 0.5, 0], [0.018, H * 0.97, 0]], 0.012, mats.proxy, 'approximate');
    tube('phloem-pathway', [[-0.035, 0.12, 0.01], [-0.01, H * 0.5, 0.01], [-0.035, H * 0.97, 0.01]], 0.01, mats.proxy, 'approximate');
    for (let i = 0; i < nodes; i++) {
      const y = nodeY(i);
      ball('nodes-branching', [0, y, 0], 0.065, mats.stem, [1.25, 0.7, 1.25]);
      if (i < nodes - 1) tube('internode', [[0, y, 0], [0.01, (y + nodeY(i + 1)) / 2, 0], [0, nodeY(i + 1), 0]], 0.042, mats.stem);
      const side = i % 2 ? 1 : -1;
      ball('axillary-bud', [side * 0.09, y + 0.05, 0], 0.045, mats.bract, [0.8, 1.3, 0.8]);
      ball('preflower-site', [-side * 0.085, y + 0.04, 0.03], 0.04, mats.bract, [0.85, 1.25, 0.85]);
    }
    ball('apical-meristem', [0, H + 0.07, 0], 0.07, mats.bract, [0.85, 1.5, 0.85]);
    tube('inflorescence-axis', [[0, H * 0.72, 0], [0.02, H * 0.9, 0], [0, H + 0.04, 0]], 0.035, mats.stem);
  }
  // Leaves: petiole + palmate leaflets with margin/venation/blade proxies
  const leafletGeo = (() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.quadraticCurveTo(0.09, 0.35, 0, 1);
    shape.quadraticCurveTo(-0.09, 0.35, 0, 0);
    return new THREE.ShapeGeometry(shape, 6);
  })();
  if (w.leaf > 0.02) {
    const leafNodes = Math.max(1, Math.round(nodes * 0.8));
    for (let i = 0; i < leafNodes; i++) {
      const y = nodeY(i), a = i * 2.4 + rand() * 0.4;
      const dir = [Math.cos(a), 0, Math.sin(a)];
      const petLen = 0.42 * mf.spread * w.leaf;
      const tip = [dir[0] * petLen, y + 0.1, dir[2] * petLen];
      tube('petiole', [[0, y, 0], [tip[0] * 0.55, y + 0.03, tip[2] * 0.55], tip], 0.018, mats.stem);
      const count = mf.leafletCount;
      for (let j = 0; j < count; j++) {
        const spreadA = (j - (count - 1) / 2) * 0.34;
        const len = (0.75 - Math.abs(j - (count - 1) / 2) * 0.09) * w.leaf * mf.spread;
        const m = new THREE.Mesh(leafletGeo, mats.leaf);
        m.position.set(...tip);
        m.scale.set(mf.leafletWidth * len, len, 1);
        m.rotation.set(-0.9, -a + Math.PI / 2 + spreadA, spreadA * 0.4, 'YXZ');
        add(j === Math.floor(count / 2) ? 'leaflet' : 'leaf-module', m);
      }
      ball('leaf-blade', [tip[0] * 1.25, tip[1] + 0.16, tip[2] * 1.25], 0.028, mats.proxy, [1.6, 0.35, 1.6], 'approximate');
      ball('leaf-margin', [tip[0] * 1.45, tip[1] + 0.3, tip[2] * 1.45], 0.02, mats.proxy, [1.4, 0.4, 1.4], 'approximate');
      ball('leaf-venation', [tip[0] * 1.12, tip[1] + 0.1, tip[2] * 1.12], 0.018, mats.proxy, [1.8, 0.3, 0.5], 'approximate');
      ball('stomatal-surface', [tip[0] * 1.2, tip[1] + 0.05, tip[2] * 1.2], 0.018, mats.proxy, [1.5, 0.3, 1.5], 'approximate');
    }
  }
  // Flowers by sex
  const female = p.sex !== 'male', male = p.sex !== 'female';
  if (w.flower > 0.02) {
    const clusters = Math.round(6 * detail);
    for (let i = 0; i < clusters; i++) {
      const y = H * (0.62 + 0.36 * (i / Math.max(1, clusters - 1)));
      const a = rand() * Math.PI * 2, r = 0.16 * mf.spread * (1 - i / clusters * 0.5);
      const c = [Math.cos(a) * r, y, Math.sin(a) * r];
      if (female) {
        ball('flower-anatomy', c, 0.09 * w.flower + 0.02, mats.bract, [1, 1.35, 1]);
        ball('pistillate-flower', [c[0] * 1.25, y + 0.08, c[2] * 1.25], 0.07, mats.bract, [0.9, 1.4, 0.9]);
        ball('bract', [c[0] * 1.35, y - 0.02, c[2] * 1.35], 0.06, mats.bract, [0.85, 1.45, 0.85]);
        ball('ovary-ovule', [c[0] * 1.3, y + 0.02, c[2] * 1.3], 0.04, mats.proxy, [1, 1.2, 1], 'approximate');
        tube('stigma', [[c[0] * 1.3, y + 0.12, c[2] * 1.3], [c[0] * 1.55, y + 0.26, c[2] * 1.55]], 0.012, mats.stigma);
        const sl = new THREE.Mesh(leafletGeo, mats.leaf);
        sl.position.set(c[0] * 1.5, y - 0.08, c[2] * 1.5); sl.scale.set(0.16, 0.34, 1);
        sl.rotation.set(-1.1, -a, 0.3, 'YXZ'); add('sugar-leaf', sl);
      }
      if (male) {
        for (let j = 0; j < Math.round(4 * detail); j++) {
          const ma = a + j * 1.7, mp = [Math.cos(ma) * r * 1.3, y - 0.12 - rand() * 0.08, Math.sin(ma) * r * 1.3];
          tube('reproductive-biology', [c, [mp[0], mp[1] + 0.14, mp[2]]], 0.008, mats.stem);
          ball('reproductive-biology', mp, 0.055, mats.sac, [0.8, 1.35, 0.8]);
        }
      }
    }
    if (female && !groups.has('reproductive-biology')) ball('reproductive-biology', [0.14, H * 0.8, 0], 0.06, mats.bract, [1, 1.3, 1]);
    if (male && !female) { // keep female-structure ids present as labelled proxies
      ball('pistillate-flower', [0.2, H * 0.75, 0], 0.04, mats.proxy, [1, 1.3, 1], 'approximate');
      ball('bract', [0.24, H * 0.72, 0], 0.035, mats.proxy, [1, 1.4, 1], 'approximate');
      ball('stigma', [0.26, H * 0.8, 0], 0.03, mats.proxy, [0.6, 1.6, 0.6], 'approximate');
      ball('sugar-leaf', [0.28, H * 0.68, 0], 0.04, mats.proxy, [1.4, 0.5, 1], 'approximate');
      ball('flower-anatomy', [0.16, H * 0.78, 0], 0.05, mats.sac, [1, 1.3, 1]);
      if (!groups.has('ovary-ovule')) ball('ovary-ovule', [0.22, H * 0.74, 0], 0.03, mats.proxy, [1, 1.2, 1], 'approximate');
    }
    // Trichomes on flower surface (proxy scale, labelled)
    const tri = Math.round(14 * detail);
    for (let i = 0; i < tri; i++) {
      const a = rand() * Math.PI * 2, y = H * (0.66 + rand() * 0.3), r = 0.2 * mf.spread;
      const base = [Math.cos(a) * r, y, Math.sin(a) * r];
      tube('trichome-stalk', [base, [base[0] * 1.18, y + 0.05, base[2] * 1.18]], 0.006, mats.trichome, 'approximate');
      ball('trichome-gland-head', [base[0] * 1.22, y + 0.07, base[2] * 1.22], 0.022, mats.trichome, [1, 1, 1], 'approximate');
      if (i % 3 === 0) ball('capitate-stalked-trichome', [base[0] * 1.15, y + 0.04, base[2] * 1.15], 0.03, mats.trichome, [0.8, 1.5, 0.8], 'approximate');
    }
    ball('trichomes-resin', [0.18, H * 0.85, 0.1], 0.07, mats.trichome, [1.3, 1, 1.3], 'approximate');
  }
  // Guarantee: every registry id selectable at every stage/sex.
  for (const id of STRUCTURE_IDS) {
    if (!groups.has(id)) ball(id, [0.3, Math.max(0.2, H * 0.5), 0], 0.035, mats.proxy, [1, 1, 1], 'approximate');
  }
  root.userData.drawCalls = countDrawCalls(root);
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
export function disposeSpecimen(specimen) {
  specimen?.traverse((o) => {
    o.geometry?.dispose?.();
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m) => { m?.map?.dispose?.(); m?.dispose?.(); });
  });
}
