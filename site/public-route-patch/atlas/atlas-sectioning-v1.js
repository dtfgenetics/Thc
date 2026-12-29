// Plant Atlas sectioning: local clipping plane + stencil cap pass, no CSG.
// Honest watertightness: the procedural specimen is mostly open geometry
// (leaf blades are DoubleSide surfaces, tubes are open-ended, bracts are
// closed but instanced), so the stencil pass runs on a closed proxy per
// organ while the real specimen materials receive the clipping plane only.
// The cap quad is drawn where the stencil marks the proxy interior, with a
// zero-texture procedural anatomy shader per organ. THREE is passed in.

export const SECTION_ORGANS = {
  stem_anatomy: { renderOrderBase: 10, cap: 'stem', label: 'Stem', proxy: 'cylinder' },
  vascular_system: { renderOrderBase: 10, cap: 'stem', label: 'Vascular system', proxy: 'cylinder' },
  leaves: { renderOrderBase: 20, cap: 'leaf', label: 'Leaf', proxy: 'blade' },
  flower_female: { renderOrderBase: 30, cap: 'flower', label: 'Female flower', proxy: 'teardrop' },
  seeds: { renderOrderBase: 40, cap: 'seed', label: 'Seed', proxy: 'seed' },
};
export const WATERTIGHT_ELIGIBILITY = {
  stem_anatomy: 'MainStem is an open-ended tube; stencil uses a capped cylinder proxy.',
  vascular_system: 'Vascular tissue has no separable mesh; stencil uses the stem cylinder proxy.',
  leaves: 'Leaflet blades are open DoubleSide surfaces; stencil uses a closed thin-box blade proxy, cap plane perpendicular to the midrib.',
  flower_female: 'Bracts are closed manifolds but instanced; stencil uses a teardrop proxy around the selected flower.',
  seeds: 'No seed mesh in the mature specimen; a closed seed proxy is shown at seed/germination stages.',
};

// Edge-manifold check on a BufferGeometry-like object. Returns counts so
// eligibility claims stay measurable instead of asserted.
export function checkWatertight(geometry) {
  const position = geometry?.attributes?.position;
  if (!position) return { closed: false, openEdges: 0, triangles: 0, reason: 'no position attribute' };
  const key = (i) => [0, 1, 2].map((axis) => {
    const v = axis === 0 ? position.getX(i) : axis === 1 ? position.getY(i) : position.getZ(i);
    return Math.round(v * 1e5);
  }).join(',');
  const edges = new Map();
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const at = (i) => (index ? index.getX(i) : i);
  for (let t = 0; t + 2 < count; t += 3) {
    const ids = [at(t), at(t + 1), at(t + 2)].map(key);
    for (let e = 0; e < 3; e += 1) {
      const a = ids[e];
      const b = ids[(e + 1) % 3];
      const edgeKey = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(edgeKey, (edges.get(edgeKey) || 0) + 1);
    }
  }
  let openEdges = 0;
  for (const uses of edges.values()) if (uses !== 2) openEdges += 1;
  return { closed: openEdges === 0 && count >= 3, openEdges, triangles: Math.floor(count / 3) };
}

const CAP_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const CAP_COMMON = `
varying vec2 vUv;
uniform float uSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed * 17.0) * 43758.5453); }
float cell(vec2 p, float scale) {
  vec2 g = p * scale;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float edge = smoothstep(0.5, 0.42, max(abs(f.x), abs(f.y)));
  return mix(0.82, 1.08, hash(id)) * mix(0.72, 1.0, edge);
}
vec3 shade(vec3 base, float cells) { return base * cells; }
`;

export const CAP_SHADERS = {
  // Stem transverse section, polar: epidermis .94-1, cortex .68-.94,
  // vascular ring ~.64 with 14 bundles (xylem/cambium/phloem + lumen dots),
  // pith stipple inside. Cell scales 48/32/20, seed 3.7.
  stem: {
    seed: 3.7,
    fragment: `${CAP_COMMON}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float angle = atan(p.y, p.x);
  vec3 color;
  if (r > 0.94) {
    color = shade(vec3(0.36, 0.48, 0.26), cell(p, 48.0));
  } else if (r > 0.68) {
    color = shade(vec3(0.62, 0.72, 0.44), cell(p, 32.0));
  } else if (r > 0.56) {
    float bundle = smoothstep(0.55, 0.9, 0.5 + 0.5 * cos(angle * 14.0));
    vec3 ring = mix(vec3(0.78, 0.74, 0.52), vec3(0.55, 0.62, 0.36), bundle);
    float radialBand = smoothstep(0.56, 0.60, r) * smoothstep(0.68, 0.64, r);
    float lumen = step(0.86, hash(floor(p * 90.0))) * bundle * radialBand;
    color = shade(ring, cell(p, 32.0)) * (1.0 - lumen * 0.55);
    color = mix(color, vec3(0.85, 0.80, 0.58), smoothstep(0.012, 0.0, abs(r - 0.64)) * 0.7);
  } else {
    float stipple = 0.9 + 0.18 * hash(floor(p * 70.0));
    color = shade(vec3(0.88, 0.86, 0.68), cell(p, 20.0)) * stipple;
  }
  gl_FragColor = vec4(color, 1.0);
}`,
  },
  // Leaf transverse section, layered by vUv.y: cuticle/epidermis, palisade
  // .14-.50, spongy .50-.86, lower epidermis; vein bundle at uVeinX=.5 with
  // xylem above phloem. Cell scales 36/22, seed 4.2.
  leaf: {
    seed: 4.2,
    fragment: `${CAP_COMMON}
uniform float uVeinX;
void main() {
  float y = vUv.y;
  vec3 color;
  if (y < 0.06 || y > 0.94) color = vec3(0.30, 0.46, 0.22);
  else if (y < 0.14) color = shade(vec3(0.48, 0.66, 0.32), cell(vUv, 36.0));
  else if (y < 0.50) {
    float columns = 0.85 + 0.3 * hash(vec2(floor(vUv.x * 90.0), 3.0));
    color = shade(vec3(0.24, 0.52, 0.24), cell(vUv * vec2(1.0, 0.45), 36.0)) * columns;
  } else if (y < 0.86) {
    float air = step(0.78, hash(floor(vUv * vec2(60.0, 34.0))));
    color = shade(vec3(0.52, 0.72, 0.40), cell(vUv, 22.0)) * (1.0 - air * 0.35);
  } else color = shade(vec3(0.42, 0.60, 0.30), cell(vUv, 36.0));
  float vein = smoothstep(0.055, 0.03, abs(vUv.x - uVeinX));
  if (vein > 0.0) {
    vec3 bundle = y < 0.5 ? vec3(0.82, 0.78, 0.55) : vec3(0.62, 0.70, 0.42);
    color = mix(color, shade(bundle, cell(vUv, 36.0)), vein);
  }
  gl_FragColor = vec4(color, 1.0);
}`,
  },
  // Female flower longitudinal section: teardrop bract wall, ovary wall,
  // locule, basal ovule, stigma channel. Cell scale 36, seed 5.1.
  flower: {
    seed: 5.1,
    fragment: `${CAP_COMMON}
float teardrop(vec2 p) {
  float width = 0.42 * (1.0 - 0.55 * smoothstep(0.0, 1.0, p.y));
  return length(vec2(p.x / max(width, 0.05), (p.y - 0.45) / 0.55));
}
void main() {
  vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
  float d = teardrop(p);
  if (d > 1.0 && !(abs(p.x) < 0.035 && p.y > 0.82)) discard;
  vec3 color = shade(vec3(0.42, 0.58, 0.30), cell(vUv, 36.0));
  if (d < 0.78) color = shade(vec3(0.66, 0.74, 0.44), cell(vUv, 36.0));
  if (d < 0.58) color = vec3(0.90, 0.88, 0.72);
  float ovule = length((p - vec2(0.0, 0.30)) * vec2(2.6, 1.7));
  if (ovule < 0.42) color = shade(vec3(0.94, 0.90, 0.76), cell(vUv, 36.0));
  if (ovule < 0.18) color = vec3(0.80, 0.74, 0.52);
  if (abs(p.x) < 0.035 && p.y > 0.55) color = vec3(0.96, 0.82, 0.62);
  gl_FragColor = vec4(color, 1.0);
}`,
  },
  // Seed longitudinal section: mottled pericarp, testa, paired cotyledons
  // with a seam, radicle at the base. Cell scale 32, seed 7.4.
  seed: {
    seed: 7.4,
    fragment: `${CAP_COMMON}
void main() {
  vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y * 2.0 - 1.0);
  float d = length(p * vec2(1.25, 1.0));
  if (d > 1.0) discard;
  float mottle = 0.8 + 0.4 * hash(floor(vUv * 26.0));
  vec3 color = vec3(0.55, 0.42, 0.28) * mottle;
  if (d < 0.88) color = shade(vec3(0.72, 0.60, 0.42), cell(vUv, 32.0));
  if (d < 0.76) {
    color = shade(vec3(0.92, 0.88, 0.70), cell(vUv, 32.0));
    if (abs(p.x) < 0.025) color *= 0.72;
  }
  float radicle = length((p - vec2(0.0, -0.72)) * vec2(3.2, 1.6));
  if (radicle < 0.4) color = shade(vec3(0.96, 0.92, 0.78), cell(vUv, 32.0));
  gl_FragColor = vec4(color, 1.0);
}`,
  },
};

export function createCapMaterial(THREE, organ) {
  const config = SECTION_ORGANS[organ];
  if (!config) throw new RangeError(`No cross-section cap for organ: ${organ}`);
  const shader = CAP_SHADERS[config.cap];
  return new THREE.ShaderMaterial({
    vertexShader: CAP_VERTEX,
    fragmentShader: shader.fragment,
    uniforms: { uSeed: { value: shader.seed }, uVeinX: { value: 0.5 } },
    side: THREE.DoubleSide,
  });
}

function proxyGeometry(THREE, kind) {
  if (kind === 'cylinder') return new THREE.CylinderGeometry(0.16, 0.19, 1.5, 24, 1, false);
  if (kind === 'blade') return new THREE.BoxGeometry(0.9, 0.05, 0.42);
  if (kind === 'teardrop') {
    const geometry = new THREE.SphereGeometry(0.3, 24, 18);
    geometry.scale(0.78, 1.35, 0.78);
    return geometry;
  }
  const geometry = new THREE.SphereGeometry(0.34, 24, 18);
  geometry.scale(0.8, 1.05, 0.62);
  return geometry;
}

export function createSectioning(THREE, { renderer, scene, isMobile = false, requestRender = () => {} } = {}) {
  const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const group = new THREE.Group();
  group.name = 'AtlasSectioning';
  group.visible = false;
  scene?.add(group);
  let organ = null;
  let proxy = null;
  let cap = null;
  let clippedMaterials = [];
  let anchor = new THREE.Vector3();
  let normal = new THREE.Vector3(0, 1, 0);
  let offset = 0.5;
  let radius = 0.4;

  const stencilMaterial = (side, op) => new THREE.MeshBasicMaterial({
    colorWrite: false, depthWrite: false, depthTest: false, side,
    stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: op, stencilZFail: op, stencilDepthFail: op, stencilRef: 0,
    clippingPlanes: [plane],
  });

  const clearClipping = () => {
    for (const material of clippedMaterials) {
      material.clippingPlanes = null;
      material.clipShadows = false;
      material.needsUpdate = true;
    }
    clippedMaterials = [];
  };

  const applyPlane = () => {
    const point = anchor.clone().addScaledVector(normal, (offset - 0.5) * 2 * radius);
    plane.setFromNormalAndCoplanarPoint(normal.clone().negate(), point);
    if (cap) {
      cap.position.copy(point);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    }
    requestRender();
  };

  return {
    get active() { return Boolean(organ); },
    get organ() { return organ; },
    get plane() { return plane; },
    eligibility: (id) => WATERTIGHT_ELIGIBILITY[id] || null,
    setActive(nextOrgan, { anchor: nextAnchor, normal: nextNormal, radius: nextRadius, organRoot = null } = {}) {
      this.deactivate();
      if (!nextOrgan) return false;
      const config = SECTION_ORGANS[nextOrgan];
      if (!config) return false;
      organ = nextOrgan;
      anchor = nextAnchor?.clone ? nextAnchor.clone() : new THREE.Vector3(...(nextAnchor || [0, 0, 0]));
      normal = (nextNormal?.clone ? nextNormal.clone() : new THREE.Vector3(...(nextNormal || [0, 1, 0]))).normalize();
      radius = nextRadius || 0.4;
      renderer.localClippingEnabled = true;
      const geometry = proxyGeometry(THREE, config.proxy);
      proxy = new THREE.Group();
      const back = new THREE.Mesh(geometry, stencilMaterial(THREE.BackSide, THREE.IncrementWrapStencilOp));
      const front = new THREE.Mesh(geometry, stencilMaterial(THREE.FrontSide, THREE.DecrementWrapStencilOp));
      back.renderOrder = config.renderOrderBase;
      front.renderOrder = config.renderOrderBase + 1;
      proxy.add(back, front);
      proxy.position.copy(anchor);
      proxy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      group.add(proxy);
      cap = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.4, radius * 2.4), createCapMaterial(THREE, organ));
      cap.material.stencilWrite = true;
      cap.material.stencilRef = 0;
      cap.material.stencilFunc = THREE.NotEqualStencilFunc;
      cap.material.stencilFail = THREE.ReplaceStencilOp;
      cap.material.stencilZFail = THREE.ReplaceStencilOp;
      cap.material.stencilDepthFail = THREE.ReplaceStencilOp;
      cap.renderOrder = config.renderOrderBase + 2;
      group.add(cap);
      group.visible = true;
      if (organRoot) {
        organRoot.traverse((object) => {
          const list = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of list.filter(Boolean)) {
            if (clippedMaterials.includes(material)) continue;
            material.clippingPlanes = [plane];
            material.clipShadows = !isMobile;
            material.needsUpdate = true;
            clippedMaterials.push(material);
          }
        });
      }
      applyPlane();
      return true;
    },
    setOffset(value) {
      offset = Math.min(1, Math.max(0, Number(value) || 0));
      if (organ) applyPlane();
      return offset;
    },
    get offset() { return offset; },
    // Stencil runs only while sectioning is active; one organ at a time.
    render(camera) {
      if (!organ) { renderer.render(scene, camera); return; }
      const previousAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearStencil();
      renderer.render(scene, camera);
      renderer.autoClear = previousAutoClear;
    },
    deactivate() {
      clearClipping();
      group.traverse((object) => {
        object.geometry?.dispose?.();
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.filter(Boolean).forEach((material) => material.dispose?.());
      });
      group.clear();
      group.visible = false;
      proxy = null;
      cap = null;
      organ = null;
      requestRender();
    },
    dispose() {
      this.deactivate();
      scene?.remove(group);
    },
  };
}
