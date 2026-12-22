import type { AssetSpec, ManifestLoadResult } from '../core/AssetManager.js';
import type { AudioManager } from '../core/AudioManager.js';
import type { InputManager } from '../core/InputManager.js';
import { CanvasSurface } from '../core/CanvasSurface.js';
import type { GameAction, GameAdapter } from '../core/GameAdapter.js';
import type { EngineSettings } from '../core/types.js';

const sweep = 1000;
const goal = 5;
export interface StrikeState { elapsed: number; previous: number; streak: number; lastHitPass: number }
export function markerAt(ms: number): number {
  const phase = (ms % (sweep * 2)) / sweep;
  return 1 - Math.abs(1 - phase);
}
const target = (ms: number) => Math.abs(markerAt(ms) - 0.5) <= 0.1 + 1e-9;
export function strikeAt(state: StrikeState, displayed: number) {
  const pass = Math.floor(displayed / sweep);
  if (pass === state.lastHitPass) return null;
  if (!target(displayed)) return { ...state, streak: 0 };
  return { ...state, streak: state.streak + 1, lastHitPass: pass };
}

/** Original short, low-amplitude PCM cue; no downloaded assets or music. */
export function strikeCue(frequency: number): ArrayBuffer {
  const sampleRate = 24000, samples = 2400;
  const bytes = new ArrayBuffer(44 + samples * 2), data = new DataView(bytes);
  const ascii = (at: number, value: string) => { for (let i = 0; i < value.length; i++) data.setUint8(at + i, value.charCodeAt(i)); };
  ascii(0, 'RIFF'); data.setUint32(4, bytes.byteLength - 8, true); ascii(8, 'WAVE');
  ascii(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true);
  data.setUint16(22, 1, true); data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true);
  ascii(36, 'data'); data.setUint32(40, samples * 2, true);
  const hz = Number.isFinite(frequency) ? Math.max(100, Math.min(1200, frequency)) : 440;
  for (let i = 0; i < samples; i++) {
    const envelope = Math.min(1, i / 120, (samples - 1 - i) / 480);
    data.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * hz * i / sampleRate) * envelope * 3000), true);
  }
  return bytes;
}

export class CenterStrike implements GameAdapter<StrikeState> {
  readonly id = 'center-strike-v2';
  readonly title = 'Center Strike';
  readonly instructions = 'Strike when the marker is in the center zone. Land five hits on separate passes. A miss clears your streak. Use the Strike button, Enter or Space when it has focus, or gamepad button 0.';
  readonly inputOptions = { bindings: {}, gamepadBindings: { strike: [{button: 0}] }, gesturesConfig: { enabled: false } };
  readonly audioOptions = { maxSfxInstances: 2 };
  readonly assets?: readonly AssetSpec[];
  private cueBytes = new Map<string, ArrayBuffer>();
  /** Staging may supply a same-origin directory for original bundled cues. */
  constructor(cueBase?: string) {
    if (cueBase) this.assets = ['hit','miss'].map(key => ({key,kind:'audio',url:new URL(key+'.wav',cueBase).href,optional:true,retries:0,timeoutMs:3000}));
  }
  onAssetsLoaded(result: ManifestLoadResult): void {
    this.cueBytes.clear();
    for (const key of ['hit','miss']) {
      const bytes = result.loaded.get(key);
      if (bytes instanceof ArrayBuffer) this.cueBytes.set(key,bytes);
    }
  }
  private async decodeCue(audio: AudioManager, key: string, hz: number): Promise<boolean> {
    if (audio.hasBuffer(key)) return true;
    const bundled = this.cueBytes.get(key);
    if (bundled && await audio.decodeAudioData(key,bundled)) return true;
    return Boolean(await audio.decodeAudioData(key,strikeCue(hz)));
  }
  private audio: AudioManager | null = null;
  private audioButton: HTMLButtonElement | null = null;
  private audioStatus: HTMLElement | null = null;
  private active = false;
  private activation = 0;
  private preparing = false;
  private surface: CanvasSurface | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private board: HTMLElement | null = null;
  private readiness: HTMLElement | null = null;
  private button: HTMLButtonElement | null = null;
  private events: AbortController | null = null;
  private shown = 0;
  newGame(): StrikeState { return { elapsed: 0, previous: 0, streak: 0, lastHitPass: -1 }; }
  validate(value: unknown): StrikeState | null {
    if (!value || typeof value !== 'object') return null;
    const { elapsed, streak, lastHitPass } = value as Partial<StrikeState>;
    if (typeof elapsed !== 'number' || !Number.isFinite(elapsed) || elapsed < 0 || elapsed > Number.MAX_SAFE_INTEGER ||
        typeof streak !== 'number' || !Number.isInteger(streak) || streak < 0 || streak >= goal ||
        typeof lastHitPass !== 'number' || !Number.isSafeInteger(lastHitPass) || lastHitPass < -1 || lastHitPass > Math.floor(elapsed / sweep) ||
        (streak > 0 && lastHitPass < streak - 1)) return null;
    return { elapsed, previous: elapsed, streak, lastHitPass };
  }
  score(state: StrikeState): number { return state.streak; }
  mount(layer: HTMLElement, action: (input: unknown) => void, _input?: InputManager, audio?: AudioManager): void {
    if (this.board) throw new Error('This adapter is already mounted.');
    const board = document.createElement('section');
    this.board = board;
    board.className = 'thc-strike';
    board.setAttribute('aria-label', 'Center Strike play area');
    const style = document.createElement('style');
    style.textContent = `
      .thc-strike {position:absolute;inset:14% 0 0;display:grid;align-content:center;gap:.75rem;padding:1rem;max-width:44rem;margin:auto;color:#fff}
      .thc-strike canvas {display:block;width:100%;height:clamp(110px,24vh,185px)}
      .thc-strike p {margin:0;min-height:1.5em}
      .thc-strike button {min-height:44px;justify-self:start}
    `;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    this.ctx = canvas.getContext('2d');
    this.surface = new CanvasSurface(canvas);
    this.readiness = document.createElement('p');
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'thc-ac-button thc-ac-button-primary';
    this.button.textContent = 'Strike';
    this.button.disabled = true;
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    this.button.addEventListener('keydown', event => {
      if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
    }, options);
    this.button.addEventListener('click', () => action('strike'), options);
    board.append(style, canvas, this.readiness, this.button);
    this.audio = audio ?? null;
    if (audio?.isSupported()) {
      this.audioButton = document.createElement('button');
      this.audioButton.type = 'button';
      this.audioButton.className = 'thc-ac-button';
      this.audioButton.textContent = 'Enable / test sound';
      this.audioButton.disabled = true;
      this.audioStatus = document.createElement('p');
      this.audioStatus.setAttribute('role', 'status');
      this.audioButton.addEventListener('click', event => {
        if (event.isTrusted && this.active) void this.prepareSound();
      }, options);
      board.append(this.audioButton, this.audioStatus);
    }
    layer.append(board);
  }
  private async prepareSound(): Promise<void> {
    const audio = this.audio;
    if (!audio || this.preparing || !this.active) return;
    this.preparing = true;
    const activation = this.activation;
    if (this.audioButton) this.audioButton.disabled = true;
    try {
      const unlocked = await audio.unlock();
      if (this.audio !== audio) return;
      const hit = unlocked && await this.decodeCue(audio,'hit',660);
      const miss = hit && await this.decodeCue(audio,'miss',220);
      if (this.audio !== audio) return;
      if (this.audioStatus) this.audioStatus.textContent = miss ? 'Sound prepared. Mute and volume are in settings.' : 'Sound unavailable. You can continue playing.';
      if (miss && this.active && activation === this.activation) audio.playSfx('hit', {volume: .5});
    } catch {
      if (this.audio === audio && this.audioStatus) this.audioStatus.textContent = 'Sound unavailable. You can continue playing.';
    } finally {
      if (this.audio === audio) {
        this.preparing = false;
        if (this.audioButton) this.audioButton.disabled = !this.active;
      }
    }
  }
  fixedUpdate(state: StrikeState, dt: number, input?: InputManager): { state: StrikeState; event: GameAction } {
    const next = input?.wasPressed('strike') ? this.act(state, 'strike') : null;
    if (next?.event.result) return next;
    const current = next?.state ?? state;
    return { state: { ...current, previous: current.elapsed, elapsed: current.elapsed + dt }, event: { score: current.streak } };
  }
  act(state: StrikeState, input: unknown): { state: StrikeState; event: GameAction } | null {
    if (input !== 'strike') return null;
    const next = strikeAt(state, this.shown);
    if (!next) return null;
    // Feedback is optional; the final winning action is immediately retired by Engine.
    if (next.streak !== goal) this.audio?.playSfx(next.streak > state.streak ? 'hit' : 'miss', {volume: .5});
    const result = next.streak === goal ? { outcome: 'win' as const, score: goal, message: 'Five separate passes hit.' } : undefined;
    return { state: next, event: { score: next.streak, result } };
  }
  render(state: StrikeState, active: boolean, settings: Readonly<EngineSettings>): void {
    if (this.active !== active) this.activation++;
    this.active = active;
    if (this.audioButton) this.audioButton.disabled = !active || this.preparing;
    if (this.button) this.button.disabled = !active;
    this.draw(state.elapsed, settings.reducedMotion, state);
  }
  renderFrame(state: StrikeState, settings: Readonly<EngineSettings>, alpha: number): void {
    this.draw(state.previous + (state.elapsed - state.previous) * alpha, settings.reducedMotion, state);
  }
  private draw(ms: number, reduce: boolean, state: StrikeState): void {
    this.shown = ms;
    const inZone = target(ms);
    const spent = Math.floor(ms / sweep) === state.lastHitPass;
    const cue = spent ? 'Hit recorded. Wait for the next pass.' : inZone ? 'In the zone. Strike now.' : 'Wait for the center zone.';
    if (this.readiness && this.readiness.textContent !== cue) this.readiness.textContent = cue;
    const size = this.surface?.begin();
    if (!size || !this.ctx) return;
    const { width: w, height: h } = size;
    const ctx = this.ctx;
    ctx.fillStyle = '#10281f'; ctx.fillRect(0,0,w,h);
    ctx.fillStyle = inZone && !spent ? '#4ed999' : '#268260';
    ctx.fillRect(.4*w,.3*h,.2*w,.4*h);
    if (!reduce) { ctx.fillStyle = '#fff'; ctx.fillRect(markerAt(ms)*w-3,.25*h,6,.5*h); }
  }
  focus(): void { this.button?.focus({ preventScroll: true }); }
  destroy(): void {
    this.events?.abort(); this.surface?.dispose(); this.board?.remove();
    this.events = null; this.surface = null; this.ctx = null; this.board = null;
    this.button = null; this.readiness = null; this.audioButton = null; this.audioStatus = null;
    this.cueBytes.clear(); this.audio = null; this.active = false; this.activation++; this.preparing = false;
  }
}

