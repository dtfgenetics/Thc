// Plant Atlas plain-language controls: stage picker, Whole/Isolate/
// Exploded, Cutaway toggle + slider, Microscope view, evidence badge HUD
// and µm scale bar. All targets >=44px; styles are injected once so the
// V5 stylesheet content-version contract is untouched.
import { STAGES, STAGE_LABELS, MODES, MODE_LABELS, TIER_LABELS } from './atlas-specimen-controller-v1.js';
import { MICRO_SPECIMENS, MATURATION_STAGES } from './atlas-microscopy-v1.js';

const STYLE = `
.atlas-specimen-controls{position:absolute;z-index:8;left:12px;top:12px;max-width:min(92%,560px);
  display:flex;flex-direction:column;gap:6px;font-size:.8rem;color:#e8f2e4}
.atlas-specimen-controls .atlas-control-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.atlas-specimen-controls button{min-height:44px;min-width:44px;padding:8px 12px;border-radius:999px;
  border:1px solid rgba(232,201,106,.45);background:rgba(8,20,12,.82);color:#e8f2e4;cursor:pointer;
  touch-action:manipulation}
.atlas-specimen-controls button[aria-pressed="true"]{background:#2c5a34;border-color:#9fe870}
.atlas-specimen-controls button:focus-visible,.atlas-annotation-marker:focus-visible{outline:3px solid #9fe870;outline-offset:2px;border-radius:999px}
.atlas-specimen-controls input[type="range"]{min-height:44px;flex:1 1 140px;accent-color:#9fe870}
.atlas-evidence-hud{padding:6px 10px;border-radius:10px;background:rgba(8,20,12,.82);
  border:1px solid rgba(232,201,106,.35)}
.atlas-annotation-layer{position:absolute;inset:0;z-index:7;pointer-events:none;overflow:hidden}
.atlas-annotation-marker{position:absolute;left:0;top:0;width:44px;height:44px;min-width:44px;min-height:44px;border:0;background:transparent;
  pointer-events:auto;cursor:pointer;touch-action:manipulation;padding:0}
.atlas-annotation-ring{position:absolute;inset:12px;border:3px solid #e8c96a;border-radius:50%;
  background:rgba(10,20,13,.55)}
.atlas-annotation-dot{position:absolute;left:50%;top:50%;width:10px;height:10px;border-radius:50%;
  background:var(--tier,#e8b64c);transform:translate(-50%,-50%)}
.atlas-annotation-marker.is-active .atlas-annotation-ring{border-color:#9fe870}
.atlas-annotation-popover{position:absolute;z-index:9;right:12px;top:12px;max-width:min(320px,88%);
  padding:14px;border-radius:14px;background:rgba(8,20,12,.94);color:#e8f2e4;
  border:1px solid rgba(232,201,106,.5)}
.atlas-annotation-popover button{min-height:44px;min-width:44px;padding:8px 12px;border-radius:999px;
  border:1px solid rgba(232,201,106,.45);background:rgba(20,40,24,.9);color:#e8f2e4;cursor:pointer}
.atlas-tier-badge{padding:2px 8px;border-radius:999px;border:1px solid var(--tier);color:var(--tier)}
.atlas-context-banner{position:absolute;z-index:10;left:50%;top:16px;transform:translateX(-50%);
  padding:10px 16px;border-radius:999px;background:rgba(60,30,8,.92);color:#ffe9c4}
.atlas-scale-bar{position:absolute;z-index:8;right:16px;bottom:16px;color:#e8f2e4;font-size:.75rem;
  text-align:center}
.atlas-scale-bar .atlas-scale-line{height:4px;background:#e8f2e4;border-radius:2px;margin-bottom:3px}
@media (max-width:820px){
  .atlas-specimen-controls{left:8px;top:8px;max-width:calc(100% - 158px)}
  .atlas-specimen-controls .atlas-stage-row{flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}
  .atlas-specimen-controls .atlas-stage-row button{flex:0 0 auto}
  .atlas-evidence-hud{font-size:.78rem}
}
@media (prefers-reduced-motion: reduce){.atlas-annotation-marker{transition:none}}
`;

export function buildSpecimenControls(host, {
  controller, onCutaway = () => {}, onMicroscope = () => {}, evidenceFor = () => null,
} = {}) {
  if (!document.querySelector('style[data-atlas-specimen-ui]')) {
    const style = document.createElement('style');
    style.dataset.atlasSpecimenUi = '';
    style.textContent = STYLE;
    document.head.appendChild(style);
  }
  const root = document.createElement('div');
  root.className = 'atlas-specimen-controls';
  root.dataset.atlasSpecimenControls = '';

  const stageRow = document.createElement('div');
  stageRow.className = 'atlas-control-row atlas-stage-row';
  stageRow.setAttribute('role', 'group');
  stageRow.setAttribute('aria-label', 'Growth stage');
  const stageButtons = STAGES.map((stage) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = STAGE_LABELS[stage];
    button.dataset.stage = stage;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => controller.setStage(stage));
    stageRow.appendChild(button);
    return button;
  });

  const modeRow = document.createElement('div');
  modeRow.className = 'atlas-control-row';
  modeRow.setAttribute('role', 'group');
  modeRow.setAttribute('aria-label', 'View mode');
  const modeButtons = MODES.map((mode) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = { whole: 'Whole plant', isolated: 'One part', exploded: 'Spread out' }[mode] ?? MODE_LABELS[mode];
    button.dataset.mode = mode;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => controller.setMode(mode));
    modeRow.appendChild(button);
    return button;
  });

  const cutRow = document.createElement('div');
  cutRow.className = 'atlas-control-row';
  const cutToggle = document.createElement('button');
  cutToggle.type = 'button';
  cutToggle.textContent = 'Cut open';
  cutToggle.dataset.cutawayToggle = '';
  cutToggle.setAttribute('aria-pressed', 'false');
  const cutSlider = document.createElement('input');
  cutSlider.type = 'range';
  cutSlider.min = '0';
  cutSlider.max = '100';
  cutSlider.value = '50';
  cutSlider.dataset.cutawaySlider = '';
  cutSlider.setAttribute('aria-label', 'How deep to cut');
  cutSlider.disabled = true;
  cutToggle.addEventListener('click', () => {
    const next = !controller.state.sectioningActive;
    if (controller.setSectioning(next)) onCutaway(controller.state);
  });
  cutSlider.addEventListener('input', () => onCutaway(controller.state, Number(cutSlider.value) / 100));
  cutRow.append(cutToggle, cutSlider);

  const microRow = document.createElement('div');
  microRow.className = 'atlas-control-row';
  const microToggle = document.createElement('button');
  microToggle.type = 'button';
  microToggle.textContent = 'Close-up view';
  microToggle.dataset.microscopeToggle = '';
  microToggle.setAttribute('aria-pressed', 'false');
  const microChoices = document.createElement('span');
  microChoices.className = 'atlas-control-row';
  microChoices.hidden = true;
  for (const [id, spec] of Object.entries(MICRO_SPECIMENS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = spec.label;
    button.dataset.microSpecimen = id;
    button.addEventListener('click', () => { controller.setMicroscope(id); onMicroscope(id); });
    microChoices.appendChild(button);
  }
  for (const stage of MATURATION_STAGES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = stage[0].toUpperCase() + stage.slice(1);
    button.dataset.maturation = stage;
    button.addEventListener('click', () => onMicroscope(controller.state.microscope, stage));
    microChoices.appendChild(button);
  }
  const microBack = document.createElement('button');
  microBack.type = 'button';
  microBack.textContent = 'Back to whole plant';
  microBack.dataset.microscopeBack = '';
  microBack.hidden = true;
  microToggle.addEventListener('click', () => {
    const open = microChoices.hidden;
    microChoices.hidden = !open;
    microBack.hidden = !open;
    microToggle.setAttribute('aria-pressed', String(open));
    if (open) { controller.setMicroscope('trichome_capitate'); onMicroscope('trichome_capitate'); }
    else { controller.setMicroscope(null); onMicroscope(null); }
  });
  microBack.addEventListener('click', () => microToggle.click());
  microRow.append(microToggle, microChoices, microBack);

  const hud = document.createElement('div');
  hud.className = 'atlas-evidence-hud';
  hud.dataset.evidenceHud = '';
  hud.setAttribute('aria-live', 'polite');

  const scaleBar = document.createElement('div');
  scaleBar.className = 'atlas-scale-bar';
  scaleBar.dataset.scaleBar = '';
  scaleBar.hidden = true;
  scaleBar.innerHTML = '<div class="atlas-scale-line"></div><span></span>';
  host.appendChild(scaleBar);

  // Few clear choices first: growth stage stays visible; view tools and the
  // evidence line sit behind one plain "More views" button so the plant is
  // not covered by controls (especially on phones).
  const moreToggle = document.createElement('button');
  moreToggle.type = 'button';
  moreToggle.textContent = 'More views';
  moreToggle.dataset.moreViewsToggle = '';
  moreToggle.setAttribute('aria-expanded', 'false');
  const moreBox = document.createElement('div');
  moreBox.className = 'atlas-more-views';
  moreBox.hidden = true;
  moreBox.append(modeRow, cutRow, microRow, hud);
  moreToggle.addEventListener('click', () => {
    moreBox.hidden = !moreBox.hidden;
    moreToggle.setAttribute('aria-expanded', String(!moreBox.hidden));
    moreToggle.textContent = moreBox.hidden ? 'More views' : 'Fewer views';
  });
  const moreRow = document.createElement('div');
  moreRow.className = 'atlas-control-row';
  moreRow.append(moreToggle);
  root.append(stageRow, moreRow, moreBox);
  host.appendChild(root);

  return {
    root,
    sync(state) {
      stageButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stage === state.stage)));
      modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
      cutToggle.setAttribute('aria-pressed', String(state.sectioningActive));
      cutSlider.disabled = !state.sectioningActive;
      const entry = state.activeStructureId ? evidenceFor(state.activeStructureId) : null;
      const tierPlain = { measured: 'Measured on real plants', supported_representation: 'Backed by published sources', illustrative_approximation: 'Illustrative, not measured' }[entry?.evidenceTier];
      const reviewPlain = { approved: 'checked by a person', in_review: 'being checked', unreviewed: 'not yet checked by a person' }[entry?.reviewStatus ?? 'unreviewed'];
      hud.textContent = entry
        ? `How sure are we? ${tierPlain || TIER_LABELS[entry.evidenceTier] || entry.evidenceTier} · ${reviewPlain}. Sources are in the panel below.`
        : 'Tap a gold ring on the plant to learn about that part.';
      scaleBar.hidden = !state.microscope;
    },
    setScaleBar(bar) {
      if (!bar) { scaleBar.hidden = true; return; }
      scaleBar.hidden = false;
      scaleBar.querySelector('.atlas-scale-line').style.width = `${Math.round(bar.px)}px`;
      scaleBar.querySelector('span').textContent = bar.label;
    },
    dispose() { root.remove(); scaleBar.remove(); },
  };
}
