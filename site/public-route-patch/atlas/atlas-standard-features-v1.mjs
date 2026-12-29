// Plant Atlas standard features: lifecycle timelapse, concept explorer,
// indica/sativa-type morphotype toggle, male/female toggle.
// Zero-dependency native JS. Pure logic is exported for Node tests; the DOM
// mount talks to the 3D renderer and learning panel only through window
// events, so it works (as text + focus) even when WebGL is unavailable:
//   plant-atlas:standard  {t, stage, params, morphotype, sex, concept}
//   plant-atlas:highlight {ids}   related-structure halos in the renderer
//   plant-atlas:focus     {id}    existing camera-focus + selection + panel
// All proportions below are unitless illustrative factors, NOT measurements.
// No citations are claimed here; evidence stays in the learning panel.

export const STAGE_KEYS = ['seed', 'germination', 'seedling', 'vegetative', 'pre_flower', 'flowering', 'senescence'];

// Keyframes at t = i/6. params: shoot/root/leaf/flower/seed relative scale,
// senescence 0..1 colour shift. Interpolated linearly between keyframes.
export const STAGE_KEYFRAMES = [
  { stage: 'seed', label: 'Seed', params: { shoot: 0, root: 0, leaf: 0, flower: 0, seed: 1, senescence: 0 },
    copy: 'A mature achene: a hard pericarp around the embryo and its stored food. Nothing is growing yet — the plant is packed inside the seed.' },
  { stage: 'germination', label: 'Sprouting', params: { shoot: 0.06, root: 0.18, leaf: 0.05, flower: 0, seed: 0.85, senescence: 0 },
    copy: 'Water uptake wakes the embryo. The radicle (first root) emerges first and anchors the plant, then the shoot pushes up carrying the seed leaves.' },
  { stage: 'seedling', label: 'Seedling', params: { shoot: 0.22, root: 0.38, leaf: 0.3, flower: 0, seed: 0, senescence: 0 },
    copy: 'The first true leaves open and start photosynthesis. Roots branch below ground while the young stem adds its first nodes above.' },
  { stage: 'vegetative', label: 'Growing', params: { shoot: 0.68, root: 0.75, leaf: 0.8, flower: 0, seed: 0, senescence: 0 },
    copy: 'Vegetative growth: the shoot apex makes new nodes, internodes lengthen, branches and fan leaves build the canopy, and roots keep pace below.' },
  { stage: 'pre_flower', label: 'Pre-flower', params: { shoot: 0.88, root: 0.9, leaf: 0.95, flower: 0.25, seed: 0, senescence: 0 },
    copy: 'The plant matures and shows its sex at the nodes — small bracts with stigmas on females, pollen sacs on males — before full flowering begins.' },
  { stage: 'flowering', label: 'Flowering', params: { shoot: 1, root: 1, leaf: 1, flower: 1, seed: 0, senescence: 0.25 },
    copy: 'Flowering: female inflorescences pack bracts, stigmas and resinous trichomes; males shed pollen from hanging sacs. Energy shifts from leaves to reproduction.' },
  { stage: 'senescence', label: 'Senescence', params: { shoot: 1, root: 1, leaf: 0.92, flower: 1, seed: 0, senescence: 1 },
    copy: 'Senescence: fan leaves yellow as the plant moves remaining nutrients into seeds and flowers, then the annual life cycle ends.' },
];

export const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

// Interpolated stage params at timelapse position t (0=seed, 1=senescence).
export function paramsAt(t) {
  const x = clamp01(t) * (STAGE_KEYFRAMES.length - 1);
  const i = Math.min(STAGE_KEYFRAMES.length - 2, Math.floor(x));
  const f = x - i;
  const a = STAGE_KEYFRAMES[i].params, b = STAGE_KEYFRAMES[i + 1].params;
  const params = {};
  for (const k of Object.keys(a)) params[k] = a[k] + (b[k] - a[k]) * f;
  // Nearest keyframe names the stage the renderer should show.
  const nearest = STAGE_KEYFRAMES[Math.round(x)];
  return { t: clamp01(t), stage: nearest.stage, label: nearest.label, copy: nearest.copy, params };
}
export const tForStage = (stage) => Math.max(0, STAGE_KEYS.indexOf(stage)) / (STAGE_KEYS.length - 1);

// Illustrative morphotype tendencies only. Real plants vary widely, many
// cultivated plants are hybrids, and leaflet width alone does not identify
// a type. Factors are relative to the built specimen, not measurements.
export const MORPHOTYPES = {
  typical: { label: 'Hybrid', leafletWidth: 1, stature: 1, internode: 1, spread: 1,
    copy: 'The built specimen as modelled, with no morphotype adjustment.' },
  indica: { label: 'Indica', leafletWidth: 1.35, stature: 0.82, internode: 0.78, spread: 1.12,
    copy: 'Indica-type tendency (illustrative): broader leaflets, shorter internodes and a shorter, bushier stature. Real plants vary and many are hybrids — leaflet width alone does not identify a type.' },
  sativa: { label: 'Sativa', leafletWidth: 0.68, stature: 1.18, internode: 1.28, spread: 0.9,
    copy: 'Sativa-type tendency (illustrative): narrower leaflets, longer internodes and a taller, more open stature. Real plants vary and many are hybrids — leaflet width alone does not identify a type.' },
};

// Cannabis is typically dioecious: separate male and female plants.
// Female flowers are modelled geometry; bract/stigma are marker locations.
// Male pollen sacs are an illustrative proxy cluster, not a scan.
export const SEXES = {
  female: { label: 'Female', focusId: 'pistillate-flower',
    copy: 'Female: bracts wrap each ovary and paired stigmas (the hairs) reach out to catch pollen. The gold rings on single bracts and stigmas are markers — tap a flower cluster to see the picture and details.' },
  male: { label: 'Male', focusId: 'reproductive-biology',
    copy: 'Male: clusters of pollen sacs hang at the joints and open to shed pollen — no bracts or stigma hairs. The sacs are an illustrative proxy, drawn simply; tap one to see the picture.' },
};

// Concepts highlight every related structure at once; chips focus one and
// open its learning panel. Ids are hotspot ids from hotspots-v4.json.
export const CONCEPTS = [
  { id: 'photosynthesis', label: 'Photosynthesis — leaves making food',
    structures: ['leaf-module', 'leaflet', 'leaf-blade', 'leaf-margin', 'stomatal-surface', 'petiole'],
    copy: 'Fan leaves capture light; stomata trade CO₂ for water vapour, and petioles hold each blade in the light while connecting it to the stem.' },
  { id: 'water-transport', label: 'Water transport — roots to leaves',
    structures: ['root-system', 'fine-roots', 'root-tip', 'xylem-pathway', 'stem-vascular', 'leaf-venation'],
    copy: 'Fine roots and root tips absorb water and ions; xylem carries them up the stem and out through leaf veins to every leaflet.' },
  { id: 'sugar-transport', label: 'Sugar transport — source to sink',
    structures: ['leaf-module', 'phloem-pathway', 'stem-vascular', 'axillary-bud', 'flower-anatomy'],
    copy: 'Leaves are sources of sugar; phloem redistributes it to sinks — growing buds, roots and flowers — wherever the plant is building.' },
  { id: 'reproduction', label: 'Reproduction — flowers to seed',
    structures: ['preflower-site', 'pistillate-flower', 'bract', 'stigma', 'ovary-ovule', 'inflorescence-axis', 'reproductive-biology', 'trichomes-resin'],
    copy: 'Sex shows first at preflower sites. On females, stigmas catch pollen for the ovule inside each bract; fertilisation starts seed development.' },
  { id: 'growth-branching', label: 'Growth & branching — nodes and buds',
    structures: ['apical-meristem', 'axillary-bud', 'nodes-branching', 'internode', 'stem-vascular'],
    copy: 'The shoot apex adds nodes; internodes space them out, and axillary buds at each node can grow into branches.' },
  { id: 'resin-trichomes', label: 'Resin & trichomes',
    structures: ['trichomes-resin', 'capitate-stalked-trichome', 'trichome-gland-head', 'trichome-stalk', 'bract', 'sugar-leaf'],
    copy: 'Resin glands — a tiny stalk with a round head — coat the bracts and sugar leaves. They are microscopic: the gold rings only mark where they are, and the pictures show them enlarged.' },
  { id: 'roots-uptake', label: 'Roots & uptake',
    structures: ['root-system', 'root-crown', 'lateral-root', 'fine-roots', 'root-tip'],
    copy: 'The root crown anchors stem to root; lateral and fine roots explore the soil, and growing root tips do most of the absorbing.' },
  { id: 'genetics-environment', label: 'Genetics × environment — same plant, different look',
    structures: ['leaf-module', 'leaflet', 'internode', 'flower-anatomy'],
    copy: 'Genes set the range and the environment pushes the plant inside it: cold can bring purple colour, low light stretches internodes, drought yellows leaves. The gallery pictures for these parts include generated environment comparisons — illustrative, not measured trials.' },
  { id: 'lifecycle', label: 'Lifecycle — seed to senescence',
    structures: ['apical-meristem', 'leaf-module', 'preflower-site', 'flower-anatomy', 'ovary-ovule'],
    copy: 'One annual cycle: seed, sprout, seedling, vegetative growth, pre-flower, flowering, senescence. Press play on the timelapse to watch the stages change.' },
];
export const conceptById = (id) => CONCEPTS.find((c) => c.id === id) ?? null;

// Combined renderer state for one UI state. Pure; unit-tested.
export function standardState({ t = tForStage('flowering'), morphotype = 'typical', sex = 'female', concept = null } = {}) {
  const at = paramsAt(t);
  const m = MORPHOTYPES[morphotype] ?? MORPHOTYPES.typical;
  return {
    t: at.t, stage: at.stage, stageLabel: at.label, stageCopy: at.copy,
    morphotype: MORPHOTYPES[morphotype] ? morphotype : 'typical',
    sex: SEXES[sex] ? sex : 'female',
    concept: conceptById(concept)?.id ?? null,
    params: {
      ...at.params,
      leafletWidth: m.leafletWidth, stature: m.stature,
      internode: m.internode, spread: m.spread,
    },
  };
}

const STYLE = `
.atlas-standard{border:1px solid var(--atlas-line,#2a3d2c);border-radius:20px;padding:18px;margin:22px 0;background:var(--atlas-panel,rgba(10,24,14,.6));color:inherit}
.atlas-standard h2{margin:0 0 4px;font-size:1.15rem}
.atlas-standard .atlas-std-grid{display:grid;gap:18px}
@media(min-width:821px){.atlas-standard .atlas-std-grid{grid-template-columns:1.2fr .8fr}}
.atlas-standard label{font-weight:600;display:block;margin-bottom:6px}
.atlas-standard button,.atlas-standard select{min-height:44px;min-width:44px;padding:8px 14px;border-radius:999px;border:1px solid rgba(232,201,106,.5);background:rgba(8,20,12,.85);color:#e8f2e4;cursor:pointer;touch-action:manipulation;font:inherit}
.atlas-standard select{border-radius:12px;width:100%}
.atlas-standard button[aria-pressed="true"]{background:#2c5a34;border-color:#9fe870}
.atlas-standard button:focus-visible,.atlas-standard select:focus-visible,.atlas-standard input:focus-visible{outline:3px solid #9fe870;outline-offset:2px}
.atlas-standard .atlas-std-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.atlas-standard input[type="range"]{flex:1 1 180px;min-height:44px;accent-color:#9fe870}
.atlas-standard .atlas-std-stage{font-size:1.05rem;font-weight:700}
.atlas-standard .atlas-std-copy{margin:6px 0;line-height:1.6}
.atlas-standard .atlas-std-note{font-size:.85rem;opacity:.85;line-height:1.55}
.atlas-standard .atlas-std-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
@media(max-width:820px){.atlas-standard{padding:14px}.atlas-standard .atlas-std-row button{flex:1 1 auto}}
/* Learning panel stays in-flow (desktop inspector side column, mobile below
   the viewport): a fixed/sticky overlay intercepts structure-switch clicks. */
@media(prefers-reduced-motion:reduce){.atlas-standard *{transition:none!important}}
`;

export function mountStandardFeatures(host, { labels = {}, durationMs = 14000, now = () => performance.now(),
  raf = (cb) => requestAnimationFrame(cb), cancelRaf = (id) => cancelAnimationFrame(id) } = {}) {
  if (!document.querySelector('style[data-atlas-standard]')) {
    const style = document.createElement('style');
    style.dataset.atlasStandard = ''; style.textContent = STYLE;
    document.head.appendChild(style);
  }
  const state = { t: tForStage('flowering'), morphotype: 'typical', sex: 'female', concept: null, playing: false };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  host.replaceChildren();
  host.append(el('h2', null, 'Explore the plant'));
  host.append(el('p', 'atlas-std-note',
    'Tip: drag the plant to turn it. Click a part to learn what it does. ' +
    'Use the simple choices below — plant type, sex, and growth stage. Sizes and shapes are illustrative, not measurements of a real plant.'));
  const grid = el('div', 'atlas-std-grid'); host.append(grid);

  // --- Timelapse ---
  const tl = el('div', 'atlas-std-timelapse');
  const tlLabel = el('label', null, 'Lifecycle timelapse — seed to senescence');
  tlLabel.htmlFor = 'atlas-std-scrub';
  const tlRow = el('div', 'atlas-std-row');
  const play = el('button', null, '▶ Play'); play.type = 'button';
  play.setAttribute('aria-label', 'Play lifecycle timelapse');
  const scrub = document.createElement('input');
  scrub.type = 'range'; scrub.id = 'atlas-std-scrub'; scrub.min = '0'; scrub.max = '1000';
  scrub.value = String(Math.round(state.t * 1000));
  scrub.setAttribute('aria-label', 'Lifecycle stage, seed to senescence');
  const stageName = el('p', 'atlas-std-stage'); stageName.setAttribute('aria-live', 'polite');
  const stageCopy = el('p', 'atlas-std-copy');
  tlRow.append(play, scrub); tl.append(tlLabel, tlRow, stageName, stageCopy);

  // --- Concepts ---
  const conceptBox = el('div');
  const cLabel = el('label', null, 'Learn a topic — light up the related parts');
  cLabel.htmlFor = 'atlas-std-concept';
  const select = document.createElement('select'); select.id = 'atlas-std-concept';
  const none = el('option', null, 'Choose a topic…'); none.value = ''; select.append(none);
  for (const c of CONCEPTS) { const o = el('option', null, c.label); o.value = c.id; select.append(o); }
  const conceptCopy = el('p', 'atlas-std-copy');
  const chips = el('div', 'atlas-std-chips');
  conceptBox.append(cLabel, select, conceptCopy, chips);

  // --- Toggles ---
  const toggleBox = el('div');
  const morphLabel = el('label', null, 'Plant type');
  const morphRow = el('div', 'atlas-std-row'); morphRow.setAttribute('role', 'group');
  morphRow.setAttribute('aria-label', 'Plant type');
  const morphButtons = ['indica','typical','sativa'].map((id) => { const m = MORPHOTYPES[id];
    const b = el('button', null, m.label); b.type = 'button'; b.dataset.morphotype = id;
    b.setAttribute('aria-pressed', String(id === state.morphotype));
    b.addEventListener('click', () => setMorphotype(id));
    morphRow.append(b); return b;
  });
  const morphCopy = el('p', 'atlas-std-copy', MORPHOTYPES.typical.copy);
  const sexLabel = el('label', null, 'Sex');
  const sexRow = el('div', 'atlas-std-row'); sexRow.setAttribute('role', 'group');
  sexRow.setAttribute('aria-label', 'Plant sex');
  const sexButtons = Object.entries(SEXES).map(([id, s]) => {
    const b = el('button', null, s.label); b.type = 'button'; b.dataset.sex = id;
    b.setAttribute('aria-pressed', String(id === state.sex));
    b.addEventListener('click', () => setSex(id));
    sexRow.append(b); return b;
  });
  const sexCopy = el('p', 'atlas-std-copy', SEXES.female.copy);
  const stageLabel = el('label', null, 'Growth stage');
  const stageRow = el('div', 'atlas-std-row'); stageRow.setAttribute('role', 'group');
  stageRow.setAttribute('aria-label', 'Growth stage');
  const stageButtons = [['seedling','Seedling'],['vegetative','Veg'],['flowering','Flower']].map(([id,label]) => {
    const b = el('button', null, label); b.type = 'button'; b.dataset.stage = id;
    b.setAttribute('aria-pressed', String(id === 'flowering'));
    b.addEventListener('click', () => { stopPlay(); setT(tForStage(id)); });
    stageRow.append(b); return b;
  });
  const howTo = el('p', 'atlas-std-note', 'How to explore: drag to rotate — dragging will not open a part. Click or tap a part once to open its explanation. Press × or Escape to close it.');
  toggleBox.append(morphLabel, morphRow, morphCopy, sexLabel, sexRow, sexCopy, stageLabel, stageRow, howTo);

  const right = el('div'); right.append(tl, conceptBox);
  grid.append(toggleBox, right);

  let lastStage = null;
  function emit() {
    const s = standardState(state);
    if (s.stage !== lastStage) { lastStage = s.stage; stageName.textContent = s.stageLabel; stageCopy.textContent = s.stageCopy; }
    scrub.value = String(Math.round(s.t * 1000));
    scrub.setAttribute('aria-valuetext', s.stageLabel);
    stageButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stage === s.stage)));
    window.plantAtlasContext?.set({ stage: s.stage, sex: s.sex,
      morphotype: { indica: 'indica_leaning', typical: 'hybrid', sativa: 'sativa_leaning' }[s.morphotype] });
    window.dispatchEvent(new CustomEvent('plant-atlas:standard', { detail: s }));
    return s;
  }
  const focus = (id) => window.dispatchEvent(new CustomEvent('plant-atlas:focus', { detail: { id } }));

  function setT(t) { state.t = clamp01(t); emit(); }
  let rafId = null, playStart = 0, playFrom = 0;
  function stopPlay() {
    state.playing = false; play.textContent = '▶ Play';
    play.setAttribute('aria-label', 'Play lifecycle timelapse');
    if (rafId !== null) cancelRaf(rafId); rafId = null;
  }
  function tick(ts) {
    if (!state.playing) return;
    const t = playFrom + (ts - playStart) / durationMs;
    if (t >= 1) { setT(1); stopPlay(); return; }
    setT(t); rafId = raf(tick);
  }
  play.addEventListener('click', () => {
    if (state.playing) { stopPlay(); return; }
    if (state.t >= 1) state.t = 0; // replay from seed
    state.playing = true; play.textContent = '⏸ Pause';
    play.setAttribute('aria-label', 'Pause lifecycle timelapse');
    playStart = now(); playFrom = state.t; rafId = raf(tick);
  });
  scrub.addEventListener('input', () => { stopPlay(); setT(Number(scrub.value) / 1000); });

  function setConcept(id) {
    state.concept = conceptById(id)?.id ?? null;
    select.value = state.concept ?? '';
    const c = conceptById(state.concept);
    conceptCopy.textContent = c ? c.copy : '';
    chips.replaceChildren();
    window.dispatchEvent(new CustomEvent('plant-atlas:highlight', { detail: { ids: c ? [...c.structures] : [] } }));
    if (c) {
      for (const sid of c.structures) {
        const b = el('button', null, labels[sid] ?? sid); b.type = 'button'; b.dataset.structure = sid;
        b.addEventListener('click', () => focus(sid));
        chips.append(b);
      }
      focus(c.structures[0]); // camera + inspector + learning panel
    }
    emit();
  }
  select.addEventListener('change', () => setConcept(select.value));

  function setMorphotype(id) {
    if (!MORPHOTYPES[id]) return;
    state.morphotype = id;
    morphButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.morphotype === id)));
    morphCopy.textContent = MORPHOTYPES[id].copy;
    emit(); focus('leaflet');
  }
  function setSex(id) {
    if (!SEXES[id]) return;
    state.sex = id;
    sexButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sex === id)));
    sexCopy.textContent = SEXES[id].copy;
    emit(); focus(SEXES[id].focusId);
  }

  // Stage buttons in the specimen controls stay in sync with the scrubber.
  const onStage = (e) => {
    const stage = e.detail?.stage;
    if (!STAGE_KEYS.includes(stage) || state.playing) return;
    if (paramsAt(state.t).stage !== stage) setT(tForStage(stage));
  };
  window.addEventListener('plant-atlas:stage', onStage);

  emit(); // sync renderer to flowering/female/typical defaults
  return { state, setT, setConcept, setMorphotype, setSex, stopPlay,
    dispose() { stopPlay(); window.removeEventListener('plant-atlas:stage', onStage); host.replaceChildren(); } };
}
