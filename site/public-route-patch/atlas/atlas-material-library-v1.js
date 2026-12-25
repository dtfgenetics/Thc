// Plant Atlas material library: 10 named presets that merge with the
// existing procedural textures (never replace them, so the v4.3 specimen
// look does not regress). Desktop gets MeshPhysicalMaterial with
// translucency; mobile gets MeshStandardMaterial. THREE is passed in.

export const MATERIAL_PRESETS = {
  leaf_blade: { color: 0xd7e8c8, roughness: 1, texture: 'leaf', relief: 'leafRelief', normal: 'leafNormal', side: 'double', thickness: 0.32, sheen: 0.55 },
  leaf_vein: { color: 0xcdeaab, roughness: 0.6, texture: null },
  stem_bark: { color: 0x8a7a5c, roughness: 0.92, texture: 'stem', relief: 'stemRelief', normal: 'stemNormal' },
  stem_green: { color: 0x758d58, roughness: 0.72, texture: 'stem', relief: 'stemRelief', normal: 'stemNormal' },
  bract_female: { color: 0xdce8c4, roughness: 1, texture: 'flower', relief: 'flowerRelief', normal: 'flowerNormal', sheen: 0.7 },
  stigma_young: { color: 0xf7ead2, roughness: 0.42, sheen: 0.8 },
  stigma_mature: { color: 0xc97a3d, roughness: 0.5, sheen: 0.5 },
  root_primary: { color: 0xe1d0b6, roughness: 0.93, texture: 'root', relief: 'rootRelief', normal: 'rootNormal' },
  root_fine: { color: 0xf2e7d2, roughness: 0.88, texture: 'root', relief: 'rootRelief', normal: 'rootNormal' },
  seed_pericarp: { color: 0x9a7d55, roughness: 0.62, texture: 'root' },
};
export const PRESET_NAMES = Object.keys(MATERIAL_PRESETS);

const STAGE_SENESCENCE = { senescence: 1, flowering: 0.25 };
const STAGE_MATURITY = {
  seed: 0, germination: 0.05, seedling: 0.2, vegetative: 0.45,
  pre_flower: 0.7, flowering: 1, senescence: 1,
};

export function createMaterialLibrary(THREE, { tier = 'desktop', textures = {}, reducedMotion = false } = {}) {
  let currentTier = tier === 'mobile' ? 'mobile' : 'desktop';
  const materials = new Map();
  const baseColors = new Map();
  let senescence = 0;
  let senescenceTarget = 0;
  let maturity = 1;
  let maturityTarget = 1;

  const build = (name) => {
    const preset = MATERIAL_PRESETS[name];
    if (!preset) throw new RangeError(`Unknown material preset: ${name}`);
    const params = {
      color: preset.color,
      roughness: preset.roughness,
      metalness: 0,
    };
    if (preset.texture && textures[preset.texture]) params.map = textures[preset.texture];
    if (preset.relief && textures[preset.relief]) { params.bumpMap = textures[preset.relief]; params.bumpScale = 0.006; }
    if (preset.normal && textures[preset.normal]) {
      params.normalMap = textures[preset.normal];
      params.normalScale = new THREE.Vector2(0.6, 0.6);
    }
    if (preset.side === 'double') params.side = THREE.DoubleSide;
    let material;
    if (currentTier === 'desktop') {
      material = new THREE.MeshPhysicalMaterial({
        ...params,
        clearcoat: 0.14,
        clearcoatRoughness: 0.5,
        sheen: preset.sheen || 0,
        sheenRoughness: 0.55,
        ...(preset.thickness ? {
          thickness: preset.thickness,
          attenuationColor: new THREE.Color(0x7fb85a),
          attenuationDistance: 0.55,
        } : {}),
      });
    } else {
      material = new THREE.MeshStandardMaterial(params);
    }
    material.name = `AtlasMaterial:${name}`;
    material.userData = material.userData || {};
    material.userData.preset = name;
    baseColors.set(name, new THREE.Color(preset.color));
    return material;
  };

  const applySenescence = () => {
    const leaf = materials.get('leaf_blade');
    if (leaf) leaf.color.copy(baseColors.get('leaf_blade')).lerp(new THREE.Color(0xd8c96a), senescence * 0.75);
    const young = materials.get('stigma_young');
    if (young) young.color.copy(baseColors.get('stigma_young')).lerp(new THREE.Color(0xc97a3d), Math.max(senescence, maturity * 0.6));
    const bract = materials.get('bract_female');
    if (bract) bract.color.copy(baseColors.get('bract_female')).lerp(new THREE.Color(0xcbb877), senescence * 0.45);
  };

  return {
    get tier() { return currentTier; },
    get(name) {
      if (!materials.has(name)) materials.set(name, build(name));
      return materials.get(name);
    },
    has: (name) => PRESET_NAMES.includes(name),
    // Rebuild presets in the other tier class, preserving senescence.
    setTier(next) {
      const normalized = next === 'mobile' ? 'mobile' : 'desktop';
      if (normalized === currentTier) return false;
      currentTier = normalized;
      for (const material of materials.values()) material.dispose?.();
      materials.clear();
      return true;
    },
    setSenescenceFactor(factor) {
      senescenceTarget = Math.min(1, Math.max(0, Number(factor) || 0));
      if (reducedMotion) { senescence = senescenceTarget; applySenescence(); }
    },
    // Developmental interpolation target for a stage change; tick() eases
    // toward it unless reduced motion asked for an instant change.
    applyStage(stage) {
      maturityTarget = STAGE_MATURITY[stage] ?? 1;
      this.setSenescenceFactor(STAGE_SENESCENCE[stage] ?? 0);
      if (reducedMotion) { maturity = maturityTarget; applySenescence(); }
    },
    tick(dtSeconds = 0.016) {
      const step = reducedMotion ? 1 : Math.min(1, dtSeconds * 2.2);
      let moving = false;
      if (Math.abs(senescenceTarget - senescence) > 0.001) {
        senescence += (senescenceTarget - senescence) * step;
        moving = true;
      }
      if (Math.abs(maturityTarget - maturity) > 0.001) {
        maturity += (maturityTarget - maturity) * step;
        moving = true;
      }
      if (moving) applySenescence();
      return moving;
    },
    get senescenceFactor() { return senescence; },
    get maturityFactor() { return maturity; },
    dispose() {
      for (const material of materials.values()) material.dispose?.();
      materials.clear();
    },
    get size() { return materials.size; },
  };
}
