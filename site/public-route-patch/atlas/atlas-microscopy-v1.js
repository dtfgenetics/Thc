// Plant Atlas microscopic scene (spec 14): isolated scene + camera
// (near 0.05, far 50, fov 40), 1 unit = 100 µm by default. Stomata are
// built at 10 µm/unit so an 18-32 µm structure is inspectable; every
// specimen declares its µm-per-unit and the scale bar is computed from it.
// Procedural specimens only; dimensions are unreviewed (see the evidence
// registry). THREE is passed in; scale-bar/spec helpers are Node-testable.

export const MICRO_CAMERA = { fov: 40, near: 0.05, far: 50 };
export const MICRO_SPECIMENS = {
  trichome_bulbous: { label: 'Bulbous trichome', umPerUnit: 100, sizeUm: [25, 45], evidenceId: 'trichomes' },
  trichome_sessile: { label: 'Sessile trichome', umPerUnit: 100, sizeUm: [30, 70], evidenceId: 'trichomes' },
  trichome_capitate: { label: 'Capitate-stalked trichome', umPerUnit: 100, sizeUm: [150, 500], evidenceId: 'trichomes' },
  stomata: { label: 'Stomata', umPerUnit: 10, sizeUm: [18, 32], evidenceId: 'stomata' },
  pollen: { label: 'Pollen', umPerUnit: 100, sizeUm: [20, 35], evidenceId: 'flower_male' },
  root_hair: { label: 'Root hair', umPerUnit: 100, sizeUm: [80, 1500], evidenceId: 'root_hairs' },
};
export const TRICHOME_TYPES = ['trichome_bulbous', 'trichome_sessile', 'trichome_capitate'];
export const MATURATION_STAGES = ['clear', 'cloudy', 'amber'];
export const MATURATION_COLORS = { clear: 0xf4f8e8, cloudy: 0xeef0d8, amber: 0xd99a3d };
const SCALE_STEPS_UM = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

// Pick the nice µm step whose bar lands in 60-140px at the given density.
export function chooseScaleBar(pxPerUm, { minPx = 60, maxPx = 140 } = {}) {
  if (!Number.isFinite(pxPerUm) || pxPerUm <= 0) return null;
  let best = null;
  for (const um of SCALE_STEPS_UM) {
    const px = um * pxPerUm;
    if (px >= minPx && px <= maxPx) return { um, px, label: um >= 1000 ? `${um / 1000} mm` : `${um} µm` };
    if (!best || Math.abs(px - 100) < Math.abs(best.px - 100)) best = { um, px, label: um >= 1000 ? `${um / 1000} mm` : `${um} µm` };
  }
  return best;
}
// px per µm from camera distance: world height at target / viewport px.
export function pxPerUm({ distance, fovDeg = MICRO_CAMERA.fov, viewportHeightPx, umPerUnit = 100 }) {
  if (![distance, fovDeg, viewportHeightPx, umPerUnit].every(Number.isFinite) || distance <= 0 || fovDeg <= 0 || fovDeg >= 180 || viewportHeightPx <= 0 || umPerUnit <= 0) return 0;
  const worldHeight = 2 * distance * Math.tan((fovDeg * Math.PI) / 360);
  const pxPerUnit = viewportHeightPx / worldHeight;
  return pxPerUnit / umPerUnit;
}

// Clean stub when no perf monitor is present (it may land in its own PR).
export function resolvePerfHook(scope = globalThis) {
  const perf = scope?.plantAtlasPerf || scope?.__plantAtlasPerf;
  if (perf && typeof perf.tick === 'function') return perf;
  return { tick() {} };
}

// Counts disposals so switch-away cleanup is verifiable by test.
export function createDisposalLedger() {
  const counts = { geometries: 0, materials: 0, textures: 0, objects: 0 };
  return {
    counts,
    disposeObject(root) {
      const seenGeometry = new Set();
      const seenMaterial = new Set();
      root?.traverse?.((object) => {
        counts.objects += 1;
        if (object.geometry && !seenGeometry.has(object.geometry)) {
          seenGeometry.add(object.geometry);
          object.geometry.dispose?.();
          counts.geometries += 1;
        }
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list.filter(Boolean)) {
          if (seenMaterial.has(material)) continue;
          seenMaterial.add(material);
          for (const value of Object.values(material)) {
            if (value?.isTexture) { value.dispose?.(); counts.textures += 1; }
          }
          material.dispose?.();
          counts.materials += 1;
        }
      });
      return { ...counts };
    },
  };
}

export function createMicroscopicScene(THREE, {
  renderer, materialLibrary = null, requestRender = () => {}, perf = resolvePerfHook(),
} = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a140c, 0.03);
  const camera = new THREE.PerspectiveCamera(MICRO_CAMERA.fov, 1, MICRO_CAMERA.near, MICRO_CAMERA.far);
  camera.position.set(0, 0.6, 6);
  scene.add(new THREE.HemisphereLight(0xfff3d9, 0x24402a, 1.9));
  const key = new THREE.DirectionalLight(0xffe9c4, 3.2);
  key.position.set(3, 5, 4);
  scene.add(key);
  const chamber = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c2f1e, roughness: 0.95 }),
  );
  chamber.rotation.x = -Math.PI / 2;
  chamber.position.y = -1.6;
  chamber.name = 'MacroChamberFloor';
  scene.add(chamber);
  const ledger = createDisposalLedger();
  let current = null;
  let currentId = null;
  let maturation = 'cloudy';

  const glandMaterial = () => new THREE.MeshPhysicalMaterial({
    color: MATURATION_COLORS[maturation], roughness: 0.15, transmission: 0.35,
    transparent: true, opacity: maturation === 'clear' ? 0.65 : 0.92, clearcoat: 0.5,
  });
  const surfaceMaterial = () => materialLibrary?.get('leaf_blade')?.clone?.()
    || new THREE.MeshStandardMaterial({ color: 0x3d7040, roughness: 0.8, side: THREE.DoubleSide });

  const builders = {
    trichome_bulbous() {
      const group = new THREE.Group();
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1125, 24, 18), glandMaterial());
      head.position.y = -1.3625;
      const pedicel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.125, 14), new THREE.MeshStandardMaterial({ color: 0xe8eed2, roughness: 0.55 }));
      pedicel.position.y = -1.5375;
      group.add(head, pedicel);
      return group;
    },
    trichome_sessile() {
      const group = new THREE.Group();
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 28, 20), glandMaterial());
      head.scale.y = 0.35;
      head.position.y = -1.4325;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.08, 20),
        new THREE.MeshStandardMaterial({ color: 0xdfe8c8, roughness: 0.6 }));
      base.position.y = -1.56;
      group.add(head, base);
      return group;
    },
    trichome_capitate() {
      const group = new THREE.Group();
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 2.2, 14),
        new THREE.MeshStandardMaterial({ color: 0xe8eed2, roughness: 0.55 }));
      stalk.position.y = -0.5;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 32, 24), glandMaterial());
      head.position.y = 1.05;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.16, 20),
        new THREE.MeshStandardMaterial({ color: 0xcfe0ae, roughness: 0.5 }));
      disc.position.y = 0.52;
      group.add(stalk, disc, head);
      return group;
    },
    stomata() {
      // 10 µm/unit: a ~25 µm stoma is ~2.5 units long.
      const group = new THREE.Group();
      const surface = new THREE.Mesh(new THREE.PlaneGeometry(7, 5), surfaceMaterial());
      surface.rotation.x = -Math.PI / 2.6;
      group.add(surface);
      for (const side of [-1, 1]) {
        const guard = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.34, 14, 28, Math.PI),
          new THREE.MeshStandardMaterial({ color: 0x57a047, roughness: 0.55 }));
        guard.rotation.z = side > 0 ? 0 : Math.PI;
        guard.rotation.x = -Math.PI / 2.6;
        guard.position.y = 0.12;
        group.add(guard);
      }
      const pore = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.1, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0x10240f, roughness: 0.9 }));
      pore.rotation.z = Math.PI / 2;
      pore.rotation.x = -Math.PI / 2.6;
      pore.position.y = 0.14;
      group.add(pore);
      return group;
    },
    pollen() {
      const group = new THREE.Group();
      const grain = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18),
        new THREE.MeshStandardMaterial({ color: 0xe8d98a, roughness: 0.7 }));
      grain.scale.set(1, 0.92, 1);
      for (let i = 0; i < 3; i += 1) {
        const pore = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8),
          new THREE.MeshStandardMaterial({ color: 0xb89a4a, roughness: 0.8 }));
        const angle = (i / 3) * Math.PI * 2;
        pore.position.set(Math.cos(angle) * 0.15, 0.04, Math.sin(angle) * 0.15);
        group.add(pore);
      }
      group.add(grain);
      camera.position.set(0, 0.2, 1.4);
      return group;
    },
    root_hair() {
      const group = new THREE.Group();
      const root = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 4.6, 20),
        materialLibrary?.get('root_primary')?.clone?.()
        || new THREE.MeshStandardMaterial({ color: 0xe1d0b6, roughness: 0.9 }));
      root.rotation.z = Math.PI / 2.4;
      group.add(root);
      for (let i = 0; i < 26; i += 1) {
        const t = i / 25;
        const hair = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 1.1 + (i % 5) * 0.22, 6),
          new THREE.MeshStandardMaterial({ color: 0xf2e7d2, roughness: 0.85 }));
        hair.position.set(-1.8 + t * 3.4, -0.4 - (i % 3) * 0.25, Math.sin(i * 2.4) * 0.4);
        hair.rotation.z = 0.7 + (i % 4) * 0.16;
        group.add(hair);
      }
      return group;
    },
  };

  return {
    scene,
    camera,
    get currentId() { return currentId; },
    get disposalCounts() { return { ...ledger.counts }; },
    show(id, { maturation: nextMaturation } = {}) {
      if (!MICRO_SPECIMENS[id]) return false;
      if (nextMaturation && MATURATION_STAGES.includes(nextMaturation)) maturation = nextMaturation;
      this.clear();
      camera.position.set(0, 0.6, 6);
      current = builders[id]();
      current.name = `MicroSpecimen:${id}`;
      currentId = id;
      scene.add(current);
      requestRender();
      return true;
    },
    setMaturation(stage) {
      if (!MATURATION_STAGES.includes(stage)) return false;
      maturation = stage;
      if (currentId && TRICHOME_TYPES.includes(currentId)) this.show(currentId);
      requestRender();
      return true;
    },
    scaleBar(viewportHeightPx) {
      const spec = MICRO_SPECIMENS[currentId];
      if (!spec) return null;
      return chooseScaleBar(pxPerUm({
        distance: camera.position.z, fovDeg: camera.getEffectiveFOV(), viewportHeightPx, umPerUnit: spec.umPerUnit,
      }));
    },
    render() {
      perf.tick('micro');
      renderer.render(scene, camera);
    },
    clear() {
      if (!current) return { ...ledger.counts };
      scene.remove(current);
      const counts = ledger.disposeObject(current);
      current = null;
      currentId = null;
      return counts;
    },
    dispose() {
      this.clear();
      ledger.disposeObject(scene);
    },
  };
}
