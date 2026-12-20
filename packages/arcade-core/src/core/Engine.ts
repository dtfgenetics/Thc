import { GameLoop, type GameLoopOptions } from './GameLoop.js';
import type { GameAction } from './GameAdapter.js';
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
  private session = 0;
  private stopSimulation(): void {
    this.session++;
    this.loop?.stop();
    this.loop = null;
  }
  private readonly ui: UiManager;
  private readonly bus = new EventBus();
  private readonly store: SaveStore<T>;
  private readonly events = new AbortController();
  private settings: EngineSettings;
  private state: EngineState = 'menu';
  private gameState: T | null = null;
  private completedRuns = 0;
  private adapterAttached = false;
  constructor(private readonly host: HTMLElement, private readonly adapter: GameAdapter<T> & {
    /** Opt in to fixed updates. Return null for no change. */
    fixedUpdate?(state: T, dtMs: number): { state: T; event: GameAction } | null;
  }, private readonly options: EngineOptions = {}) {
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(adapter.id)) throw new Error('Invalid game identifier.');
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    if (root.querySelector('[data-thc-ac]')) throw new Error('An arcade is already mounted on this host.');
    this.settings = { ...defaultSettings, reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches };
    this.store = new SaveStore(adapter.id, options.storage ?? (() => window.localStorage), value => adapter.validate(value));
    this.ui = new UiManager({ shadowRoot: root, bus: this.bus, bridge: this, capabilities: { ...adapter.capabilities, returnLink: Boolean(options.onReturn) } });
    this.ui.mount();
    const gameLayer = this.ui.getGameLayer();
    if (!gameLayer) throw new Error('The game surface could not be mounted.');
    this.adapterAttached = true;
    try { adapter.mount(gameLayer, input => this.act(input)); }
    catch (error) {
      try { this.releaseAdapter(); } catch { /* keep the original startup failure */ }
      gameLayer.replaceChildren();
      this.fail(error, false);
      return;
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    }, { signal: this.events.signal });
    window.addEventListener('pagehide', () => this.pause(), { signal: this.events.signal });
    this.ui.showMenu();
  }
  getTitle() { return this.adapter.title; }
  getSubtitle() { return this.adapter.subtitle ?? ''; }
  getInstructions() { return this.adapter.instructions; }
  getSettings() { return { ...this.settings }; }
  getState() { return this.state; }
  getProgression() { return { completedRuns: this.completedRuns }; }
  getDiagnostics() {
    return { game: this.adapter.id, state: this.state, hasRun: this.gameState !== null, completedRuns: this.completedRuns };
  }
  startNew(): void {
    if (!this.adapterAttached || this.state === 'destroyed') return;
    try { this.enter(this.adapter.newGame()); } catch (error) { this.fail(error); }
  }
  continueGame(): void {
    if (!this.adapterAttached || this.state === 'destroyed') return;
    try {
      const slots = this.store.list().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      if (!slots.length) { this.ui.notify('No saved run to continue.'); return; }
      void this.loadFromSlot(slots[0].slot).then(result => { if (!result.ok) this.ui.notify(result.error ?? 'Load failed.', { type: 'error' }); });
    } catch (error) { this.ui.notify(readable(error), { type: 'error' }); }
  }
  pause(): void {
    if (this.state !== 'playing' || this.gameState === null) return;
    this.stopSimulation();
    this.state = 'paused';
    try { this.adapter.render(this.gameState, false, this.settings); if (!this.events.signal.aborted) this.ui.showPause(); }
    catch (error) { this.fail(error); }
  }
  resume(): void {
    if (document.hidden || this.state !== 'paused' || this.gameState === null) return;
    try { this.enter(this.gameState); } catch (error) { this.fail(error); }
  }
  restart() { this.startNew(); }
  quitToMenu() {
    if (!this.adapterAttached || this.state === 'destroyed') return;
    this.stopSimulation();
    const previous = this.gameState;
    const wasPlaying = this.state === 'playing';
    this.state = 'menu';
    this.gameState = null;
    try {
      if (wasPlaying && previous !== null) this.adapter.render(previous, false, this.settings);
      this.ui.showMenu();
    } catch (error) { this.fail(error); }
  }
  returnToArcade() { if (this.options.onReturn) this.options.onReturn(); else this.quitToMenu(); }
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
    this.bus.emit('engine:settings-changed', {});
    try { if (this.gameState !== null) this.adapter.render(this.gameState, this.state === 'playing', next); }
    catch (error) { this.fail(error); }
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
    if (!this.adapterAttached) return { ok: false, error: 'The game surface is unavailable.' };
    let saved;
    try { saved = this.store.read(slot); } catch (error) { return { ok: false, error: readable(error) }; }
    if (!saved) return { ok: false, error: 'No save in this slot.' };
    try { this.enter(saved.data); return { ok: true }; }
    catch (error) { this.fail(error); return { ok: false, error: 'The game could not open this save.' }; }
  }
  async deleteSlot(slot: string): Promise<SaveResult> { return this.operation(() => this.store.delete(slot)); }
  async importSave(slot: string, json: string): Promise<SaveResult> { return this.operation(() => this.store.import(slot,json)); }
  async exportSave(slot: string) { const value = this.store.read(slot); return value ? JSON.stringify(value,null,2) : null; }
  destroy(): void {
    if (this.state === 'destroyed') return;
    this.state = 'destroyed';
    this.stopSimulation();
    this.events.abort();
    try { this.releaseAdapter(); } finally { this.gameState = null; this.ui.destroy(); this.bus.clear(); }
  }
  private releaseAdapter(): void {
    if (!this.adapterAttached) return;
    this.adapterAttached = false;
    this.adapter.destroy();
  }
  private operation(action: () => void): SaveResult {
    if (this.state === 'destroyed') return { ok: false, error: 'The game is closed.' };
    try { action(); return { ok: true }; }
    catch (error) { return { ok: false, error: readable(error) }; }
  }
  private enter(state: T): void {
    this.stopSimulation();
    const generation = this.session;
    this.gameState = state;
    if (document.hidden) {
      this.state = 'paused';
      this.adapter.render(state, false, this.settings);
      if (!this.events.signal.aborted) this.ui.showPause();
      return;
    }
    this.state = 'playing';
    this.adapter.render(state, true, this.settings);
    if (this.events.signal.aborted || this.gameState !== state || this.getState() !== 'playing') return;
    this.ui.hidePanels();
    this.ui.showHud();
    this.ui.setScore(this.adapter.score(state));
    this.adapter.focus?.();
    const update = this.adapter.fixedUpdate;
    if (!update || generation !== this.session) return;
    const loop = new GameLoop(this.options.loopOptions);
    this.loop = loop;
    let score = this.adapter.score(state);
    loop.start({
      update: dt => {
        if (generation !== this.session || this.gameState === null) return;
        const next = update.call(this.adapter, this.gameState, dt);
        if (!next || generation !== this.session) return;
        this.gameState = next.state;
        const result = next.event.result;
        if (!result) return;
        this.stopSimulation();
        const finished = this.session;
        this.state = 'results';
        this.completedRuns++;
        try {
          this.adapter.render(next.state, false, this.settings);
          if (finished !== this.session) return;
          this.ui.setScore(next.event.score);
          this.ui.showResults(result);
        } catch (error) { if (finished === this.session) this.fail(error); }
      },
      render: () => {
        if (generation !== this.session || this.gameState === null) return;
        this.adapter.render(this.gameState, true, this.settings);
        if (generation !== this.session) return;
        const current = this.adapter.score(this.gameState);
        if (current !== score) this.ui.setScore(score = current);
      },
      onError: error => { if (generation === this.session) this.fail(error); }
    });
  }
  private act(input: unknown): void {
    if (this.state !== 'playing' || this.gameState === null) return;
    try {
      const activeSession = this.session;
      const outcome = this.adapter.act(this.gameState, input);
      if (!outcome || activeSession !== this.session || this.events.signal.aborted || this.getState() !== 'playing') return;
      this.gameState = outcome.state;
      const result = outcome.event.result;
      if (result) { this.stopSimulation(); this.state = 'results'; this.completedRuns++; }
      this.adapter.render(outcome.state, !result, this.settings);
      if (this.events.signal.aborted || this.gameState !== outcome.state) return;
      this.ui.setScore(outcome.event.score);
      if (result) this.ui.showResults(result);
    } catch (error) { this.fail(error); }
  }
  private fail(_error: unknown, recoverable = true): void {
    if (this.events.signal.aborted) return;
    this.stopSimulation();
    this.state = 'error';
    this.ui.showError(recoverable ? 'The game could not continue. Restart or return to the menu.' : 'The game surface could not start. Reload this page to try again.', recoverable);
  }
}
