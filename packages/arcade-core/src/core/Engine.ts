import { AssetManager } from './AssetManager.js';
import { AudioManager } from './AudioManager.js';
import { GameLoop, type GameLoopOptions } from './GameLoop.js';
import { PerformanceMonitor, type EffectiveQuality } from './PerformanceMonitor.js';
import { detectCapabilities, type DeviceCapabilities } from './CapabilityDetector.js';
import { InputManager } from './InputManager.js';
import { UiManager } from '../ui/UiManager.js';
import type { UiBridge } from '../ui/UiManager.js';
import { EventBus } from './EventBus.js';
import { SaveStore } from './SaveStore.js';
import type { GameStorage } from './SaveStore.js';
import type { GameAdapter } from './GameAdapter.js';
import { defaultSettings } from './types.js';
import type { EngineSettings, EngineState, SaveResult } from './types.js';

function readable(error: unknown): string {
  return error instanceof Error && error.name === 'Error' ? error.message : 'Browser storage could not complete the operation.';
}
function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)); }
export interface EngineOptions { loopOptions?: GameLoopOptions; storage?: () => GameStorage | null; onReturn?: () => void }
export class Engine<T> implements UiBridge {
  private loop: GameLoop | null = null;
  private input: InputManager | null = null;
  private audio: AudioManager | null = null;
  private assets: AssetManager | null = null;
  private session = 0;
  private startingGeneration: number | null = null;
  private stopSimulation(): void {
    this.session++;
    this.input?.setEnabled(false);
    this.audio?.pauseAll();
    this.loop?.stop();
    this.loop = null;
  }
  private readonly capabilities: DeviceCapabilities | null;
  private readonly performanceMonitor: PerformanceMonitor | null;
  private readonly ui: UiManager;
  private readonly bus = new EventBus();
  private readonly store: SaveStore<T>;
  private readonly events = new AbortController();
  private settings: EngineSettings;
  private state: EngineState = 'menu';
  private gameState: T | null = null;
  private completedRuns = 0;
  private adapterAttached = false;
  constructor(private readonly host: HTMLElement, private readonly adapter: GameAdapter<T>, private readonly options: EngineOptions = {}) {
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(adapter.id)) throw new Error('Invalid game identifier.');
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    if (root.querySelector('[data-thc-ac]')) throw new Error('An arcade is already mounted on this host.');
    this.capabilities = adapter.fixedUpdate ? detectCapabilities() : null;
    this.performanceMonitor = this.capabilities ? new PerformanceMonitor({
      targetFps: Number.isFinite(options.loopOptions?.targetFps) ? options.loopOptions!.targetFps! : 0,
      initialQuality: this.capabilities.recommendedQuality
    }) : null;
    let reducedMotion = this.capabilities?.reducedMotion ?? false;
    if (!this.capabilities) {
      try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* optional API */ }
    }
    this.settings = { ...defaultSettings, reducedMotion };
    this.store = new SaveStore(adapter.id, options.storage ?? (() => window.localStorage), value => adapter.validate(value));
    this.ui = new UiManager({ shadowRoot: root, bus: this.bus, bridge: this, capabilities: { ...adapter.capabilities, audio: Boolean(adapter.audioOptions || adapter.capabilities?.audio), returnLink: Boolean(options.onReturn) } });
    this.ui.mount();
    const gameLayer = this.ui.getGameLayer();
    if (!gameLayer) throw new Error('The game surface could not be mounted.');
    this.adapterAttached = true;
    try {
      if (adapter.assetOptions || adapter.assets?.length) this.assets = new AssetManager(adapter.assetOptions);
      if (adapter.audioOptions) {
        this.audio = new AudioManager({ ...adapter.audioOptions, masterVolume: this.settings.masterVolume, muted: this.settings.muted });
        this.audio.pauseAll();
      }
      if (adapter.inputOptions && adapter.fixedUpdate) {
        this.input = new InputManager(gameLayer, { ...adapter.inputOptions, enabled: false,
          handedness: this.settings.handedness, controlScale: this.settings.controlScale });
        this.input.attach();
      }
      adapter.mount(gameLayer, input => this.act(input), this.input ?? undefined, this.audio ?? undefined, this.assets ?? undefined);
    }
    catch (error) {
      try { this.releaseAdapter(); } catch { /* keep the original startup failure */ }
      gameLayer.replaceChildren();
      this.fail(error, false);
      return;
    }
    if (this.audio) {
      const unlock = (event: Event) => {
        if (event.isTrusted && this.state === 'playing' && !document.hidden) void this.audio?.unlock();
      };
      for (const type of ['click', 'pointerup', 'keydown']) root.addEventListener(type, unlock, { signal: this.events.signal });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    }, { signal: this.events.signal });
    window.addEventListener('pagehide', () => this.pause(), { signal: this.events.signal });
    if (adapter.assets?.length && this.assets) {
      this.state = 'loading';
      this.ui.showLoading('Loading game assets…');
      void this.prepareAssets();
    } else this.ui.showMenu();
  }
  private async prepareAssets(): Promise<void> {
    const assets = this.assets, generation = this.session;
    if (!assets || !this.adapter.assets || this.state !== 'loading') return;
    try {
      const result = await assets.loadManifest(this.adapter.assets, {
        signal: this.events.signal,
        onProgress: p => {
          if (this.isCurrent(generation) && this.state === 'loading')
            this.ui.updateLoading(p.loaded + p.failed + p.cancelled, p.total, `${p.loaded} loaded, ${p.failed} failed, ${p.cancelled} cancelled / ${p.total}`);
        }
      });
      if (!this.isCurrent(generation) || this.state !== 'loading') return;
      if (result.cancelled || result.failed.some(f=>!f.optional)) throw new Error('Required game assets were not loaded');
      this.adapter.onAssetsLoaded?.(result);
      if (!this.isCurrent(generation) || this.state !== 'loading') return;
      this.state = 'menu';
      this.ui.showMenu();
      if (result.failed.length) this.ui.notify('Some optional game assets are unavailable.');
    } catch (error) {
      if (!this.isCurrent(generation)) return;
      try { this.releaseAdapter(); } catch { /* retain the startup failure */ }
      this.ui.getGameLayer()?.replaceChildren();
      this.fail(error, false);
    }
  }
  getTitle() { return this.adapter.title; }
  getSubtitle() { return this.adapter.subtitle ?? ''; }
  getInstructions() { return this.adapter.instructions; }
  getSettings() { return { ...this.settings }; }
  getState() { return this.state; }
  getProgression() { return { completedRuns: this.completedRuns }; }
  getDiagnostics() {
    return { game: this.adapter.id, state: this.state, hasRun: this.gameState !== null, completedRuns: this.completedRuns,
      capabilities: this.capabilities ?? null, performance: this.performanceMonitor?.getSnapshot() ?? null, audio: this.audio?.getStats() ?? null, assets: this.assets?.getStats() ?? null };
  }
  getEffectiveQuality(): EffectiveQuality {
    return this.settings.quality !== 'auto' && this.settings.quality ? this.settings.quality : this.performanceMonitor?.getEffectiveQuality() ?? 'high';
  }
  private renderSettings(): Readonly<EngineSettings> {
    return this.performanceMonitor && this.settings.quality === 'auto'
      ? { ...this.settings, quality: this.getEffectiveQuality() } : this.settings;
  }
  private clearRunAudio(): void {
    void this.audio?.stopMusic({ fadeOutMs: 0 });
    this.audio?.stopAllSfx();
  }
  startNew(): void {
    if (!this.adapterAttached || this.state === 'destroyed' || this.state === 'loading') return;
    // Retire the previous run before calling user-supplied initialization.
    this.stopSimulation();
    const generation = this.session;
    this.clearRunAudio();
    this.state = 'menu';
    this.gameState = null;
    try {
      const state = this.adapter.newGame();
      if (this.isCurrent(generation)) this.enter(state);
    } catch (error) { if (this.isCurrent(generation)) this.fail(error); }
  }
  continueGame(): void {
    if (!this.adapterAttached || this.state === 'destroyed' || this.state === 'loading') return;
    try {
      const slots = this.store.list().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      if (!slots.length) { this.ui.notify('No saved run to continue.'); return; }
      void this.loadFromSlot(slots[0].slot).then(result => {
        if (!result.ok && !this.events.signal.aborted) this.ui.notify(result.error ?? 'Load failed.', { type: 'error' });
      });
    } catch (error) { this.ui.notify(readable(error), { type: 'error' }); }
  }
  pause(): void {
    if (this.state !== 'playing' || this.gameState === null) return;
    this.stopSimulation();
    const generation = this.session;
    this.state = 'paused';
    this.performanceMonitor?.pause();
    try {
      this.adapter.render(this.gameState, false, this.renderSettings());
      if (this.isCurrent(generation)) this.ui.showPause();
    } catch (error) { if (this.isCurrent(generation)) this.fail(error); }
  }
  resume(): void {
    if (document.hidden || this.state !== 'paused' || this.gameState === null) return;
    this.enter(this.gameState);
  }
  restart() { this.startNew(); }
  quitToMenu() {
    if (!this.adapterAttached || this.state === 'destroyed' || this.state === 'loading') return;
    this.stopSimulation();
    const generation = this.session;
    const previous = this.gameState;
    const wasPlaying = this.state === 'playing';
    this.clearRunAudio();
    this.state = 'menu';
    this.gameState = null;
    try {
      if (wasPlaying && previous !== null) this.adapter.render(previous, false, this.renderSettings());
      if (this.isCurrent(generation)) this.ui.showMenu();
    } catch (error) { if (this.isCurrent(generation)) this.fail(error); }
  }
  returnToArcade() {
    if (this.events.signal.aborted) return;
    // A host callback may navigate, hide or reuse the container without
    // destroying it. Stop the old session before giving control to the host.
    this.quitToMenu();
    if (!this.events.signal.aborted && (this.state === 'menu' || !this.adapterAttached)) this.options.onReturn?.();
  }
  updateSettings(partial: Partial<EngineSettings>) {
    if (this.state === 'destroyed') return;
    const next = { ...this.settings };
    if (Number.isFinite(partial.masterVolume)) next.masterVolume = clamp(partial.masterVolume!, 0, 1);
    if (typeof partial.muted === 'boolean') next.muted = partial.muted;
    if (partial.quality && ['auto','low','medium','high'].includes(partial.quality)) next.quality = partial.quality;
    if (typeof partial.reducedMotion === 'boolean') next.reducedMotion = partial.reducedMotion;
    if (partial.handedness === 'left' || partial.handedness === 'right') next.handedness = partial.handedness;
    if (Number.isFinite(partial.controlScale)) next.controlScale = clamp(partial.controlScale!, 0.75, 1.5);
    this.settings = next;
    this.audio?.setMasterVolume(next.masterVolume);
    this.audio?.setMuted(next.muted);
    this.performanceMonitor?.setMode(next.quality);
    this.input?.setHandedness(next.handedness);
    if (partial.controlScale !== undefined) this.input?.setControlScale(next.controlScale);
    const generation = this.session;
    try {
      this.bus.emit('engine:settings-changed', {});
      if (this.isCurrent(generation) && this.gameState !== null) this.adapter.render(this.gameState, this.state === 'playing', this.renderSettings());
    } catch (error) { if (this.isCurrent(generation)) this.fail(error); }
  }
  isFullscreen() { return document.fullscreenElement === this.host; }
  async toggleFullscreen() {
    if (this.isFullscreen()) await document.exitFullscreen();
    else if (this.host.requestFullscreen) await this.host.requestFullscreen();
    else throw new Error('Fullscreen unavailable.');
  }
  async listSaveSlots() { return this.store.list(); }
  async saveToSlot(slot: string): Promise<SaveResult> {
    if (this.gameState === null || !['playing','paused'].includes(this.state)) return { ok: false, error: 'Start or load a run first.' };
    return this.operation(() => this.store.write(slot, this.gameState as T));
  }
  async loadFromSlot(slot: string): Promise<SaveResult> {
    if (this.state === 'destroyed') return { ok: false, error: 'The game is closed.' };
    if (this.state === 'loading') return { ok: false, error: 'Game assets are loading.' };
    if (!this.adapterAttached) return { ok: false, error: 'The game surface is unavailable.' };
    const generation = this.session;
    let saved;
    try { saved = this.store.read(slot); } catch (error) { return { ok: false, error: readable(error) }; }
    if (!this.isCurrent(generation)) return { ok: false, error: 'The load was superseded.' };
    if (!saved) return { ok: false, error: 'No save in this slot.' };
    return this.enter(saved.data)
      ? { ok: true }
      : { ok: false, error: 'The game could not open this save.' };
  }
  async deleteSlot(slot: string): Promise<SaveResult> { return this.operation(() => this.store.delete(slot)); }
  async importSave(slot: string, json: string): Promise<SaveResult> { return this.operation(() => this.store.import(slot,json)); }
  async exportSave(slot: string) { const value = this.store.read(slot); return value ? JSON.stringify(value,null,2) : null; }
  destroy(): void {
    if (this.state === 'destroyed') return;
    this.state = 'destroyed';
    this.performanceMonitor?.dispose();
    this.stopSimulation();
    this.events.abort();
    try { this.releaseAdapter(); } finally { this.gameState = null; this.ui.destroy(); this.bus.clear(); }
  }
  private releaseAdapter(): void {
    if (!this.adapterAttached) return;
    this.adapterAttached = false;
    try { this.adapter.destroy(); } finally {
      try { this.input?.destroy(); } finally {
        this.input = null;
        try { this.audio?.dispose(); } finally {
          this.audio = null;
          this.assets?.dispose();
          this.assets = null;
        }
      }
    }
  }
  private operation(action: () => void): SaveResult {
    if (this.state === 'destroyed') return { ok: false, error: 'The game is closed.' };
    try { action(); return { ok: true }; }
    catch (error) { return { ok: false, error: readable(error) }; }
  }
  private isCurrent(generation: number): boolean {
    return generation === this.session && !this.events.signal.aborted;
  }
  private enter(state: T): boolean {
    if (!this.adapterAttached || this.events.signal.aborted) return false;
    this.stopSimulation();
    const generation = this.session;
    if (this.state !== 'paused' || this.gameState !== state) this.clearRunAudio();
    if (this.state !== 'paused' || this.gameState !== state) this.performanceMonitor?.reset();
    this.gameState = state;
    this.startingGeneration = generation;
    try {
      if (document.hidden) {
        this.state = 'paused';
        this.performanceMonitor?.pause();
        this.adapter.render(state, false, this.renderSettings());
        if (!this.isCurrent(generation)) return false;
        this.ui.showPause();
        return this.isCurrent(generation);
      }
      this.state = 'playing';
      this.performanceMonitor?.resume();
      this.audio?.resumeAll();
      this.adapter.render(state, true, this.renderSettings());
      if (!this.isCurrent(generation)) return false;
      // User code can synchronously pause, restart or destroy the engine.
      const score = this.adapter.score(state);
      if (!this.isCurrent(generation)) return false;
      this.ui.hidePanels();
      this.ui.showHud();
      this.ui.setScore(score);
      if (this.adapter.focus) this.adapter.focus();
      else if (this.input) this.ui.getGameLayer()?.focus({ preventScroll: true });
      if (!this.isCurrent(generation)) return false;
      this.input?.setEnabled(true);
      const update = this.adapter.fixedUpdate;
      if (!update) return true;
      const loop = new GameLoop(this.options.loopOptions);
      this.loop = loop;

      loop.start({
        update: dt => {
          if (!this.isCurrent(generation) || this.gameState === null) return;
          if (document.hidden) { this.pause(); return; }
          const input = this.input;
          input?.pollGamepads();
          let next;
          try { next = update.call(this.adapter, this.gameState, dt, input ?? undefined); }
          finally { if (this.isCurrent(generation)) input?.endFrame(); }
          if (!next || generation !== this.session) return;
          this.gameState = next.state;
          const result = next.event.result;
          if (!result) return;
          this.stopSimulation();
          const finished = this.session;
          this.clearRunAudio();
          this.state = 'results';
          this.completedRuns++;
          try {
            this.adapter.render(next.state, false, this.renderSettings());
            if (finished !== this.session) return;
            this.ui.setScore(next.event.score);
            this.ui.showResults(result);
          } catch (error) { if (finished === this.session) this.fail(error); }
        },
        render: alpha => {
          if (!this.isCurrent(generation) || this.gameState === null) return;
          if (document.hidden) { this.pause(); return; }
          if (this.adapter.renderFrame) this.adapter.renderFrame(this.gameState, this.renderSettings(), alpha);
          else this.adapter.render(this.gameState, true, this.renderSettings());
          if (generation !== this.session) return;
          const current = this.adapter.score(this.gameState);
          if (generation === this.session) this.ui.setScore(current);
        },
        onFrame: info => {
          if (this.isCurrent(generation)) this.performanceMonitor?.recordFrame({
            intervalMs: info.rawDeltaMs, simulationSteps: info.steps, droppedSimulationMs: info.droppedMs
          });
        },
        onError: error => { if (this.isCurrent(generation)) this.fail(error); }
      });
      return this.isCurrent(generation) && loop.isRunning;
    } catch (error) {
      if (this.isCurrent(generation)) this.fail(error);
      return false;
    } finally {
      if (this.startingGeneration === generation) this.startingGeneration = null;
    }
  }
  private act(input: unknown): void {
    if (this.state !== 'playing' || this.gameState === null || this.startingGeneration === this.session) return;
    if (document.hidden) { this.pause(); return; }
    let activeSession = this.session;
    try {
      const outcome = this.adapter.act(this.gameState, input);
      if (!outcome || activeSession !== this.session || this.events.signal.aborted || this.getState() !== 'playing') return;
      this.gameState = outcome.state;
      const result = outcome.event.result;
      if (result) {
        this.stopSimulation();
        activeSession = this.session;
        this.clearRunAudio();
        this.state = 'results';
        this.completedRuns++;
      }
      this.adapter.render(outcome.state, !result, this.renderSettings());
      if (!this.isCurrent(activeSession) || this.gameState !== outcome.state) return;
      this.ui.setScore(outcome.event.score);
      if (result) this.ui.showResults(result);
    } catch (error) { if (this.isCurrent(activeSession)) this.fail(error); }
  }
  private fail(_error: unknown, recoverable = true): void {
    if (this.events.signal.aborted) return;
    this.stopSimulation();
    this.clearRunAudio();
    this.state = 'error';
    this.ui.showError(recoverable ? 'The game could not continue. Restart or return to the menu.' : 'The game surface could not start. Reload this page to try again.', recoverable);
  }
}

