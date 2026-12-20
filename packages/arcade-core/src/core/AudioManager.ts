/** Per-instance Web Audio graph. No timers, RAF or DOM listeners. */
export interface AudioContextLike {
  readonly state: AudioContextState | 'interrupted';
  readonly sampleRate: number;
  readonly currentTime: number;
  readonly destination: AudioNode;
  createGain(): GainNode;
  createBufferSource(): AudioBufferSourceNode;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer>;
}
export type AudioContextConstructor = new () => AudioContextLike;
export interface AudioEnvironment {
  /** Explicit null disables audio, even in browsers with Web Audio. */
  readonly AudioContextClass?: AudioContextConstructor | null;
}
export interface AudioManagerOptions {
  readonly masterVolume?: number;
  readonly musicVolume?: number;
  readonly sfxVolume?: number;
  readonly muted?: boolean;
  readonly maxSfxInstances?: number;
  readonly defaultFadeMs?: number;
  readonly environment?: AudioEnvironment;
}
export interface PlayMusicOptions { readonly loop?: boolean; readonly fadeInMs?: number; readonly volume?: number }
export interface PlaySfxOptions { readonly volume?: number; readonly playbackRate?: number; readonly when?: number }
export interface CrossfadeOptions extends PlayMusicOptions { readonly fadeOutMs?: number }
export interface StopMusicOptions { readonly fadeOutMs?: number }
export interface AudioStats {
  readonly supported: boolean; readonly unlocked: boolean; readonly paused: boolean; readonly disposed: boolean;
  readonly bufferCount: number; readonly musicPlaying: boolean; readonly currentMusic: string | null;
  readonly activeSfxCount: number; readonly liveSourceCount: number;
  readonly contextState: AudioContextLike['state'] | null;
}
interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  key: string;
  music: boolean;
  fadeStart: number;
  fadeEnd: number;
  target: number;
}
const bounded = (v: number | undefined, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
const volume = (v: number) => bounded(v, 0, 0, 1);
function attempt(action: () => void): void { try { action(); } catch { /* best-effort browser cleanup */ } }
function resolveClass(env?: AudioEnvironment): AudioContextConstructor | null {
  try {
    if (env?.AudioContextClass !== undefined) return env.AudioContextClass;
    const g = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
    return typeof g.AudioContext === 'function' ? g.AudioContext :
      typeof g.webkitAudioContext === 'function' ? g.webkitAudioContext : null;
  } catch { return null; }
}
export class AudioManager {
  private readonly ctor: AudioContextConstructor | null;
  private readonly maxSfx: number;
  private readonly fadeMs: number;
  private context: AudioContextLike | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private masterVolume: number;
  private musicVolume: number;
  private sfxVolume: number;
  private muted: boolean;
  private unlocked = false;
  private paused = false;
  private disposed = false;
  private transition: Promise<boolean> | null = null;
  private intent = 0;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly decoding = new Map<string, symbol>();
  private readonly voices = new Set<Voice>();
  private current: Voice | null = null;

  constructor(options: AudioManagerOptions = {}) {
    this.ctor = resolveClass(options.environment);
    this.maxSfx = Math.floor(bounded(options.maxSfxInstances, 8, 1, 64));
    this.fadeMs = bounded(options.defaultFadeMs, 300, 0, 30000);
    this.masterVolume = volume(options.masterVolume ?? .7);
    this.musicVolume = volume(options.musicVolume ?? .6);
    this.sfxVolume = volume(options.sfxVolume ?? .8);
    this.muted = options.muted === true;
  }
  isSupported(): boolean { return !this.disposed && this.ctor !== null; }
  isUnlocked(): boolean { return !this.disposed && this.unlocked && this.context?.state !== 'closed'; }
  /** Call directly from a trusted user gesture; no context is made during construction. */
  async unlock(): Promise<boolean> {
    if (!this.isSupported() || this.paused || !this.ensureGraph()) return false;
    if (this.transition) return this.transition;
    return this.reconcile();
  }
  private ensureGraph(): boolean {
    if (this.context) return this.context.state !== 'closed';
    if (!this.ctor) return false;
    let ctx: AudioContextLike | null = null;
    const gains: GainNode[] = [];
    try {
      ctx = new this.ctor();
      const master = ctx.createGain(); gains.push(master);
      const music = ctx.createGain(); gains.push(music);
      const sfx = ctx.createGain(); gains.push(sfx);
      music.connect(master); sfx.connect(master); master.connect(ctx.destination);
      this.context = ctx; this.master = master; this.musicBus = music; this.sfxBus = sfx;
      this.applyVolumes();
      return true;
    } catch {
      for (const g of gains) attempt(() => g.disconnect());
      if (ctx) void this.close(ctx);
      return false;
    }
  }
  private async close(ctx: AudioContextLike): Promise<void> { try { await ctx.close(); } catch { /* optional audio */ } }

  /** One operation in flight; apply a newer pause/resume intent after the old operation settles. */
  private reconcile(): Promise<boolean> {
    const ctx = this.context;
    if (this.disposed || !ctx || ctx.state === 'closed') return Promise.resolve(false);
    if (this.transition) return this.transition;
    let revision = this.intent;
    const run = async (): Promise<boolean> => {
      do {
        revision = this.intent;
        try {
          if (this.paused) {
            if (ctx.state !== 'suspended') await ctx.suspend();
          } else {
            if (ctx.state !== 'running') await ctx.resume();
            if (!this.disposed && this.context === ctx && ctx.state === 'running') this.unlocked = true;
          }
        } catch { /* retry only on a new intent or user gesture */ }
        if (this.disposed || this.context !== ctx) return false;
      } while (revision !== this.intent);
      this.applyVolumes();
      return this.unlocked && !this.paused && ctx.state === 'running';
    };
    // run() invokes resume synchronously before its first await, preserving activation.
    const promise = run();
    this.transition = promise;
    void promise.then(() => {
      if (this.transition !== promise) return;
      this.transition = null;
      if (!this.disposed && revision !== this.intent) void this.reconcile();
    });
    return promise;
  }
  pauseAll(): void {
    if (this.disposed || this.paused) return;
    this.paused = true; this.intent++; this.applyVolumes();
    if (this.context && (this.unlocked || this.transition)) void this.reconcile();
  }
  resumeAll(): void {
    if (this.disposed || !this.paused) return;
    this.paused = false; this.intent++; this.applyVolumes();
    if (this.context && (this.unlocked || this.transition)) void this.reconcile();
  }
  private applyVolumes(): void {
    if (this.master) attempt(() => { this.master!.gain.value = this.muted || this.paused || !this.unlocked ? 0 : this.masterVolume; });
    if (this.musicBus) attempt(() => { this.musicBus!.gain.value = this.musicVolume; });
    if (this.sfxBus) attempt(() => { this.sfxBus!.gain.value = this.sfxVolume; });
  }
  setMasterVolume(v: number): void { this.masterVolume = volume(v); this.applyVolumes(); }
  getMasterVolume(): number { return this.masterVolume; }
  setMuted(v: boolean): void { this.muted = v === true; this.applyVolumes(); }
  isMuted(): boolean { return this.muted; }
  setMusicVolume(v: number): void { this.musicVolume = volume(v); this.applyVolumes(); }
  getMusicVolume(): number { return this.musicVolume; }
  setSfxVolume(v: number): void { this.sfxVolume = volume(v); this.applyVolumes(); }
  getSfxVolume(): number { return this.sfxVolume; }
  registerBuffer(key: string, buffer: AudioBuffer): void {
    if (this.disposed) return;
    this.decoding.delete(key); this.buffers.set(key, buffer);
  }
  unregisterBuffer(key: string): void { this.decoding.delete(key); this.buffers.delete(key); }
  hasBuffer(key: string): boolean { return this.buffers.has(key); }
  async decodeAudioData(key: string, data: ArrayBuffer): Promise<AudioBuffer | null> {
    const ctx = this.context;
    if (!ctx || !this.isUnlocked()) return null;
    const token = Symbol(key); this.decoding.set(key, token);
    try {
      // Browser decoding may detach its input; retain the caller's asset bytes.
      const buffer = await ctx.decodeAudioData(data.slice(0));
      if (this.disposed || this.context !== ctx || this.decoding.get(key) !== token) return null;
      this.buffers.set(key, buffer);
      return buffer;
    } catch { return null; }
    finally { if (this.decoding.get(key) === token) this.decoding.delete(key); }
  }
  private ready(): boolean { return this.isUnlocked() && !this.paused && this.context?.state === 'running'; }
  private createVoice(key: string, music: boolean, v: number, rate: number, loop: boolean, fade: number, when: number): Voice | null {
    const ctx = this.context, bus = music ? this.musicBus : this.sfxBus, buffer = this.buffers.get(key);
    if (!this.ready() || !ctx || !bus || !buffer) return null;
    let source: AudioBufferSourceNode | null = null, gain: GainNode | null = null;
    let voice: Voice | null = null;
    try {
      source = ctx.createBufferSource(); source.buffer = buffer; source.loop = loop; source.playbackRate.value = rate;
      gain = ctx.createGain(); source.connect(gain); gain.connect(bus);
      const now = ctx.currentTime, end = now + fade / 1000;
      voice = { source, gain, key, music, fadeStart: now, fadeEnd: end, target: v };
      const tracked = voice;
      this.voices.add(tracked);
      if (fade > 0) { gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(v, end); }
      else gain.gain.value = v;
      source.onended = () => this.release(tracked, false);
      source.start(when);
      return this.voices.has(tracked) ? tracked : null;
    } catch {
      if (voice) this.release(voice, true);
      else { if (source) attempt(() => source!.disconnect()); if (gain) attempt(() => gain!.disconnect()); }
      return null;
    }
  }
  private release(voice: Voice, stop: boolean): void {
    if (!this.voices.delete(voice)) return;
    if (this.current === voice) this.current = null;
    attempt(() => { voice.source.onended = null; });
    if (stop) attempt(() => voice.source.stop());
    attempt(() => voice.source.disconnect()); attempt(() => voice.gain.disconnect());
  }
  private retire(voice: Voice, ms: number): void {
    const ctx = this.context;
    if (!ctx || ms <= 0 || !this.ready()) { this.release(voice, true); return; }
    try {
      const now = ctx.currentTime, end = now + ms / 1000, param = voice.gain.gain;
      // Hold the actual scheduled fade-in level, rather than the nominal gain value.
      const level = voice.fadeEnd > voice.fadeStart ?
        voice.target * bounded((now - voice.fadeStart) / (voice.fadeEnd - voice.fadeStart), 0, 0, 1) : voice.target;
      param.cancelScheduledValues(now); param.setValueAtTime(level, now);
      param.linearRampToValueAtTime(0, end); voice.source.stop(end);
    } catch { this.release(voice, true); }
  }
  async playMusic(key: string, options: PlayMusicOptions = {}): Promise<boolean> {
    const fade = bounded(options.fadeInMs, this.fadeMs, 0, 30000);
    return this.startMusic(key, options, fade, fade);
  }
  async crossfadeMusic(key: string, options: CrossfadeOptions = {}): Promise<boolean> {
    const out = bounded(options.fadeOutMs ?? options.fadeInMs, this.fadeMs, 0, 30000);
    return this.startMusic(key, options, bounded(options.fadeInMs, out, 0, 30000), out);
  }
  private startMusic(key: string, opts: PlayMusicOptions, fadeIn: number, fadeOut: number): boolean {
    const old = this.current;
    const next = this.createVoice(key, true, volume(opts.volume ?? 1), 1, opts.loop === true, fadeIn, 0);
    if (!next) return false; // replacement failure must not stop existing music
    // Keep at most one outgoing voice, even under rapid crossfade requests.
    for (const voice of this.voices) if (voice.music && voice !== old && voice !== next) this.release(voice, true);
    this.current = next;
    if (old) this.retire(old, fadeOut);
    return true;
  }
  async stopMusic(options: StopMusicOptions = {}): Promise<void> {
    const old = this.current; this.current = null;
    const fade = bounded(options.fadeOutMs, this.fadeMs, 0, 30000);
    for (const voice of this.voices) if (voice.music) {
      if (voice === old) this.retire(voice, fade);
      else this.release(voice, true);
    }
  }
  getCurrentMusic(): string | null { return this.current?.key ?? null; }
  isMusicPlaying(): boolean { return this.current !== null; }
  playSfx(key: string, options: PlaySfxOptions = {}): boolean {
    const next = this.createVoice(key, false, volume(options.volume ?? 1),
      bounded(options.playbackRate, 1, .01, 10), false, 0, bounded(options.when, 0, 0, Number.MAX_SAFE_INTEGER));
    if (!next) return false;
    const active = [...this.voices].filter(v => !v.music);
    while (active.length > this.maxSfx) this.release(active.shift()!, true);
    return true;
  }
  stopAllSfx(): void { for (const v of this.voices) if (!v.music) this.release(v, true); }
  getActiveSfxCount(): number { return [...this.voices].filter(v => !v.music).length; }
  getStats(): AudioStats {
    return Object.freeze({ supported: this.isSupported(), unlocked: this.isUnlocked(), paused: this.paused,
      disposed: this.disposed, bufferCount: this.buffers.size, musicPlaying: this.isMusicPlaying(),
      currentMusic: this.getCurrentMusic(), activeSfxCount: this.getActiveSfxCount(), liveSourceCount: this.voices.size,
      contextState: this.context?.state ?? null });
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.intent++; this.unlocked = false; this.paused = false;
    for (const voice of this.voices) this.release(voice, true);
    for (const gain of [this.master, this.musicBus, this.sfxBus]) if (gain) attempt(() => gain.disconnect());
    const ctx = this.context;
    this.context = this.master = this.musicBus = this.sfxBus = null;
    this.buffers.clear(); this.decoding.clear(); this.current = null; this.transition = null;
    if (ctx) void this.close(ctx);
  }
}
