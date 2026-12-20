/** Standalone local progression; not an authoritative multiplayer ledger. */
export interface ProgressionSnapshot {
  readonly version: 1;
  readonly xp: number;
  readonly achievements: readonly string[];
}
export interface ProgressionOptions {
  readonly xpPerLevel?: number;
  readonly achievementIds?: readonly string[];
}
const MAX_XP = Number.MAX_SAFE_INTEGER;
const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
export class ProgressionManager {
  private xp = 0;
  private readonly earned = new Set<string>();
  private readonly allowed: Set<string>;
  private readonly xpPerLevel: number;
  constructor(options: ProgressionOptions = {}) {
    const threshold = options.xpPerLevel ?? 100;
    if (!Number.isSafeInteger(threshold) || threshold < 1) throw new RangeError('Invalid XP threshold');
    this.xpPerLevel = threshold;
    const ids = options.achievementIds ?? [];
    if (ids.length > 1024 || ids.some(id => !validId(id))) throw new RangeError('Invalid achievement registry');
    this.allowed = new Set(ids);
  }
  getLevel(): number { return Math.min(MAX_XP, 1 + Math.floor(this.xp / this.xpPerLevel)); }
  awardXp(amount: number): boolean {
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_XP - this.xp) return false;
    this.xp += amount;
    return true;
  }
  unlock(id: string): boolean {
    if (!this.allowed.has(id) || this.earned.has(id)) return false;
    this.earned.add(id);
    return true;
  }
  hasAchievement(id: string): boolean { return this.earned.has(id); }
  getSnapshot(): ProgressionSnapshot {
    return Object.freeze({version: 1 as const, xp: this.xp, achievements: Object.freeze([...this.earned].sort())});
  }
  /** Validate the entire candidate before replacing existing state. */
  restore(value: unknown): boolean {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<ProgressionSnapshot>;
    const xp = candidate.xp;
    const ids = candidate.achievements;
    if (candidate.version !== 1 || typeof xp !== 'number' || !Number.isSafeInteger(xp) || xp < 0 ||
        !Array.isArray(ids) || ids.length > this.allowed.size) return false;
    const next = new Set<string>();
    for (const id of ids) {
      if (!validId(id) || !this.allowed.has(id) || next.has(id)) return false;
      next.add(id);
    }
    this.xp = xp;
    this.earned.clear();
    for (const id of next) this.earned.add(id);
    return true;
  }
}
