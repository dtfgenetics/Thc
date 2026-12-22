export const MAX_SAVE_BYTES = 128 * 1024;
const slots = new Set(['auto', '1', '2', '3']);
export interface SaveEnvelope<T> { version: 1; game: string; savedAt: string; data: T }
export interface GameStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export class SaveStore<T> {
  constructor(private readonly game: string, private readonly storage: () => GameStorage | null,
              private readonly validate: (data: unknown) => T | null) {}
  private key(slot: string): string {
    if (!slots.has(slot)) throw new Error('Unknown save slot.');
    return `thc-arcade-core:v1:${this.game}:${slot}`;
  }
  private backend(): GameStorage {
    const value = this.storage();
    if (!value) throw new Error('Browser storage is unavailable.');
    return value;
  }
  decode(text: string): SaveEnvelope<T> {
    if (new TextEncoder().encode(text).length > MAX_SAVE_BYTES) throw new Error('Save file is too large.');
    const value = JSON.parse(text);
    if (!value || value.version !== 1 || value.game !== this.game ||
        typeof value.savedAt !== 'string' || !Number.isFinite(Date.parse(value.savedAt))) {
      throw new Error('Save is not compatible with this game.');
    }
    const data = this.validate(value.data);
    if (data === null) throw new Error('Save contains invalid game data.');
    return { version: 1, game: this.game, savedAt: value.savedAt, data };
  }
  read(slot: string): SaveEnvelope<T> | null {
    const text = this.backend().getItem(this.key(slot));
    return text === null ? null : this.decode(text);
  }
  write(slot: string, data: T): void {
    const encoded = JSON.stringify({ version: 1, game: this.game, savedAt: new Date().toISOString(), data });
    this.backend().setItem(this.key(slot), JSON.stringify(this.decode(encoded)));
  }
  import(slot: string, text: string): void {
    const decoded = this.decode(text); // Validate before touching even an existing slot.
    this.backend().setItem(this.key(slot), JSON.stringify(decoded));
  }
  delete(slot: string): void { this.backend().removeItem(this.key(slot)); }
  list(): Array<{ slot: string; savedAt: string }> {
    const backend = this.backend();
    const result: Array<{ slot: string; savedAt: string }> = [];
    for (const slot of slots) {
      const text = backend.getItem(this.key(slot));
      if (text === null) continue;
      try { result.push({ slot, savedAt: this.decode(text).savedAt }); }
      catch { /* Keep invalid stored bytes; other slots still work. */ }
    }
    return result;
  }
}
