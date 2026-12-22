/**
 * THC Arcade Core — UI stylesheet.
 *
 * Injected into the Shadow Root by UiManager.
 * All selectors are scoped to the shadow tree; nothing leaks into WordPress.
 *
 * Accessibility invariants:
 *  - Text sizes use rem/em so browser zoom and user font-size preferences work.
 *  - Interactive controls honour --thc-ac-control-scale (default 1).
 *  - Safe-area insets are respected on all overlay edges.
 *  - Reduced motion, high contrast and forced-colors are all handled.
 *  - Layout reflows for portrait, landscape, and short viewports.
 */

export const UI_CSS = `
:host {
  all: initial;
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  contain: layout style;
}

:host([hidden]) { display: none; }

/* ---------- Root container ---------- */

.thc-ac-root {
  --thc-ac-bg: #07120b;
  --thc-ac-panel-bg: #0f2218;
  --thc-ac-panel-bg-2: #0a1811;
  --thc-ac-border: rgba(120, 255, 160, 0.28);
  --thc-ac-border-strong: rgba(120, 255, 160, 0.55);
  --thc-ac-text: #f2fff6;
  --thc-ac-text-dim: #a4c9b3;
  --thc-ac-accent: #8dffb0;
  --thc-ac-accent-strong: #6ee89a;
  --thc-ac-accent-ink: #041208;
  --thc-ac-danger: #ff8686;
  --thc-ac-danger-bg: #4a1717;
  --thc-ac-warn: #ffd47a;

  --thc-ac-control-scale: 1;
  --thc-ac-control-min-h: calc(2.75rem * var(--thc-ac-control-scale));
  --thc-ac-control-pad-v: calc(0.65rem * var(--thc-ac-control-scale));
  --thc-ac-control-pad-h: calc(1.05rem * var(--thc-ac-control-scale));
  --thc-ac-radius: 0.65rem;
  --thc-ac-radius-lg: 1.1rem;

  --thc-ac-joystick-size: calc(7.25rem * var(--thc-ac-control-scale));
  --thc-ac-joystick-knob: calc(3rem * var(--thc-ac-control-scale));

  --thc-ac-font-base: 1rem;
  --thc-ac-font-sm: 0.8125rem;
  --thc-ac-font-lg: 1.25rem;
  --thc-ac-font-title: clamp(1.35rem, 4.5vw, 2rem);

  --thc-ac-safe-top: env(safe-area-inset-top, 0px);
  --thc-ac-safe-right: env(safe-area-inset-right, 0px);
  --thc-ac-safe-bottom: env(safe-area-inset-bottom, 0px);
  --thc-ac-safe-left: env(safe-area-inset-left, 0px);

  position: relative;
  width: 100%;
  height: 100%;
  min-height: 20rem;
  overflow: hidden;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font-size: var(--thc-ac-font-base);
  line-height: 1.45;
  color: var(--thc-ac-text);
  background: radial-gradient(120% 100% at 50% 0%, #0e2719 0%, var(--thc-ac-bg) 60%);
  box-sizing: border-box;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  isolation: isolate;
}

.thc-ac-root *,
.thc-ac-root *::before,
.thc-ac-root *::after { box-sizing: border-box; }

.thc-ac-root [hidden] { display: none !important; }

/* ---------- Layers ---------- */

.thc-ac-game-layer {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
}

.thc-ac-game-layer > canvas,
.thc-ac-game-layer > svg {
  display: block;
  width: 100%;
  height: 100%;
}

.thc-ac-hud-layer { position: absolute; inset: 0; z-index: 15; pointer-events: none; }
.thc-ac-hud-layer > * { pointer-events: auto; }
.thc-ac-panel-layer { position: absolute; inset: 0; z-index: 30; pointer-events: none; }
.thc-ac-panel-layer > * { pointer-events: auto; }
.thc-ac-toast-layer { position: absolute; inset: 0; z-index: 45; pointer-events: none; }
.thc-ac-toast-layer > * { pointer-events: auto; }

/* ---------- Overlays & panels ---------- */

.thc-ac-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding:
    calc(0.75rem + var(--thc-ac-safe-top))
    calc(0.75rem + var(--thc-ac-safe-right))
    calc(0.75rem + var(--thc-ac-safe-bottom))
    calc(0.75rem + var(--thc-ac-safe-left));
  background: rgba(4, 12, 8, 0.82);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.thc-ac-panel {
  width: min(94vw, 34rem);
  max-height: 92%;
  overflow-y: auto;
  padding: 1.5rem 1.25rem;
  border-radius: var(--thc-ac-radius-lg);
  border: 1px solid var(--thc-ac-border);
  background: linear-gradient(150deg, var(--thc-ac-panel-bg) 0%, var(--thc-ac-panel-bg-2) 100%);
  box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.55);
  color: var(--thc-ac-text);
  text-align: center;
}

.thc-ac-panel:focus { outline: none; }

/* ---------- Typography ---------- */

.thc-ac-title {
  margin: 0 0 0.5rem;
  font-size: var(--thc-ac-font-title);
  font-weight: 700;
  line-height: 1.15;
  color: var(--thc-ac-accent);
  letter-spacing: 0.005em;
}

.thc-ac-subtitle {
  margin: 0 0 1.25rem;
  font-size: var(--thc-ac-font-sm);
  color: var(--thc-ac-text-dim);
}

.thc-ac-text {
  margin: 0 0 1rem;
  font-size: var(--thc-ac-font-base);
  color: var(--thc-ac-text);
  text-align: left;
  white-space: pre-line;
}

.thc-ac-text-sm {
  font-size: var(--thc-ac-font-sm);
  color: var(--thc-ac-text-dim);
  text-align: left;
}

.thc-ac-error-text {
  color: var(--thc-ac-danger);
  font-size: var(--thc-ac-font-sm);
  text-align: left;
  margin: 0.5rem 0;
  white-space: pre-line;
  word-break: break-word;
}

/* ---------- Buttons ---------- */

.thc-ac-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: var(--thc-ac-control-min-h);
  min-width: var(--thc-ac-control-min-h);
  padding: var(--thc-ac-control-pad-v) var(--thc-ac-control-pad-h);
  border: 1px solid var(--thc-ac-border-strong);
  border-radius: var(--thc-ac-radius);
  background: #143d26;
  color: #eafff2;
  font: inherit;
  font-size: var(--thc-ac-font-base);
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color 0.15s ease, transform 0.08s ease, border-color 0.15s ease;
}

.thc-ac-button:hover:not(:disabled) { background: #1c5636; }
.thc-ac-button:active:not(:disabled) { transform: translateY(1px); }
.thc-ac-button:focus-visible {
  outline: 3px solid var(--thc-ac-accent);
  outline-offset: 2px;
}
.thc-ac-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.thc-ac-button-primary {
  background: var(--thc-ac-accent-strong);
  color: var(--thc-ac-accent-ink);
  border-color: var(--thc-ac-accent);
}
.thc-ac-button-primary:hover:not(:disabled) { background: #85f0ac; }

.thc-ac-button-secondary { background: #102a1c; }
.thc-ac-button-secondary:hover:not(:disabled) { background: #163d28; }

.thc-ac-button-danger {
  background: var(--thc-ac-danger-bg);
  border-color: rgba(255, 134, 134, 0.5);
  color: #ffdada;
}
.thc-ac-button-danger:hover:not(:disabled) { background: #5c1d1d; }

.thc-ac-button-icon {
  min-width: var(--thc-ac-control-min-h);
  padding: var(--thc-ac-control-pad-v);
  font-size: 1.15rem;
  line-height: 1;
}

.thc-ac-button-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem;
  margin-top: 0.75rem;
}

.thc-ac-button-row-stack { flex-direction: column; }
.thc-ac-button-row-stack .thc-ac-button { width: 100%; margin: 0; }

/* ---------- HUD ---------- */

.thc-ac-hud {
  position: absolute;
  top: calc(0.5rem + var(--thc-ac-safe-top));
  left: calc(0.5rem + var(--thc-ac-safe-left));
  right: calc(0.5rem + var(--thc-ac-safe-right));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.thc-ac-hud-group { display: flex; align-items: center; gap: 0.5rem; }

.thc-ac-score {
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid var(--thc-ac-border);
  color: var(--thc-ac-accent);
  font-weight: 700;
  font-size: var(--thc-ac-font-sm);
  font-variant-numeric: tabular-nums;
}

/* ---------- Loading ---------- */

.thc-ac-loading {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: stretch;
}

.thc-ac-loading-bar {
  width: 100%;
  height: 0.625rem;
  border-radius: 999px;
  background: #0b1c12;
  border: 1px solid var(--thc-ac-border);
  overflow: hidden;
}

.thc-ac-loading-fill {
  width: 0%;
  height: 100%;
  background: linear-gradient(90deg, var(--thc-ac-accent-strong), var(--thc-ac-accent));
  transition: width 0.2s ease-out;
}

.thc-ac-loading-label {
  font-size: var(--thc-ac-font-sm);
  color: var(--thc-ac-text-dim);
  text-align: center;
  word-break: break-word;
}

/* ---------- Settings ---------- */

.thc-ac-settings-list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  text-align: left;
}

.thc-ac-settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0;
  border-bottom: 1px solid rgba(120, 255, 160, 0.12);
}

.thc-ac-settings-row:last-child { border-bottom: none; }

.thc-ac-settings-label {
  flex: 1;
  font-size: var(--thc-ac-font-base);
  color: var(--thc-ac-text);
  min-width: 0;
}

.thc-ac-settings-control {
  flex: 0 0 auto;
  min-width: 8rem;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
}

.thc-ac-slider {
  width: 8.5rem;
  accent-color: var(--thc-ac-accent-strong);
}

.thc-ac-slider-value {
  font-size: var(--thc-ac-font-sm);
  color: var(--thc-ac-text-dim);
  font-variant-numeric: tabular-nums;
  min-width: 2.5rem;
  text-align: right;
}

.thc-ac-select {
  min-height: var(--thc-ac-control-min-h);
  padding: 0.45rem 0.65rem;
  border-radius: var(--thc-ac-radius);
  border: 1px solid var(--thc-ac-border-strong);
  background: #0a1811;
  color: var(--thc-ac-text);
  font: inherit;
  font-size: var(--thc-ac-font-sm);
}

.thc-ac-select:focus-visible { outline: 3px solid var(--thc-ac-accent); outline-offset: 2px; }

.thc-ac-toggle {
  appearance: none;
  -webkit-appearance: none;
  width: 2.75rem;
  height: 1.65rem;
  border-radius: 999px;
  background: #17301f;
  border: 1px solid var(--thc-ac-border-strong);
  position: relative;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.thc-ac-toggle::before {
  content: "";
  position: absolute;
  top: 50%;
  left: 0.2rem;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 50%;
  background: var(--thc-ac-accent-strong);
  transform: translateY(-50%);
  transition: transform 0.15s ease, background-color 0.15s ease;
}

.thc-ac-toggle:checked { background: #2a6b42; }

.thc-ac-toggle:checked::before { transform: translate(1.1rem, -50%); }

.thc-ac-toggle:focus-visible { outline: 3px solid var(--thc-ac-accent); outline-offset: 2px; }

/* ---------- Save slots ---------- */

.thc-ac-slot-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0.75rem 0;
  text-align: left;
}

.thc-ac-slot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  border-radius: var(--thc-ac-radius);
  border: 1px solid var(--thc-ac-border);
  background: #0a1811;
}

.thc-ac-slot-info { flex: 1; min-width: 0; }

.thc-ac-slot-name {
  font-size: var(--thc-ac-font-base);
  font-weight: 600;
  color: var(--thc-ac-text);
}

.thc-ac-slot-meta {
  font-size: var(--thc-ac-font-sm);
  color: var(--thc-ac-text-dim);
}

.thc-ac-slot-actions {
  display: flex;
  gap: 0.25rem;
  flex-shrink: 0;
}

.thc-ac-slot-actions .thc-ac-button {
  min-height: 2.25rem;
  min-width: 2.25rem;
  padding: 0.35rem 0.65rem;
  font-size: var(--thc-ac-font-sm);
}

.thc-ac-file-input { display: none; }

/* ---------- Results ---------- */

.thc-ac-result-badge {
  display: inline-block;
  margin: 0.25rem auto 0.75rem;
  padding: 0.3rem 0.85rem;
  border-radius: 999px;
  font-size: var(--thc-ac-font-sm);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  background: #143d26;
  color: var(--thc-ac-accent);
  border: 1px solid var(--thc-ac-border-strong);
}

.thc-ac-result-badge-win { background: #1c5636; color: #d9ffe4; }
.thc-ac-result-badge-lose { background: var(--thc-ac-danger-bg); color: #ffdada; border-color: rgba(255, 134, 134, 0.5); }
.thc-ac-result-badge-draw { background: #34302a; color: var(--thc-ac-warn); }

.thc-ac-result-score {
  font-size: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  margin: 0.5rem 0;
  color: var(--thc-ac-accent);
}

/* ---------- Toasts / achievement notifications ---------- */

.thc-ac-toast-host {
  position: absolute;
  left: 50%;
  bottom: calc(0.75rem + var(--thc-ac-safe-bottom));
  transform: translateX(-50%);
  display: flex;
  flex-direction: column-reverse;
  gap: 0.4rem;
  width: min(92vw, 22rem);
}

.thc-ac-toast {
  padding: 0.65rem 0.9rem;
  border-radius: var(--thc-ac-radius);
  border: 1px solid var(--thc-ac-border);
  background: #163d28;
  color: #eafff2;
  font-size: var(--thc-ac-font-sm);
  font-weight: 500;
  box-shadow: 0 0.5rem 1.2rem rgba(0, 0, 0, 0.45);
  text-align: left;
  animation: thc-ac-toast-in 0.22s ease-out;
  word-break: break-word;
}

.thc-ac-toast-success { border-color: var(--thc-ac-accent); background: #1d5233; }
.thc-ac-toast-error { border-color: rgba(255, 134, 134, 0.5); background: var(--thc-ac-danger-bg); color: #ffdada; }

@keyframes thc-ac-toast-in {
  from { opacity: 0; transform: translateY(0.5rem); }
  to { opacity: 1; transform: translateY(0); }
}

/* ---------- Virtual joystick (created by InputManager) ---------- */

.thc-ac-joystick {
  position: absolute;
  z-index: 14;
  left: calc(1.1rem + var(--thc-ac-safe-left));
  bottom: calc(1.1rem + var(--thc-ac-safe-bottom));
  width: var(--thc-ac-joystick-size);
  height: var(--thc-ac-joystick-size);
  border-radius: 50%;
  background: rgba(12, 36, 23, 0.55);
  border: 2px solid rgba(140, 255, 175, 0.4);
  touch-action: none;
}

.thc-ac-joystick-knob {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--thc-ac-joystick-knob);
  height: var(--thc-ac-joystick-knob);
  margin: calc(var(--thc-ac-joystick-knob) / -2) 0 0 calc(var(--thc-ac-joystick-knob) / -2);
  border-radius: 50%;
  background: var(--thc-ac-accent-strong);
  box-shadow: 0 0.25rem 0.9rem rgba(0, 0, 0, 0.4);
  pointer-events: none;
}

[data-handedness="left"] .thc-ac-joystick {
  left: auto;
  right: calc(1.1rem + var(--thc-ac-safe-right));
}

/* ---------- Diagnostics ---------- */

.thc-ac-diag-pre {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.75rem;
  line-height: 1.35;
  text-align: left;
  padding: 0.6rem;
  border-radius: var(--thc-ac-radius);
  background: #050c08;
  border: 1px solid var(--thc-ac-border);
  color: #c7ffd8;
  max-height: 45vh;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

/* ---------- Low performance mode ---------- */

[data-quality="low"] .thc-ac-overlay {
  background: rgba(4, 12, 8, 0.94);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

[data-quality="low"] .thc-ac-panel {
  box-shadow: none;
  background: var(--thc-ac-panel-bg-2);
}

[data-quality="low"] .thc-ac-toast {
  box-shadow: none;
  animation: none;
}

[data-quality="low"] .thc-ac-button { transition: none; }

/* ---------- Reduced motion ---------- */

@media (prefers-reduced-motion: reduce) {
  .thc-ac-root *,
  .thc-ac-root *::before,
  .thc-ac-root *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
}

/* ---------- High contrast ---------- */

@media (prefers-contrast: more) {
  .thc-ac-root {
    --thc-ac-border: rgba(200, 255, 220, 0.65);
    --thc-ac-border-strong: rgba(220, 255, 235, 0.95);
    --thc-ac-text: #ffffff;
    --thc-ac-text-dim: #dcfae4;
    --thc-ac-accent: #b7ffd0;
  }

  .thc-ac-button { border-width: 2px; }
  .thc-ac-panel { border-width: 2px; }
  .thc-ac-slot { border-width: 2px; }
}

/* ---------- Forced colors (Windows High Contrast Mode) ---------- */

@media (forced-colors: active) {
  .thc-ac-root {
    background: Canvas;
    color: CanvasText;
  }
  .thc-ac-panel {
    background: Canvas;
    border-color: CanvasText;
    box-shadow: none;
  }
  .thc-ac-button {
    background: ButtonFace;
    color: ButtonText;
    border: 1px solid ButtonText;
    forced-color-adjust: none;
  }
  .thc-ac-button:focus-visible {
    outline: 3px solid Highlight;
    outline-offset: 2px;
  }
  .thc-ac-button-primary {
    background: Highlight;
    color: HighlightText;
  }
  .thc-ac-overlay { background: rgba(0, 0, 0, 0.6); }
  .thc-ac-loading-bar { border-color: CanvasText; }
  .thc-ac-loading-fill { background: Highlight; }
  .thc-ac-toast { background: Canvas; color: CanvasText; border-color: CanvasText; }
  .thc-ac-toggle { border: 1px solid ButtonText; background: ButtonFace; }
  .thc-ac-toggle::before { background: ButtonText; }
  .thc-ac-toggle:checked { background: Highlight; }
  .thc-ac-toggle:checked::before { background: HighlightText; }
}

/* ---------- Fullscreen ---------- */

:fullscreen .thc-ac-root,
:fullscreen .thc-ac-overlay {
  --thc-ac-safe-top: 0px;
  --thc-ac-safe-bottom: 0px;
  --thc-ac-safe-left: 0px;
  --thc-ac-safe-right: 0px;
}

:fullscreen .thc-ac-root { width: 100vw; height: 100vh; }

/* ---------- Landscape adjustments ---------- */

@media (orientation: landscape) and (max-height: 34rem) {
  .thc-ac-panel {
    padding: 1rem 1.25rem;
    width: min(94vw, 40rem);
  }
  .thc-ac-title { font-size: 1.25rem; }
  .thc-ac-subtitle { margin-bottom: 0.75rem; }
  .thc-ac-settings-row { padding: 0.4rem 0; }
  .thc-ac-joystick {
    --thc-ac-joystick-size: calc(6rem * var(--thc-ac-control-scale));
    --thc-ac-joystick-knob: calc(2.5rem * var(--thc-ac-control-scale));
  }
  .thc-ac-button-row { margin-top: 0.5rem; }
  .thc-ac-hud { top: calc(0.35rem + var(--thc-ac-safe-top)); }
}

/* ---------- Portrait / very narrow screens ---------- */

@media (max-width: 26rem) {
  .thc-ac-panel { padding: 1.15rem 0.9rem; }
  .thc-ac-settings-row { flex-direction: column; align-items: flex-start; }
  .thc-ac-settings-control { width: 100%; justify-content: flex-start; }
  .thc-ac-slider { width: 100%; }
  .thc-ac-slot { flex-direction: column; align-items: stretch; }
  .thc-ac-slot-actions { justify-content: flex-end; }
}

/* ---------- Dynamic viewport fallback ---------- */

@supports (height: 100dvh) {
  :fullscreen .thc-ac-root { height: 100dvh; }
}

/* ---------- Focus visibility (global) ---------- */

.thc-ac-root [tabindex="-1"]:focus { outline: none; }

/* ---------- Screen-reader-only utility ---------- */

.thc-ac-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
/* The player's setting applies independently of their system preference. */
.thc-ac-root[data-reduced-motion="true"] *,
.thc-ac-root[data-reduced-motion="true"] *::before,
.thc-ac-root[data-reduced-motion="true"] *::after {
  animation-duration: 0.01ms !important;
  transition-duration: 0.01ms !important;
  scroll-behavior: auto !important;
}
`;
