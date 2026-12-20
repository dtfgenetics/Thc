/** Per-game bounded byte loader. Decoding and media ownership belong to adapters. */
export interface AssetManagerOptions {
  /** Defaults to document.baseURI. Absolute HTTP(S) URLs only without a base. */
  readonly baseUrl?: string;
  /** Additional allowed origins, supplied by the host, never by a manifest. */
  readonly allowedOrigins?: readonly string[];
  readonly fetch?: typeof fetch;
  readonly maxAssetBytes?: number;
  readonly maxCacheBytes?: number;
  readonly maxCacheEntries?: number;
  readonly maxConcurrent?: number;
  readonly timeoutMs?: number;
}
export type AssetError = 'unsupported' | 'invalid-url' | 'busy' | 'http' | 'too-large' | 'network' | 'timeout' | 'cancelled' | 'disposed';
export type AssetResult = { readonly ok: true; readonly bytes: ArrayBuffer; readonly contentType: string }
  | { readonly ok: false; readonly error: AssetError; readonly status?: number };
export interface AssetStats {
  readonly cachedAssets: number;
  readonly cachedBytes: number;
  readonly pending: number;
  readonly disposed: boolean;
}
type Entry = { bytes: ArrayBuffer; contentType: string };
type Success = { ok: true; entry: Entry };
type InternalResult = Success | Extract<AssetResult, {ok: false}>;
type Request = { controller: AbortController; promise: Promise<InternalResult> };
function bounded(value: number | undefined, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
}
function failure(error: AssetError): Extract<AssetResult, {ok: false}> { return {ok:false,error}; }
export class AssetManager {
  private readonly base: URL | null;
  private readonly origins = new Set<string>();
  private readonly fetcher: typeof fetch | null;
  private readonly maxAssetBytes: number;
  private readonly maxCacheBytes: number;
  private readonly maxCacheEntries: number;
  private readonly maxConcurrent: number;
  private readonly timeoutMs: number;
  private readonly cache = new Map<string, Entry>();
  private readonly pending = new Map<string, Request>();
  private cachedBytes = 0;
  private disposed = false;
  private generation = 0;
  constructor(options: AssetManagerOptions = {}) {
    let base: URL | null = null;
    try {
      const url = options.baseUrl ?? (typeof document !== 'undefined' ? document.baseURI : undefined);
      if (url) {
        const parsed = new URL(url);
        if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) base = parsed;
      }
    } catch { /* no base */ }
    this.base = base;
    if (base) this.origins.add(base.origin);
    for (const origin of options.allowedOrigins ?? []) {
      try {
        const u = new URL(origin);
        if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password) this.origins.add(u.origin);
      } catch { /* invalid origins grant nothing */ }
    }
    this.fetcher = options.fetch ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    this.maxAssetBytes = bounded(options.maxAssetBytes, 8 * 1024 * 1024, 1, 64 * 1024 * 1024);
    this.maxCacheBytes = bounded(options.maxCacheBytes, 32 * 1024 * 1024, 0, 128 * 1024 * 1024);
    this.maxCacheEntries = bounded(options.maxCacheEntries, 64, 0, 512);
    this.maxConcurrent = bounded(options.maxConcurrent, 4, 1, 16);
    this.timeoutMs = bounded(options.timeoutMs, 15000, 1, 120000);
  }
  private resolve(url: string): string | null {
    try {
      const u = new URL(url, this.base ?? undefined);
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || !this.origins.has(u.origin)) return null;
      u.hash = '';
      return u.href;
    } catch { return null; }
  }
  /** Identical pending URLs share one fetch. Every caller receives an independent byte copy.
   * Excess distinct requests return busy; callers can retry or use sequential preload. */
  async loadBytes(url: string): Promise<AssetResult> {
    if (this.disposed) return failure('disposed');
    const key = this.resolve(url);
    if (!key) return failure('invalid-url');
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
      return this.copy(hit);
    }
    let request = this.pending.get(key);
    if (!request) {
      if (!this.fetcher) return failure('unsupported');
      if (this.pending.size >= this.maxConcurrent) return failure('busy');
      const controller = new AbortController();
      const promise = this.download(key, controller);
      request = {controller, promise};
      this.pending.set(key, request);
    }
    const result = await request.promise;
    return result.ok ? this.copy(result.entry) : result;
  }
  /** Sequential preload avoids a hidden unbounded request queue. Result order matches input. */
  async preload(urls: readonly string[]): Promise<AssetResult[]> {
    const results: AssetResult[] = [];
    const generation = this.generation;
    for (const url of urls) results.push(this.disposed ? failure('disposed') : generation !== this.generation ? failure('cancelled') : await this.loadBytes(url));
    return results;
  }
  /** Cancel all current requests and evict all entries; later calls may retry. */
  clear(): void {
    this.generation++;
    this.cache.clear();
    this.cachedBytes = 0;
    for (const request of this.pending.values()) request.controller.abort('cancelled');
    this.pending.clear();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
  }
  getStats(): AssetStats {
    return {cachedAssets: this.cache.size, cachedBytes: this.cachedBytes, pending: this.pending.size, disposed: this.disposed};
  }
  private copy(entry: Entry): AssetResult {
    return {ok:true, bytes:entry.bytes.slice(0), contentType:entry.contentType};
  }
  private remember(key: string, entry: Entry): void {
    if (!this.maxCacheEntries || !this.maxCacheBytes || entry.bytes.byteLength > this.maxCacheBytes) return;
    while (this.cache.size >= this.maxCacheEntries || this.cachedBytes + entry.bytes.byteLength > this.maxCacheBytes) {
      const first = this.cache.entries().next().value;
      if (!first) break;
      this.cache.delete(first[0]);
      this.cachedBytes -= first[1].bytes.byteLength;
    }
    this.cache.set(key, entry);
    this.cachedBytes += entry.bytes.byteLength;
  }
  private async download(key: string, controller: AbortController): Promise<InternalResult> {
    const signal = controller.signal;
    const abortResult = () => failure(this.disposed ? 'disposed' : signal.reason === 'timeout' ? 'timeout' : 'cancelled');
    let onAbort: () => void = () => {};
    const aborted = new Promise<InternalResult>(resolve => {
      onAbort = () => resolve(abortResult());
      signal.addEventListener('abort', onAbort, {once:true});
    });
    const timer = setTimeout(() => controller.abort('timeout'), this.timeoutMs);
    try {
      // Defer execution until the request is registered, including synchronous mock failures.
      const work = Promise.resolve().then(() => this.read(key, signal));
      const result = await Promise.race([work, aborted]);
      if (signal.aborted || this.disposed) return abortResult();
      if (result.ok) this.remember(key, result.entry);
      return result;
    } catch { return signal.aborted ? abortResult() : failure('network'); }
    finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      if (this.pending.get(key)?.controller === controller) this.pending.delete(key);
    }
  }
  private async read(key: string, signal: AbortSignal): Promise<InternalResult> {
    signal.throwIfAborted();
    const response = await this.fetcher!(key, {signal, redirect:'error', credentials:'same-origin', mode:'cors'});
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let complete = false;
    const cancel = () => {
      try {
        const p = reader ? reader.cancel() : response.body?.cancel();
        void p?.catch(() => {});
      } catch { /* best effort */ }
    };
    signal.addEventListener('abort', cancel, {once:true});
    try {
      signal.throwIfAborted();
      if (!response.ok) return {ok:false,error:'http',status:response.status};
      const contentType = response.headers.get('content-type') ?? '';
      const length = response.headers.get('content-length');
      if (length !== null && Number(length) > this.maxAssetBytes) return failure('too-large');
      if (!response.body) {
        if (response.status === 204 || response.status === 205 || length === '0') {
          complete = true;
          return {ok:true,entry:{bytes:new ArrayBuffer(0),contentType}};
        }
        return failure('network'); // Never fall back to an unbounded arrayBuffer allocation.
      }
      reader = response.body.getReader();
      let storage = new Uint8Array(Math.min(4096, this.maxAssetBytes));
      let size = 0;
      while (true) {
        const chunk = await reader.read();
        signal.throwIfAborted();
        if (chunk.done) break;
        if (chunk.value.byteLength > this.maxAssetBytes - size) return failure('too-large');
        const required = size + chunk.value.byteLength;
        if (required > storage.byteLength) {
          const grown = new Uint8Array(Math.min(this.maxAssetBytes, Math.max(required, storage.byteLength * 2)));
          grown.set(storage);
          storage = grown;
        }
        storage.set(chunk.value, size);
        size = required;
      }
      const bytes = storage.slice(0, size).buffer;
      complete = true;
      return {ok:true,entry:{bytes,contentType}};
    } finally {
      signal.removeEventListener('abort', cancel);
      if (!complete) cancel();
      try { reader?.releaseLock(); } catch { /* cancellation may still be settling */ }
    }
  }
}
