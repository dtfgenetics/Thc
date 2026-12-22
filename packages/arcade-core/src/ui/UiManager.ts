import { UI_CSS } from './styles.js';
import type { EventBus } from '../core/EventBus.js';
import type { EngineSettings, EngineState } from '../core/types.js';
import type { GameResult } from '../core/GameAdapter.js';
import type { ProgressionState } from '../progression/ProgressionManager.js';

/**
 * The bridge between UiManager and Engine.
 * Engine implements this interface and passes it to UiManager.
 *
 * UiManager never inspects Engine internals — it only invokes these methods.
 */
export interface UiBridge {
  // Actions triggered by user clicks in the UI.
  startNew(): void;
  continueGame(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  quitToMenu(): void;
  updateSettings(partial: Partial<EngineSettings>): void;
  toggleFullscreen(): Promise<void>;
  saveToSlot(slot: string): Promise<{ ok: boolean; error?: string }>;
  loadFromSlot(slot: string): Promise<{ ok: boolean; error?: string }>;
  deleteSlot(slot: string): Promise<{ ok: boolean; error?: string }>;
  exportSave(slot: string): Promise<string | null>;
  importSave(slot: string, json: string): Promise<{ ok: boolean; error?: string }>;
  returnToArcade(): void;

  // Queries.
  getSettings(): EngineSettings;
  getState(): EngineState;
  listSaveSlots(): Promise<Array<{ slot: string; savedAt: string }>>;
  isFullscreen(): boolean;
  getTitle(): string;
  getSubtitle(): string;
  getInstructions(): string;
  getProgression(): ProgressionState;
  getDiagnostics(): Record<string, unknown>;
}

export type PanelId =
  | 'menu'
  | 'pause'
  | 'settings'
  | 'instructions'
  | 'saves'
  | 'results'
  | 'error'
  | 'loading'
  | 'diagnostics';

export interface NotifyOptions {
  durationMs?: number;
  type?: 'info' | 'success' | 'error';
}

export interface UiManagerOptions {
  shadowRoot: ShadowRoot;
  bus: EventBus;
  bridge: UiBridge;
  capabilities?: { audio?: boolean; handedness?: boolean; returnLink?: boolean };
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([hidden]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SAVE_SLOTS = ['auto', '1', '2', '3'] as const;

const SLOT_LABELS: Record<string, string> = {
  auto: 'Quick save',
  '1': 'Slot 1',
  '2': 'Slot 2',
  '3': 'Slot 3'
};

interface PanelEntry {
  overlay: HTMLElement;
  panel: HTMLElement;
  onEscape?: () => void;
}

export class UiManager {
  private readonly shadowRoot: ShadowRoot;
  private readonly bus: EventBus;
  private readonly bridge: UiBridge;
  private readonly capabilities: NonNullable<UiManagerOptions['capabilities']>;
  private controller = new AbortController();
  private style: HTMLStyleElement | null = null;
  private saveListVersion = 0;
  private readonly unsubscribers: Array<() => void> = [];

  private root: HTMLDivElement | null = null;
  private gameLayer: HTMLDivElement | null = null;
  private hudLayer: HTMLDivElement | null = null;
  private panelLayer: HTMLDivElement | null = null;
  private toastLayer: HTMLDivElement | null = null;
  private toastHost: HTMLDivElement | null = null;

  private readonly panels = new Map<PanelId, PanelEntry>();
  private panelStack: PanelId[] = [];
  private focusHistory: Array<HTMLElement | null> = [];

  private mounted = false;
  private currentScore: number | null = null;

  constructor(options: UiManagerOptions) {
    this.shadowRoot = options.shadowRoot;
    this.bus = options.bus;
    this.bridge = options.bridge;
    this.capabilities = options.capabilities ?? {};
  }

  // ---------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------

  mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    if (this.controller.signal.aborted) this.controller = new AbortController();

    const style = document.createElement('style');
    style.setAttribute('data-thc-ac', 'ui-styles');
    style.textContent = UI_CSS;
    this.shadowRoot.appendChild(style);
    this.style = style;

    this.root = document.createElement('div');
    this.root.className = 'thc-ac-root';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', this.bridge.getTitle());
    this.root.dataset.thcAc = '1';

    this.gameLayer = document.createElement('div');
    this.gameLayer.className = 'thc-ac-game-layer';
    this.root.appendChild(this.gameLayer);

    this.hudLayer = document.createElement('div');
    this.hudLayer.className = 'thc-ac-hud-layer';
    this.hudLayer.hidden = true;
    this.root.appendChild(this.hudLayer);
    this.buildHud();

    this.panelLayer = document.createElement('div');
    this.panelLayer.className = 'thc-ac-panel-layer';
    this.root.appendChild(this.panelLayer);

    this.toastLayer = document.createElement('div');
    this.toastLayer.className = 'thc-ac-toast-layer';
    this.root.appendChild(this.toastLayer);
    this.toastHost = document.createElement('div');
    this.toastHost.className = 'thc-ac-toast-host';
    this.toastHost.setAttribute('aria-live', 'polite');
    this.toastHost.setAttribute('aria-atomic', 'false');
    this.toastLayer.appendChild(this.toastHost);

    this.shadowRoot.appendChild(this.root);

    this.buildPanels();
    this.applySettingsToRoot();

    // Event listeners.
    const signal = this.controller.signal;
    this.root.addEventListener('keydown', this.onKeyDown, { signal });
    document.addEventListener('fullscreenchange', this.onFullscreenChange, { signal });
    (document as Document & { webkitFullscreenElement?: Element }).addEventListener?.(
      'webkitfullscreenchange',
      this.onFullscreenChange,
      { signal }
    );

    // Subscribe to bus events.
    this.unsubscribers.push(
      this.bus.on('progression:achievement', (payload) => {
        const a = payload as { title?: string };
        this.notify(`Achievement unlocked: ${a.title ?? 'Achievement'}`, {
          type: 'success',
          durationMs: 4200
        });
      }),
      this.bus.on('progression:levelup', (payload) => {
        const p = payload as { level?: number; title?: string };
        const label = p.title ? `Level ${p.level} — ${p.title}` : `Level ${p.level ?? ''}`;
        this.notify(label, { type: 'success', durationMs: 3600 });
      }),
      this.bus.on('save:error', (payload) => {
        const p = payload as { error?: string };
        this.notify(`Save failed: ${p.error ?? 'unknown error'}`, {
          type: 'error',
          durationMs: 3200
        });
      }),
      this.bus.on('engine:settings-changed', () => {
        this.applySettingsToRoot();
      })
    );

    this.bus.emit('ui:mounted', {});
  }

  destroy(): void {
    if (!this.mounted) return;
    this.mounted = false;

    for (const unsub of this.unsubscribers) {
      try { unsub(); } catch { /* ignore */ }
    }
    this.unsubscribers.length = 0;

    this.controller.abort();

    this.panelStack.length = 0;
    this.focusHistory.length = 0;
    this.panels.clear();

    this.root?.remove();
    this.style?.remove();
    this.style = null;
    this.saveListVersion++;
    this.root = null;
    this.gameLayer = null;
    this.hudLayer = null;
    this.panelLayer = null;
    this.toastLayer = null;
    this.toastHost = null;

    this.bus.emit('ui:destroyed', {});
  }

  /** The layer games should render into (inside the Shadow Root). */
  getGameLayer(): HTMLElement | null {
    return this.gameLayer;
  }

  // ---------------------------------------------------------------------
  // Public control API (called by Engine)
  // ---------------------------------------------------------------------

  showMenu(): void {
    if (!this.mounted) return;
    this.closeAllPanels();
    this.showPanel('menu');
    this.hideHud();
    void this.refreshContinueButton();
  }

  showPause(): void {
    if (!this.mounted) return;
    // Keep any open settings/instructions/saves panel closed; pause should be on top.
    this.showPanel('pause');
  }

  showResults(result: GameResult): void {
    if (!this.mounted) return;
    this.closePanelIfOpen('pause');
    this.closePanelIfOpen('settings');
    this.closePanelIfOpen('instructions');
    this.closePanelIfOpen('saves');
    this.populateResults(result);
    this.showPanel('results');
    this.hideHud();
  }

  showError(message: string, recoverable: boolean): void {
    if (!this.mounted) return;
    this.closeAllPanels();
    this.populateError(message, recoverable);
    this.showPanel('error');
    this.hideHud();
  }

  showLoading(message = 'Loading…'): void {
    if (!this.mounted) return;
    this.closeAllPanels();
    this.populateLoading(message);
    this.showPanel('loading');
    this.hideHud();
  }

  updateLoading(loaded: number, total: number, label?: string): void {
    const entry = this.panels.get('loading');
    if (!entry) return;
    const fill = entry.panel.querySelector<HTMLDivElement>('[data-loading-fill]');
    const bar = entry.panel.querySelector<HTMLDivElement>('[data-loading-bar]');
    const text = entry.panel.querySelector<HTMLDivElement>('[data-loading-label]');
    const safeTotal = Math.max(1, total);
    const pct = Math.max(0, Math.min(100, Math.round((loaded / safeTotal) * 100)));
    if (fill) fill.style.width = `${pct}%`;
    if (bar) {
      bar.setAttribute('aria-valuenow', String(pct));
      bar.setAttribute('aria-valuetext', `${pct}%`);
    }
    if (text) {
      text.textContent = label ?? `${loaded} / ${total}`;
    }
  }

  hideLoading(): void {
    this.closePanelIfOpen('loading');
  }

  /** Hide every panel (used when transitioning into gameplay). */
  hidePanels(): void {
    this.closeAllPanels();
  }

  showHud(): void {
    if (this.hudLayer) this.hudLayer.hidden = false;
  }

  hideHud(): void {
    if (this.hudLayer) this.hudLayer.hidden = true;
  }

  setScore(score: number): void {
    this.currentScore = score;
    if (!this.hudLayer) return;
    const scoreEl = this.hudLayer.querySelector<HTMLElement>('[data-hud-score]');
    if (scoreEl) scoreEl.textContent = `Score: ${score}`;
  }

  notify(message: string, options: NotifyOptions = {}): void {
    if (!this.toastHost) return;
    const toast = document.createElement('div');
    toast.className = 'thc-ac-toast';
    if (options.type === 'success') toast.classList.add('thc-ac-toast-success');
    if (options.type === 'error') toast.classList.add('thc-ac-toast-error');
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    this.toastHost.appendChild(toast);

    const duration = options.durationMs ?? 2800;
    window.setTimeout(() => {
      toast.remove();
    }, duration);
  }

  setFullscreen(fullscreen: boolean): void {
    if (!this.hudLayer) return;
    const btn = this.hudLayer.querySelector<HTMLButtonElement>('[data-action="fullscreen"]');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(fullscreen));
    btn.textContent = fullscreen ? '⤢' : '⛶';
    btn.setAttribute('aria-label', fullscreen ? 'Exit fullscreen' : 'Enter fullscreen');
  }

  // ---------------------------------------------------------------------
  // DOM builders — HUD
  // ---------------------------------------------------------------------

  private buildHud(): void {
    if (!this.hudLayer) return;

    const left = document.createElement('div');
    left.className = 'thc-ac-hud-group';

    const score = document.createElement('div');
    score.className = 'thc-ac-score';
    score.setAttribute('data-hud-score', '');
    score.textContent = 'Score: 0';
    left.appendChild(score);

    const right = document.createElement('div');
    right.className = 'thc-ac-hud-group';

    const fullscreenBtn = document.createElement('button');
    fullscreenBtn.type = 'button';
    fullscreenBtn.className = 'thc-ac-button thc-ac-button-icon thc-ac-button-secondary';
    fullscreenBtn.dataset.action = 'fullscreen';
    fullscreenBtn.setAttribute('aria-label', 'Enter fullscreen');
    fullscreenBtn.setAttribute('aria-pressed', 'false');
    fullscreenBtn.textContent = '⛶';
    fullscreenBtn.addEventListener('click', () => { void this.onFullscreenClick(); });
    right.appendChild(fullscreenBtn);

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'thc-ac-button thc-ac-button-icon thc-ac-button-secondary';
    pauseBtn.dataset.action = 'pause';
    pauseBtn.setAttribute('aria-label', 'Pause game');
    pauseBtn.textContent = '❚❚';
    pauseBtn.addEventListener('click', () => this.handlePauseClick());
    right.appendChild(pauseBtn);

    this.hudLayer.appendChild(left);
    this.hudLayer.appendChild(right);
  }

  // ---------------------------------------------------------------------
  // DOM builders — panels
  // ---------------------------------------------------------------------

  private buildPanels(): void {
    this.panels.set('menu', this.buildMenuPanel());
    this.panels.set('pause', this.buildPausePanel());
    this.panels.set('settings', this.buildSettingsPanel());
    this.panels.set('instructions', this.buildInstructionsPanel());
    this.panels.set('saves', this.buildSavesPanel());
    this.panels.set('results', this.buildResultsPanel());
    this.panels.set('error', this.buildErrorPanel());
    this.panels.set('loading', this.buildLoadingPanel());
    this.panels.set('diagnostics', this.buildDiagnosticsPanel());
  }

  private createOverlay(panelId: PanelId): { overlay: HTMLDivElement; panel: HTMLDivElement } {
    const overlay = document.createElement('div');
    overlay.className = 'thc-ac-overlay';
    overlay.hidden = true;
    overlay.dataset.panel = panelId;

    const panel = document.createElement('div');
    panel.className = 'thc-ac-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;
    panel.dataset.panelId = panelId;

    overlay.appendChild(panel);
    this.panelLayer?.appendChild(overlay);
    return { overlay, panel };
  }

  private buildMenuPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('menu');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-menu';
    title.textContent = this.bridge.getTitle();
    panel.setAttribute('aria-labelledby', title.id);

    const subtitle = document.createElement('p');
    subtitle.className = 'thc-ac-subtitle';
    subtitle.textContent = this.bridge.getSubtitle();

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row thc-ac-button-row-stack';

    const newBtn = this.makeButton('New Game', 'thc-ac-button-primary', () => {
      this.bridge.startNew();
    });
    newBtn.dataset.autofocus = 'true';

    const continueBtn = this.makeButton('Continue', 'thc-ac-button-secondary', () => {
      this.bridge.continueGame();
    });
    continueBtn.dataset.action = 'continue';

    const instructionsBtn = this.makeButton('How to Play', 'thc-ac-button-secondary', () => {
      this.openInstructions('menu');
    });

    const settingsBtn = this.makeButton('Settings', 'thc-ac-button-secondary', () => {
      this.openSettings('menu');
    });

    const savesBtn = this.makeButton('Save Slots', 'thc-ac-button-secondary', () => {
      this.openSaves('menu');
    });

    const diagBtn = this.makeButton('Diagnostics', 'thc-ac-button-secondary', () => {
      this.openDiagnostics('menu');
    });

    const returnBtn = this.makeButton('Back to Arcade', 'thc-ac-button-secondary', () => {
      this.bridge.returnToArcade();
    });

    row.append(newBtn, continueBtn, instructionsBtn, settingsBtn, savesBtn, diagBtn);
    if (this.capabilities.returnLink) row.append(returnBtn);

    panel.append(title, subtitle, row);

    return { overlay, panel, onEscape: undefined };
  }

  private buildPausePanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('pause');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-pause';
    title.textContent = 'Paused';
    panel.setAttribute('aria-labelledby', title.id);

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row thc-ac-button-row-stack';

    const resumeBtn = this.makeButton('Resume', 'thc-ac-button-primary', () => {
      this.bridge.resume();
    });
    resumeBtn.dataset.autofocus = 'true';

    const restartBtn = this.makeButton('Restart', 'thc-ac-button-secondary', () => {
      this.confirmAndRestart();
    });

    const saveBtn = this.makeButton('Save', 'thc-ac-button-secondary', () => {
      this.openSaves('pause');
    });

    const instructionsBtn = this.makeButton('How to Play', 'thc-ac-button-secondary', () => {
      this.openInstructions('pause');
    });

    const settingsBtn = this.makeButton('Settings', 'thc-ac-button-secondary', () => {
      this.openSettings('pause');
    });

    const quitBtn = this.makeButton('Quit to Menu', 'thc-ac-button-danger', () => {
      this.bridge.quitToMenu();
    });

    row.append(resumeBtn, restartBtn, saveBtn, instructionsBtn, settingsBtn, quitBtn);
    panel.append(title, row);

    return { overlay, panel, onEscape: () => this.bridge.resume() };
  }

  private buildSettingsPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('settings');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-settings';
    title.textContent = 'Settings';
    panel.setAttribute('aria-labelledby', title.id);

    const list = document.createElement('div');
    list.className = 'thc-ac-settings-list';

    // Audio controls only when the adapter uses them.
    if (this.capabilities.audio) list.appendChild(this.buildSliderRow(
      'Master Volume',
      'volume',
      (value) => this.bridge.updateSettings({ masterVolume: value / 100 })
    ));

    // Mute toggle.
    if (this.capabilities.audio) list.appendChild(this.buildToggleRow(
      'Mute audio',
      'muted',
      (checked) => this.bridge.updateSettings({ muted: checked })
    ));

    // Quality selector.
    list.appendChild(this.buildSelectRow(
      'Graphics quality',
      'quality',
      [
        { value: 'auto', label: 'Auto' },
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' }
      ],
      (value) => {
        if (value === 'auto' || value === 'low' || value === 'medium' || value === 'high') {
          this.bridge.updateSettings({ quality: value });
        }
      }
    ));

    // Reduced motion.
    list.appendChild(this.buildToggleRow(
      'Reduce motion',
      'reducedMotion',
      (checked) => this.bridge.updateSettings({ reducedMotion: checked })
    ));

    // Handedness only when there are side-sensitive controls.
    if (this.capabilities.handedness) list.appendChild(this.buildSelectRow(
      'Controls side',
      'handedness',
      [
        { value: 'right', label: 'Right (joystick on left)' },
        { value: 'left', label: 'Left (joystick on right)' }
      ],
      (value) => this.bridge.updateSettings({ handedness: value as 'left' | 'right' })
    ));

    // Control scale.
    list.appendChild(this.buildSelectRow(
      'Control size',
      'controlScale',
      [
        { value: '0.85', label: 'Small' },
        { value: '1', label: 'Normal' },
        { value: '1.2', label: 'Large' }
      ],
      (value) => this.bridge.updateSettings({ controlScale: Number(value) })
    ));

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row';
    const back = this.makeButton('Back', 'thc-ac-button-secondary', () => this.popPanel());
    back.dataset.autofocus = 'true';
    row.appendChild(back);

    panel.append(title, list, row);

    return {
      overlay,
      panel,
      onEscape: () => this.popPanel()
    };
  }

  private buildInstructionsPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('instructions');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-instructions';
    title.textContent = 'How to Play';
    panel.setAttribute('aria-labelledby', title.id);

    const text = document.createElement('p');
    text.className = 'thc-ac-text';
    text.dataset.instructionsText = '';

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row';
    const back = this.makeButton('Back', 'thc-ac-button-secondary', () => this.popPanel());
    back.dataset.autofocus = 'true';
    row.appendChild(back);

    panel.append(title, text, row);

    return { overlay, panel, onEscape: () => this.popPanel() };
  }

  private buildSavesPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('saves');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-saves';
    title.textContent = 'Save Slots';
    panel.setAttribute('aria-labelledby', title.id);

    const list = document.createElement('div');
    list.className = 'thc-ac-slot-list';
    list.dataset.slotList = '';

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row';

    const importLabel = document.createElement('label');
    importLabel.className = 'thc-ac-button thc-ac-button-secondary';
    importLabel.textContent = 'Import…';
    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = 'application/json,.json';
    importInput.className = 'thc-ac-file-input';
    importInput.addEventListener('change', () => this.handleImportFile(importInput));
    importLabel.appendChild(importInput);

    const back = this.makeButton('Back', 'thc-ac-button-secondary', () => this.popPanel());
    back.dataset.autofocus = 'true';

    row.append(importLabel, back);

    panel.append(title, list, row);

    return { overlay, panel, onEscape: () => this.popPanel() };
  }

  private buildResultsPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('results');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-results';
    title.dataset.resultsTitle = '';
    panel.setAttribute('aria-labelledby', title.id);

    const badge = document.createElement('div');
    badge.className = 'thc-ac-result-badge';
    badge.dataset.resultsBadge = '';

    const score = document.createElement('div');
    score.className = 'thc-ac-result-score';
    score.dataset.resultsScore = '';

    const message = document.createElement('p');
    message.className = 'thc-ac-text-sm';
    message.dataset.resultsMessage = '';
    message.style.textAlign = 'center';

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row thc-ac-button-row-stack';

    const playAgain = this.makeButton('Play Again', 'thc-ac-button-primary', () => {
      this.bridge.restart();
    });
    playAgain.dataset.autofocus = 'true';

    const menuBtn = this.makeButton('Main Menu', 'thc-ac-button-secondary', () => {
      this.bridge.quitToMenu();
    });

    row.append(playAgain, menuBtn);

    panel.append(title, badge, score, message, row);

    return { overlay, panel };
  }

  private buildErrorPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('error');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-error';
    title.textContent = 'Something went wrong';
    panel.setAttribute('aria-labelledby', title.id);

    const msg = document.createElement('p');
    msg.className = 'thc-ac-error-text';
    msg.dataset.errorText = '';

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row';

    const retryBtn = this.makeButton('Retry', 'thc-ac-button-primary', () => {
      this.closeAllPanels();
      this.bridge.quitToMenu();
    });
    retryBtn.dataset.autofocus = 'true';
    retryBtn.dataset.action = 'retry';

    const menuBtn = this.makeButton('Main Menu', 'thc-ac-button-secondary', () => {
      this.closeAllPanels();
      this.bridge.quitToMenu();
    });

    menuBtn.dataset.action = 'error-menu';
    row.append(retryBtn, menuBtn);
    panel.append(title, msg, row);

    return { overlay, panel };
  }

  private buildLoadingPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('loading');
    panel.setAttribute('aria-busy', 'true');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-loading';
    title.textContent = 'Loading';
    panel.setAttribute('aria-labelledby', title.id);

    const wrapper = document.createElement('div');
    wrapper.className = 'thc-ac-loading';

    const bar = document.createElement('div');
    bar.className = 'thc-ac-loading-bar';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', '0');
    bar.dataset.loadingBar = '';

    const fill = document.createElement('div');
    fill.className = 'thc-ac-loading-fill';
    fill.dataset.loadingFill = '';
    bar.appendChild(fill);

    const label = document.createElement('div');
    label.className = 'thc-ac-loading-label';
    label.dataset.loadingLabel = '';
    label.textContent = 'Preparing…';

    wrapper.append(bar, label);
    panel.append(title, wrapper);

    return { overlay, panel };
  }

  private buildDiagnosticsPanel(): PanelEntry {
    const { overlay, panel } = this.createOverlay('diagnostics');

    const title = document.createElement('h2');
    title.className = 'thc-ac-title';
    title.id = 'thc-ac-title-diagnostics';
    title.textContent = 'Diagnostics';
    panel.setAttribute('aria-labelledby', title.id);

    const pre = document.createElement('pre');
    pre.className = 'thc-ac-diag-pre';
    pre.dataset.diagPre = '';

    const row = document.createElement('div');
    row.className = 'thc-ac-button-row';

    const copyBtn = this.makeButton('Copy', 'thc-ac-button-secondary', () => {
      this.copyDiagnostics();
    });

    const downloadBtn = this.makeButton('Download', 'thc-ac-button-secondary', () => {
      this.downloadDiagnostics();
    });

    const back = this.makeButton('Back', 'thc-ac-button-secondary', () => {
      this.popPanel();
    });

    row.append(copyBtn, downloadBtn, back);
    panel.append(title, pre, row);

    return { overlay, panel, onEscape: () => this.popPanel() };
  }

  // ---------------------------------------------------------------------
  // Setting-row builders
  // ---------------------------------------------------------------------

  private buildSliderRow(
    label: string,
    key: string,
    onChange: (value: number) => void
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'thc-ac-settings-row';

    const labelEl = document.createElement('label');
    labelEl.className = 'thc-ac-settings-label';
    labelEl.htmlFor = `thc-ac-slider-${key}`;
    labelEl.textContent = label;

    const control = document.createElement('div');
    control.className = 'thc-ac-settings-control';

    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.className = 'thc-ac-slider';
    input.id = `thc-ac-slider-${key}`;
    input.dataset.settingKey = key;
    input.setAttribute('aria-label', label);

    const valueLabel = document.createElement('span');
    valueLabel.className = 'thc-ac-slider-value';
    valueLabel.dataset.sliderValue = key;
    valueLabel.textContent = '0';

    input.addEventListener('input', () => {
      const value = Number(input.value);
      valueLabel.textContent = String(value);
      onChange(value);
    });

    control.append(input, valueLabel);
    row.append(labelEl, control);
    return row;
  }

  private buildToggleRow(
    label: string,
    key: string,
    onChange: (checked: boolean) => void
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'thc-ac-settings-row';

    const labelEl = document.createElement('label');
    labelEl.className = 'thc-ac-settings-label';
    labelEl.htmlFor = `thc-ac-toggle-${key}`;
    labelEl.textContent = label;

    const control = document.createElement('div');
    control.className = 'thc-ac-settings-control';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'thc-ac-toggle';
    input.id = `thc-ac-toggle-${key}`;
    input.dataset.settingKey = key;
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => onChange(input.checked));

    control.appendChild(input);
    row.append(labelEl, control);
    return row;
  }

  private buildSelectRow(
    label: string,
    key: string,
    options: Array<{ value: string; label: string }>,
    onChange: (value: string) => void
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'thc-ac-settings-row';

    const labelEl = document.createElement('label');
    labelEl.className = 'thc-ac-settings-label';
    labelEl.htmlFor = `thc-ac-select-${key}`;
    labelEl.textContent = label;

    const control = document.createElement('div');
    control.className = 'thc-ac-settings-control';

    const select = document.createElement('select');
    select.className = 'thc-ac-select';
    select.id = `thc-ac-select-${key}`;
    select.dataset.settingKey = key;
    select.setAttribute('aria-label', label);

    for (const opt of options) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      select.appendChild(el);
    }

    select.addEventListener('change', () => onChange(select.value));

    control.appendChild(select);
    row.append(labelEl, control);
    return row;
  }

  // ---------------------------------------------------------------------
  // Panel show/pop machinery
  // ---------------------------------------------------------------------

  private showPanel(id: PanelId): void {
    const entry = this.panels.get(id);
    if (!entry) return;

    // If already on top, refresh anyway.
    if (this.panelStack[this.panelStack.length - 1] === id) {
      this.refreshPanel(id);
      return;
    }

    // If this panel is already somewhere in the stack (opening an ancestor),
    // pop everything above it.
    const existingIdx = this.panelStack.lastIndexOf(id);
    if (existingIdx >= 0) {
      while (this.panelStack.length > existingIdx + 1) this.popPanelInternal();
      this.refreshPanel(id);
      return;
    } else {
      // If the new panel replaces everything (e.g. results replaces pause),
      // hide the whole stack first.
      if (this.isReplacingPanel(id)) {
        this.closeAllPanels();
      }
    }

    this.focusHistory.push(this.activeFocusElement());
    this.panelStack.push(id);
    entry.overlay.hidden = false;
    this.syncModalState();
    this.refreshPanel(id);

    // Focus the autofocus element or the first focusable.
    const autofocus = entry.panel.querySelector<HTMLElement>('[data-autofocus]:not([hidden]):not([disabled])');
    const firstFocusable = autofocus ?? this.getFocusableElements(entry.panel)[0] ?? entry.panel;
    // Use requestAnimationFrame so the DOM change is painted and focus sticks.
    requestAnimationFrame(() => {
      if (!this.mounted || this.panelStack.at(-1) !== id) return;
      try {
        firstFocusable.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    });
  }

  /** Some panels fully replace others (e.g. results replaces pause). */
  private isReplacingPanel(id: PanelId): boolean {
    return id === 'results' || id === 'error' || id === 'loading';
  }

  private popPanel(): void {
    const topId = this.panelStack[this.panelStack.length - 1];
    if (!topId) return;
    const entry = this.panels.get(topId);
    if (!entry) return;

    if (entry.onEscape) {
      entry.onEscape();
      return;
    }
    this.popPanelInternal();
  }

  private popPanelInternal(): void {
    const topId = this.panelStack.pop();
    if (!topId) return;
    const entry = this.panels.get(topId);
    if (entry) entry.overlay.hidden = true;

    this.syncModalState();
    const prevFocus = this.focusHistory.pop();
    if (prevFocus?.isConnected && !prevFocus.closest('[inert], [hidden]')) {
      try { prevFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
    } else {
      const newTop = this.panelStack[this.panelStack.length - 1];
      if (newTop) {
        const el = this.panels.get(newTop)?.panel.querySelector<HTMLElement>('[data-autofocus]')
          ?? this.panels.get(newTop)?.panel;
        el?.focus?.();
      }
    }
  }

  private closePanelIfOpen(id: PanelId): void {
    const idx = this.panelStack.indexOf(id);
    if (idx < 0) return;
    const entry = this.panels.get(id);
    if (entry) entry.overlay.hidden = true;
    this.panelStack.splice(idx, 1);
    this.focusHistory.splice(idx, 1);
    this.syncModalState();
  }

  private closeAllPanels(): void {
    for (const id of [...this.panelStack]) {
      const entry = this.panels.get(id);
      if (entry) entry.overlay.hidden = true;
    }
    this.panelStack.length = 0;
    this.focusHistory.length = 0;
    this.syncModalState();
  }

  private activeFocusElement(): HTMLElement | null {
    const active = this.shadowRoot.activeElement as HTMLElement | null;
    return active && this.shadowRoot.contains(active) ? active : null;
  }

  private refreshPanel(id: PanelId): void {
    switch (id) {
      case 'menu':
        void this.refreshContinueButton();
        break;
      case 'settings':
        this.refreshSettingsControls();
        break;
      case 'instructions':
        this.refreshInstructions();
        break;
      case 'saves':
        void this.refreshSaveSlots();
        break;
      case 'diagnostics':
        void this.refreshDiagnostics();
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------
  // Refresh + open helpers
  // ---------------------------------------------------------------------

  private openSettings(previous: 'menu' | 'pause'): void {
    this.refreshSettingsControls();
    this.showPanel('settings');
    // store previous so back returns there
    const entry = this.panels.get('settings');
    if (entry) {
      entry.onEscape = () => {
        this.popPanelInternal();
        this.showPanel(previous);
      };
    }
  }

  private openInstructions(previous: 'menu' | 'pause'): void {
    this.refreshInstructions();
    this.showPanel('instructions');
    const entry = this.panels.get('instructions');
    if (entry) {
      entry.onEscape = () => {
        this.popPanelInternal();
        this.showPanel(previous);
      };
    }
  }

  private openSaves(previous: 'menu' | 'pause'): void {
    this.showPanel('saves');
    const entry = this.panels.get('saves');
    if (entry) {
      entry.onEscape = () => {
        this.popPanelInternal();
        this.showPanel(previous);
      };
    }
  }

  private openDiagnostics(previous: 'menu' | 'pause'): void {
    void this.refreshDiagnostics();
    this.showPanel('diagnostics');
    const entry = this.panels.get('diagnostics');
    if (entry) {
      entry.onEscape = () => {
        this.popPanelInternal();
        this.showPanel(previous);
      };
    }
  }

  private async refreshContinueButton(): Promise<void> {
    const entry = this.panels.get('menu');
    if (!entry) return;
    const btn = entry.panel.querySelector<HTMLButtonElement>('[data-action="continue"]');
    if (!btn) return;

    try {
      const slots = await this.bridge.listSaveSlots();
      btn.disabled = slots.length === 0;
    } catch {
      btn.disabled = true;
    }
  }

  private refreshSettingsControls(): void {
    const entry = this.panels.get('settings');
    if (!entry) return;

    const settings = this.bridge.getSettings();

    const volume = entry.panel.querySelector<HTMLInputElement>('[data-setting-key="volume"]');
    if (volume) {
      volume.value = String(Math.round(settings.masterVolume * 100));
      const label = entry.panel.querySelector<HTMLSpanElement>('[data-slider-value="volume"]');
      if (label) label.textContent = volume.value;
    }

    const muted = entry.panel.querySelector<HTMLInputElement>('[data-setting-key="muted"]');
    if (muted) muted.checked = settings.muted;

    const quality = entry.panel.querySelector<HTMLSelectElement>('[data-setting-key="quality"]');
    if (quality) quality.value = settings.quality;

    const reduced = entry.panel.querySelector<HTMLInputElement>('[data-setting-key="reducedMotion"]');
    if (reduced) reduced.checked = settings.reducedMotion;

    const handed = entry.panel.querySelector<HTMLSelectElement>('[data-setting-key="handedness"]');
    if (handed) handed.value = settings.handedness ?? 'right';

    const scale = entry.panel.querySelector<HTMLSelectElement>('[data-setting-key="controlScale"]');
    if (scale) scale.value = String(settings.controlScale ?? 1);
  }

  private refreshInstructions(): void {
    const entry = this.panels.get('instructions');
    if (!entry) return;
    const text = entry.panel.querySelector<HTMLParagraphElement>('[data-instructions-text]');
    if (text) text.textContent = this.bridge.getInstructions() || 'No instructions provided.';
  }

  private async refreshSaveSlots(): Promise<void> {
    const entry = this.panels.get('saves');
    if (!entry) return;
    const list = entry.panel.querySelector<HTMLDivElement>('[data-slot-list]');
    if (!list) return;

    const version = ++this.saveListVersion;

    let savedSlots: Array<{ slot: string; savedAt: string }> = [];
    try {
      savedSlots = await this.bridge.listSaveSlots();
    } catch {
      savedSlots = [];
    }
    if (!this.mounted || version !== this.saveListVersion) return;
    list.replaceChildren();
    const bySlot = new Map(savedSlots.map((s) => [s.slot, s.savedAt]));

    for (const slot of SAVE_SLOTS) {
      const savedAt = bySlot.get(slot);
      const slotRow = this.buildSlotRow(slot, savedAt);
      list.appendChild(slotRow);
    }
  }

  private buildSlotRow(slot: string, savedAt: string | undefined): HTMLElement {
    const row = document.createElement('div');
    row.className = 'thc-ac-slot';
    row.dataset.slot = slot;

    const info = document.createElement('div');
    info.className = 'thc-ac-slot-info';

    const name = document.createElement('div');
    name.className = 'thc-ac-slot-name';
    name.textContent = SLOT_LABELS[slot] ?? slot;

    const meta = document.createElement('div');
    meta.className = 'thc-ac-slot-meta';
    if (savedAt) {
      const date = new Date(savedAt);
      meta.textContent = Number.isNaN(date.getTime())
        ? savedAt
        : date.toLocaleString();
    } else {
      meta.textContent = 'Empty';
    }

    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'thc-ac-slot-actions';

    const saveBtn = this.makeButton('Save', 'thc-ac-button-secondary', async () => {
      saveBtn.disabled = true;
      try {
        const result = await this.bridge.saveToSlot(slot);
        if (result.ok) {
          this.notify(`Saved to ${SLOT_LABELS[slot] ?? slot}`, { type: 'success' });
          await this.refreshSaveSlots();
        } else {
          this.notify(`Save failed: ${result.error ?? 'unknown'}`, { type: 'error' });
        }
      } catch (err) {
        this.notify(`Save failed`, { type: 'error' });
      } finally {
        saveBtn.disabled = false;
      }
    });
    saveBtn.setAttribute('aria-label', `Save to ${SLOT_LABELS[slot] ?? slot}`);

    const loadBtn = this.makeButton('Load', 'thc-ac-button-secondary', async () => {
      loadBtn.disabled = true;
      try {
        const result = await this.bridge.loadFromSlot(slot);
        if (result.ok) {
          this.notify(`Loaded ${SLOT_LABELS[slot] ?? slot}`, { type: 'success' });
          this.closeAllPanels();
        } else {
          this.notify(`Load failed: ${result.error ?? 'unknown'}`, { type: 'error' });
        }
      } catch {
        this.notify(`Load failed`, { type: 'error' });
      } finally {
        loadBtn.disabled = false;
      }
    });
    loadBtn.disabled = !savedAt;
    loadBtn.setAttribute('aria-label', `Load ${SLOT_LABELS[slot] ?? slot}`);

    const exportBtn = this.makeButton('Export', 'thc-ac-button-secondary', async () => {
      exportBtn.disabled = true;
      try {
        const json = await this.bridge.exportSave(slot);
        if (json) {
          this.downloadText(`thc-arcade-save-${slot}.json`, json, 'application/json');
        } else {
          this.notify('Nothing to export', { type: 'error' });
        }
      } catch {
        this.notify('Export failed', { type: 'error' });
      } finally {
        exportBtn.disabled = false;
      }
    });
    exportBtn.disabled = !savedAt;
    exportBtn.setAttribute('aria-label', `Export ${SLOT_LABELS[slot] ?? slot}`);

    const deleteBtn = this.makeButton('Delete', 'thc-ac-button-danger', async () => {
      // Confirm before destructive action.
      const proceed = window.confirm(
        `Delete ${SLOT_LABELS[slot] ?? slot}? This cannot be undone.`
      );
      if (!proceed) return;
      deleteBtn.disabled = true;
      try {
        const result = await this.bridge.deleteSlot(slot);
        if (result.ok) {
          this.notify(`Deleted ${SLOT_LABELS[slot] ?? slot}`, { type: 'success' });
          await this.refreshSaveSlots();
        } else {
          this.notify(`Delete failed: ${result.error ?? 'unknown'}`, { type: 'error' });
        }
      } catch {
        this.notify('Delete failed', { type: 'error' });
      } finally {
        deleteBtn.disabled = false;
      }
    });
    deleteBtn.disabled = !savedAt;
    deleteBtn.setAttribute('aria-label', `Delete ${SLOT_LABELS[slot] ?? slot}`);

    actions.append(saveBtn, loadBtn, exportBtn, deleteBtn);
    row.append(info, actions);
    return row;
  }

  private async refreshDiagnostics(): Promise<void> {
    const entry = this.panels.get('diagnostics');
    if (!entry) return;
    const pre = entry.panel.querySelector<HTMLPreElement>('[data-diag-pre]');
    if (!pre) return;

    try {
      const report = this.bridge.getDiagnostics();
      pre.textContent = JSON.stringify(report, null, 2);
    } catch (err) {
      pre.textContent = `Failed to gather diagnostics: ${String(err)}`;
    }
  }

  private populateResults(result: GameResult): void {
    const entry = this.panels.get('results');
    if (!entry) return;

    const title = entry.panel.querySelector<HTMLElement>('[data-results-title]');
    const badge = entry.panel.querySelector<HTMLElement>('[data-results-badge]');
    const score = entry.panel.querySelector<HTMLElement>('[data-results-score]');
    const message = entry.panel.querySelector<HTMLElement>('[data-results-message]');

    if (title) {
      title.textContent = result.outcome === 'win'
        ? 'Victory'
        : result.outcome === 'lose'
        ? 'Defeat'
        : 'Game Over';
    }

    if (badge) {
      badge.className = 'thc-ac-result-badge';
      if (result.outcome === 'win') badge.classList.add('thc-ac-result-badge-win');
      if (result.outcome === 'lose') badge.classList.add('thc-ac-result-badge-lose');
      if (result.outcome === 'draw') badge.classList.add('thc-ac-result-badge-draw');
      badge.textContent = result.outcome.toUpperCase();
    }

    if (score) {
      score.textContent = result.score !== undefined ? String(result.score) : '';
    }

    if (message) {
      message.textContent = result.message ?? '';
    }
  }

  private populateError(message: string, recoverable: boolean): void {
    const entry = this.panels.get('error');
    if (!entry) return;
    const retry = entry.panel.querySelector<HTMLButtonElement>('[data-action="retry"]');
    if (retry) retry.hidden = !recoverable;
    const menu = entry.panel.querySelector<HTMLButtonElement>('[data-action="error-menu"]');
    if (menu) menu.hidden = !recoverable;
    const text = entry.panel.querySelector<HTMLElement>('[data-error-text]');
    if (text) text.textContent = message;
  }

  private populateLoading(message: string): void {
    const entry = this.panels.get('loading');
    const label = entry?.panel.querySelector<HTMLElement>('[data-loading-label]');
    if (label) label.textContent = message;
  }

  private syncModalState(): void {
    const active = this.panelStack.at(-1);
    for (const [id, entry] of this.panels) entry.overlay.inert = !!active && id !== active;
    if (this.gameLayer) this.gameLayer.inert = !!active;
    if (this.hudLayer) this.hudLayer.inert = !!active;
  }

  private getFocusableElements(panel: HTMLElement): HTMLElement[] {
    return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)]
      .filter(node => !node.closest('[hidden], [inert]') && node.getClientRects().length > 0);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const top = this.panelStack.at(-1);
    if (event.key === 'Escape') {
      if (top === 'loading' || top === 'menu') return;
      if (!top && this.bridge.getState() !== 'playing') return;
      event.preventDefault();
      event.stopPropagation();
      if (top) this.popPanel();
      else this.bridge.pause();
      return;
    }
    if (!top || event.key !== 'Tab') return;
    const panel = this.panels.get(top)?.panel;
    if (!panel) return;
    const nodes = this.getFocusableElements(panel);
    if (!nodes.length) { event.preventDefault(); panel.focus(); return; }
    const active = this.shadowRoot.activeElement;
    const target = event.shiftKey
      ? (active === nodes[0] || !nodes.includes(active as HTMLElement) ? nodes.at(-1) : null)
      : (active === nodes.at(-1) || !nodes.includes(active as HTMLElement) ? nodes[0] : null);
    if (target) { event.preventDefault(); target.focus(); }
  };

  private makeButton(text: string, variant: string, handler: () => void | Promise<void>): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `thc-ac-button ${variant}`;
    button.textContent = text;
    button.addEventListener('click', () => {
      void Promise.resolve().then(handler).catch(() => this.notify('This action could not be completed.', { type: 'error' }));
    }, { signal: this.controller.signal });
    return button;
  }

  private handlePauseClick = (): void => this.bridge.pause();
  private onFullscreenChange = (): void => this.setFullscreen(this.bridge.isFullscreen());
  private onFullscreenClick = async (): Promise<void> => {
    try { await this.bridge.toggleFullscreen(); }
    catch { this.notify('Fullscreen is unavailable.', { type: 'error' }); }
  };

  private applySettingsToRoot(): void {
    if (!this.root) return;
    const settings = this.bridge.getSettings();
    this.root.dataset.quality = settings.quality;
    this.root.dataset.reducedMotion = String(settings.reducedMotion);
    this.root.dataset.handedness = settings.handedness ?? 'right';
    this.root.style.setProperty('--thc-ac-control-scale', String(settings.controlScale ?? 1));
  }

  private confirmAndRestart(): void {
    if (window.confirm('Restart this run? Unsaved progress will be lost.')) this.bridge.restart();
  }

  private async handleImportFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 128 * 1024) { this.notify('Save file is too large.', { type: 'error' }); return; }
    const slot = '3';
    if (!window.confirm('Import into Slot 3? This replaces its current save.')) return;
    try {
      const result = await this.bridge.importSave(slot, await file.text());
      this.notify(result.ok ? 'Imported into Slot 3.' : result.error ?? 'Import failed.', { type: result.ok ? 'success' : 'error' });
      if (result.ok) await this.refreshSaveSlots();
    } catch { this.notify('Import failed.', { type: 'error' }); }
  }

  private async copyDiagnostics(): Promise<void> {
    try {
      await navigator.clipboard.writeText(JSON.stringify(this.bridge.getDiagnostics(), null, 2));
      this.notify('Diagnostics copied.', { type: 'success' });
    } catch { this.notify('Clipboard is unavailable.', { type: 'error' }); }
  }

  private downloadDiagnostics(): void {
    this.downloadText('thc-arcade-diagnostics.json', JSON.stringify(this.bridge.getDiagnostics(), null, 2), 'application/json');
  }

  private downloadText(filename: string, text: string, type: string): void {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement('a');
    anchor.download = filename;
    anchor.href = url;
    this.shadowRoot.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
