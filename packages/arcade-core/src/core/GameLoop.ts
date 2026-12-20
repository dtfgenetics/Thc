/**
 * Fixed-step simulation with independent rendering cadence. All time is in ms.
 * The scheduler must be asynchronous, as requestAnimationFrame is.
 */
export interface FrameInfo {
  /** Clamped time since the previous rendered frame (zero for the first). */
  readonly deltaMs: number;
  /** Fixed updates since the previous rendered frame, including skipped renders. */
  readonly steps: number;
  readonly alpha: number;
  /** Measured render FPS, based on actual (unclamped) render intervals. */
  readonly fps: number;
  readonly timestamp: number;
  /** Unclamped interval between rendered frames. */
  readonly rawDeltaMs: number;
  /** Simulation time deliberately discarded by delta or catch-up limits. */
  readonly droppedMs: number;
}

export type GameLoopFailureStage = 'schedule' | 'update' | 'render' | 'onFrame';
export interface GameLoopHooks {
  update(fixedDtMs: number): void;
  render(alpha: number, frameInfo: FrameInfo): void;
  onFrame?(frameInfo: FrameInfo): void;
  /** The loop is stopped before this is called. Without a handler, errors propagate. */
  onError?(error: unknown, stage: GameLoopFailureStage): void;
}

export interface GameLoopOptions {
  readonly fixedTimestepMs?: number;
  readonly maxDeltaMs?: number;
  readonly maxSubSteps?: number;
  readonly targetFps?: number;
  /** Provide both scheduling functions together when injecting a scheduler. */
  readonly raf?: (cb: (timestamp: number) => void) => number;
  readonly cancelRaf?: (handle: number) => void;
  /** Fallback monotonic clock only if a scheduler supplies an invalid timestamp. */
  readonly now?: () => number;
}

const DEFAULT_FIXED_DT = 1000 / 60;
const SAMPLE_CAPACITY = 60;
const EPSILON = 1e-7;

function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

export class GameLoop {
  private fixedDtMs: number;
  private maxDeltaMs: number;
  private maxSubSteps: number;
  private targetFps: number;
  private readonly raf: NonNullable<GameLoopOptions['raf']>;
  private readonly cancelRaf: NonNullable<GameLoopOptions['cancelRaf']>;
  private readonly now: () => number;
  private hooks: GameLoopHooks | null = null;
  private rafHandle: number | null = null;
  /** Invalidates callbacks even when a scheduler cannot reliably cancel them. */
  private generation = 0;
  private running = false;
  private paused = false;
  private lastTimestamp: number | null = null;
  private lastRenderTimestamp: number | null = null;
  private nextRenderAt: number | null = null;
  private accumulator = 0;
  private stepsSinceRender = 0;
  private droppedSinceRender = 0;
  private totalFrames = 0;
  private totalSteps = 0;
  private readonly samples = new Float64Array(SAMPLE_CAPACITY);
  private sampleCount = 0;
  private sampleIndex = 0;
  private sampleSum = 0;

  constructor(options: GameLoopOptions = {}) {
    this.fixedDtMs = bounded(options.fixedTimestepMs, DEFAULT_FIXED_DT, 1, 1000);
    this.maxDeltaMs = bounded(options.maxDeltaMs, 250, this.fixedDtMs, 10000);
    this.maxSubSteps = Math.floor(bounded(options.maxSubSteps, 8, 1, 100));
    this.targetFps = Math.floor(bounded(options.targetFps, 0, 0, 240));
    if (Boolean(options.raf) !== Boolean(options.cancelRaf)) {
      throw new TypeError('Provide both raf and cancelRaf, or neither.');
    }
    this.raf = options.raf ?? (cb => requestAnimationFrame(cb));
    this.cancelRaf = options.cancelRaf ?? (handle => cancelAnimationFrame(handle));
    this.now = options.now ?? (() => performance.now());
  }

  /** Starts a fresh session. Repeated starts cannot create another RAF chain. */
  start(hooks: GameLoopHooks): void {
    if (this.running) return;
    this.generation++;
    this.hooks = hooks;
    this.running = true;
    this.paused = false;
    this.totalFrames = 0;
    this.totalSteps = 0;
    this.resetTiming();
    this.schedule();
  }

  stop(): void {
    this.running = false;
    this.paused = false;
    this.hooks = null;
    this.invalidatePending();
    this.resetTiming();
  }

  /** Paused games have no recurring RAF work. Frame counts remain session-local. */
  pause(): void {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.invalidatePending();
    this.resetTiming();
  }

  resume(): void {
    if (!this.running || !this.paused) return;
    this.generation++;
    this.paused = false;
    this.resetTiming();
    this.schedule();
  }

  setFixedTimestep(ms: number): void {
    const next = bounded(ms, this.fixedDtMs, 1, 1000);
    if (next === this.fixedDtMs) return;
    this.fixedDtMs = next;
    this.maxDeltaMs = Math.max(this.maxDeltaMs, next);
    // Existing accumulated time is still measured in milliseconds.
  }
  setMaxDelta(ms: number): void {
    this.maxDeltaMs = bounded(ms, this.maxDeltaMs, this.fixedDtMs, 10000);
  }
  setMaxSubSteps(n: number): void {
    this.maxSubSteps = Math.floor(bounded(n, this.maxSubSteps, 1, 100));
  }
  setTargetFps(fps: number): void {
    const next = Math.floor(bounded(fps, this.targetFps, 0, 240));
    if (next !== this.targetFps) this.nextRenderAt = null;
    this.targetFps = next;
  }

  get isRunning(): boolean { return this.running; }
  get isPaused(): boolean { return this.paused; }
  get fixedStep(): number { return this.fixedDtMs; }
  get currentFps(): number { return this.sampleSum > 0 ? 1000 * this.sampleCount / this.sampleSum : 0; }
  get frameCount(): number { return this.totalFrames; }
  get stepCount(): number { return this.totalSteps; }

  private resetTiming(): void {
    this.lastTimestamp = null;
    this.lastRenderTimestamp = null;
    this.nextRenderAt = null;
    this.accumulator = 0;
    this.stepsSinceRender = 0;
    this.droppedSinceRender = 0;
    this.sampleCount = 0;
    this.sampleIndex = 0;
    this.sampleSum = 0;
  }

  private invalidatePending(): void {
    this.generation++;
    const handle = this.rafHandle;
    this.rafHandle = null;
    if (handle !== null) {
      try { this.cancelRaf(handle); } catch { /* generation still invalidates the callback */ }
    }
  }

  private active(generation: number): boolean {
    return this.running && !this.paused && generation === this.generation;
  }

  private schedule(): void {
    if (!this.running || this.paused || this.rafHandle !== null) return;
    const generation = this.generation;
    try {
      this.rafHandle = this.raf(timestamp => {
        // A stale callback must not clear the handle belonging to a newer session.
        if (!this.active(generation)) return;
        this.rafHandle = null;
        this.tick(timestamp, generation);
      });
    } catch (error) {
      this.fail(error, 'schedule', generation);
    }
  }

  private fail(error: unknown, stage: GameLoopFailureStage, generation: number): void {
    if (!this.active(generation)) return;
    const onError = this.hooks?.onError;
    this.stop();
    if (onError) onError(error, stage);
    else throw error;
  }

  private sampleRender(interval: number): void {
    if (!Number.isFinite(interval) || interval <= 0) return;
    if (this.sampleCount === SAMPLE_CAPACITY) this.sampleSum -= this.samples[this.sampleIndex];
    else this.sampleCount++;
    this.samples[this.sampleIndex] = interval;
    this.sampleSum += interval;
    this.sampleIndex = (this.sampleIndex + 1) % SAMPLE_CAPACITY;
  }

  private tick(rawTimestamp: number, generation: number): void {
    const hooks = this.hooks;
    if (!hooks || !this.active(generation)) return;
    let timestamp: number;
    try {
      timestamp = Number.isFinite(rawTimestamp) && rawTimestamp >= 0 ? rawTimestamp : this.now();
    } catch (error) {
      this.fail(error, 'schedule', generation);
      return;
    }
    if (!Number.isFinite(timestamp) || timestamp < 0 ||
      (this.lastTimestamp !== null && timestamp < this.lastTimestamp)) {
      this.schedule();
      return;
    }

    const elapsed = this.lastTimestamp === null ? 0 : timestamp - this.lastTimestamp;
    this.lastTimestamp = timestamp;
    const fixedStep = this.fixedDtMs;
    const maxSteps = this.maxSubSteps;
    const delta = Math.min(elapsed, this.maxDeltaMs);
    this.accumulator += delta;
    this.droppedSinceRender += elapsed - delta;

    // Advance simulation on EVERY scheduler tick, even if rendering is capped.
    let steps = 0;
    while (this.accumulator + EPSILON >= fixedStep && steps < maxSteps) {
      this.accumulator = Math.max(0, this.accumulator - fixedStep);
      try { hooks.update(fixedStep); } catch (error) {
        this.fail(error, 'update', generation);
        return;
      }
      if (!this.active(generation)) return;
      steps++;
      this.totalSteps++;
      this.stepsSinceRender++;
    }
    // Drop whole excess steps, preserving the substep interpolation remainder.
    if (this.accumulator >= fixedStep) {
      const remainder = this.accumulator % fixedStep;
      this.droppedSinceRender += this.accumulator - remainder;
      this.accumulator = remainder;
    }

    const interval = this.targetFps > 0 ? 1000 / this.targetFps : 0;
    const due = interval === 0 || this.nextRenderAt === null || timestamp + EPSILON >= this.nextRenderAt;
    if (due) {
      if (interval > 0) {
        const deadline = this.nextRenderAt ?? timestamp;
        const passed = Math.max(1, Math.floor((timestamp - deadline + EPSILON) / interval) + 1);
        this.nextRenderAt = deadline + passed * interval;
      }
      const rawDeltaMs = this.lastRenderTimestamp === null ? 0 : timestamp - this.lastRenderTimestamp;
      this.lastRenderTimestamp = timestamp;
      this.sampleRender(rawDeltaMs);
      const alpha = Math.max(0, Math.min(1 - Number.EPSILON, this.accumulator / fixedStep));
      const info: FrameInfo = {
        deltaMs: Math.min(rawDeltaMs, this.maxDeltaMs),
        rawDeltaMs,
        steps: this.stepsSinceRender,
        alpha,
        fps: this.currentFps,
        timestamp,
        droppedMs: this.droppedSinceRender
      };
      this.stepsSinceRender = 0;
      this.droppedSinceRender = 0;
      try { hooks.render(alpha, info); } catch (error) {
        this.fail(error, 'render', generation);
        return;
      }
      if (!this.active(generation)) return;
      this.totalFrames++;
      try { hooks.onFrame?.(info); } catch (error) {
        this.fail(error, 'onFrame', generation);
        return;
      }
    }
    if (this.active(generation)) this.schedule();
  }
}
