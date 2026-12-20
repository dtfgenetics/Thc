/** Per-game bounded loader: deduplicate raw bytes, decode per caller, own no audio contexts. */
export type AssetKind = 'image' | 'json' | 'text' | 'audio' | 'arraybuffer' | 'blob';
export type AssetErrorCode = AssetError | 'abort' | 'decode' | 'unsupported-kind' | 'invalid-key';
export interface AssetSpec {
  readonly key: string; readonly kind: AssetKind; readonly url: string;
  readonly optional?: boolean; readonly timeoutMs?: number; readonly retries?: number;
  readonly crossOrigin?: 'anonymous' | 'use-credentials' | '';
}
export interface ImageLoadOptions { readonly crossOrigin?: 'anonymous' | 'use-credentials' | ''; readonly timeoutMs?: number }
export interface ImageLike { readonly width: number; readonly height: number; readonly naturalWidth?: number; readonly naturalHeight?: number }
export interface AssetEnvironment {
  readonly fetch?: typeof fetch;
  /** Receives a temporary object URL containing already-bounded bytes, not the remote URL. */
  readonly loadImage?: (url: string, options: ImageLoadOptions, signal: AbortSignal) => Promise<ImageLike>;
  readonly now?: () => number;
}
export type AssetStatus = 'loading' | 'loaded' | 'failed' | 'cancelled';
export interface AssetProgress {
  readonly total: number; readonly loaded: number; readonly failed: number; readonly cancelled: number;
  readonly inFlight: number; readonly queued: number; readonly key?: string;
  readonly status?: AssetStatus; readonly failureReason?: string;
}
export interface ManifestLoadOptions {
  readonly signal?: AbortSignal; readonly onProgress?: (progress: AssetProgress) => void;
  readonly continueOnError?: boolean;
}
export interface AssetFailure {
  readonly key: string; readonly url: string; readonly kind: AssetKind; readonly optional: boolean;
  readonly reason: string; readonly code: AssetErrorCode;
}
export interface ManifestLoadResult {
  readonly loaded: ReadonlyMap<string, unknown>; readonly failed: readonly AssetFailure[];
  readonly cancelled: boolean; readonly durationMs: number;
}
export class AssetLoadError extends Error {
  constructor(readonly code: AssetErrorCode, message: string, readonly assetKey: string,
    readonly assetUrl: string, readonly retriable: boolean) { super(message); this.name = 'AssetLoadError'; }
}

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
  readonly concurrency?: number;
  readonly defaultTimeoutMs?: number;
  readonly defaultRetries?: number;
  readonly retryBackoffMs?: number;
  readonly cache?: boolean;
  readonly environment?: AssetEnvironment;
  readonly maxImagePixels?: number;
}
export type AssetError = 'unsupported' | 'invalid-url' | 'busy' | 'http' | 'too-large' | 'network' | 'timeout' | 'cancelled' | 'disposed';
export type AssetResult = { readonly ok: true; readonly bytes: ArrayBuffer; readonly contentType: string }
  | { readonly ok: false; readonly error: AssetError; readonly status?: number };
export interface AssetStats {
  readonly cachedAssets: number;
  readonly cachedBytes: number;
  readonly pending: number;
  readonly disposed: boolean;
  readonly cachedCount: number; readonly inFlightCount: number;
  readonly cacheHits: number; readonly cacheMisses: number; readonly evictions: number;
  readonly totalRequests: number; readonly totalSucceeded: number; readonly totalFailed: number; readonly totalCancelled: number;
}
type Entry = { bytes: ArrayBuffer; contentType: string };
type Success = { ok: true; entry: Entry };
type InternalResult = Success | Extract<AssetResult, {ok: false}>;
type Request = { controller: AbortController; promise: Promise<InternalResult>; callers: number };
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
  private readonly defaultRetries: number;
  private readonly retryBackoffMs: number;
  private readonly environment: AssetEnvironment;
  private readonly maxImagePixels: number;
  private readonly keyRequests = new Map<string, number>();
  private keySequence = 0;
  private readonly aliases = new Map<string, {url: string; kind: AssetKind}>();
  private global = new AbortController();
  private hits = 0; private misses = 0; private evictions = 0;
  private total = 0; private succeeded = 0; private failed = 0; private cancelled = 0;
  private decoding = 0;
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
    this.environment = options.environment ?? {};
    this.fetcher = options.fetch ?? this.environment.fetch ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    this.maxAssetBytes = bounded(options.maxAssetBytes, 8 * 1024 * 1024, 1, 64 * 1024 * 1024);
    this.maxCacheBytes = options.cache === false ? 0 : bounded(options.maxCacheBytes, 32 * 1024 * 1024, 0, 128 * 1024 * 1024);
    this.maxCacheEntries = bounded(options.maxCacheEntries, 64, 0, 512);
    this.maxConcurrent = bounded(options.maxConcurrent ?? options.concurrency, 4, 1, 16);
    this.timeoutMs = bounded(options.timeoutMs ?? options.defaultTimeoutMs, 15000, 0, 120000);
    this.defaultRetries = bounded(options.defaultRetries, 2, 0, 5);
    this.retryBackoffMs = bounded(options.retryBackoffMs, 500, 0, 10000);
    this.maxImagePixels = bounded(options.maxImagePixels, 4096 * 4096, 1, 4096 * 4096);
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
  async loadBytes(url: string, signal?: AbortSignal, timeoutMs = this.timeoutMs, retries = 0): Promise<AssetResult> {
    if (this.disposed) return failure('disposed');
    if (signal?.aborted) return failure('cancelled');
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
      const promise = this.download(key, controller, bounded(timeoutMs,this.timeoutMs,0,120000), bounded(retries,0,0,5));
      request = {controller, promise, callers: 0};
      this.pending.set(key, request);
    }
    request.callers++;
    try {
      const result = signal ? await this.raceAbort(request.promise, signal, failure('cancelled')) : await request.promise;
      return result.ok ? this.copy(result.entry) : result;
    } finally {
      request.callers--;
      if (request.callers === 0 && this.pending.get(key) === request) {
        request.controller.abort('cancelled');
        this.pending.delete(key);
      }
    }
  }
  private error(spec: AssetSpec, code: AssetErrorCode, message: string = code, retriable = false): AssetLoadError {
    return new AssetLoadError(code, message, spec.key, spec.url, retriable);
  }
  private decode(entry: Entry, kind: AssetKind): unknown {
    switch (kind) {
      case 'audio': case 'arraybuffer': return entry.bytes.slice(0);
      case 'text': return new TextDecoder().decode(entry.bytes);
      case 'json': return JSON.parse(new TextDecoder().decode(entry.bytes)) as unknown;
      case 'blob': return new Blob([entry.bytes], {type:entry.contentType});
      default: throw new Error('Image decoding is asynchronous');
    }
  }
  /** The byte cache is shared across kinds; each caller independently decodes its result.
   * Images are caller-owned and not retained as decoded resources. */
  async load(spec: AssetSpec, signal?: AbortSignal): Promise<unknown> {
    this.total++;
    const generation = this.generation;
    let keyRequest: number | undefined;
    // Snapshot the spec so asynchronous caller mutation cannot change identity.
    spec = {...spec};
    try {
      if (this.disposed) throw this.error(spec,'disposed');
      if (signal?.aborted) throw this.error(spec,'abort');
      if (!spec.key || spec.key.length > 256) throw this.error(spec,'invalid-key');
      if (!['image','json','text','audio','arraybuffer','blob'].includes(spec.kind)) throw this.error(spec,'unsupported-kind');
      if (spec.crossOrigin === 'use-credentials') throw this.error(spec,'invalid-url','Cross-origin credentials are not supported');
      const url = this.resolve(spec.url);
      if (!url) throw this.error(spec,'invalid-url');
      keyRequest = ++this.keySequence;
      this.keyRequests.set(spec.key,keyRequest);
      if (this.cache.has(url)) this.hits++; else this.misses++;
      const timeout = bounded(spec.timeoutMs, this.timeoutMs, 0, 120000);
      const result = await this.loadBytes(url, signal, timeout, bounded(spec.retries,this.defaultRetries,0,5));
      if (!result.ok) {
        const code = result.error === 'cancelled' || (result.error === 'disposed' && generation !== this.generation) ? 'abort' : result.error;
        throw this.error(spec,code,result.status ? 'HTTP '+result.status : code,this.retriable(result));
      }
      if (signal?.aborted || generation !== this.generation) throw this.error(spec,'abort');
      const entry = {bytes:result.bytes,contentType:result.contentType};
      let value: unknown;
      if (spec.kind === 'image') {
        value = await this.decodeImage(spec, entry, timeout, signal);
      } else {
        try { value = this.decode(entry,spec.kind); }
        catch { throw this.error(spec,'decode','Asset decoding failed'); }
      }
      if (signal?.aborted || generation !== this.generation) throw this.error(spec,'abort');
      if (this.keyRequests.get(spec.key) === keyRequest) {
      this.aliases.delete(spec.key);
      if (this.cache.has(url) && spec.kind !== 'image') {
        // Cache aliases never contain decoded objects or duplicate byte allocations.
        while (this.aliases.size >= this.maxCacheEntries) {
          const first = this.aliases.keys().next().value;
          if (first === undefined) break;
          this.aliases.delete(first);
        }
        this.aliases.set(spec.key,{url,kind:spec.kind});
      }
      }
      this.succeeded++;
      return value;
    } catch (error) {
      const e = error instanceof AssetLoadError ? error : this.error(spec,'network','Asset load failed');
      if (e.code === 'abort' || e.code === 'disposed') this.cancelled++; else this.failed++;
      throw e;
    } finally {
      if (this.keyRequests.get(spec.key) === keyRequest) this.keyRequests.delete(spec.key);
    }
  }
  private async decodeImage(spec: AssetSpec, entry: Entry, timeout: number, signal?: AbortSignal): Promise<ImageLike> {
    if (!this.environment.loadImage && typeof Image !== 'function') throw this.error(spec,'unsupported','Image decoder unavailable');
    if (this.decoding >= this.maxConcurrent) throw this.error(spec,'busy');
    const global = this.global.signal;
    const controller = new AbortController();
    const abort = () => controller.abort('abort');
    signal?.addEventListener('abort',abort,{once:true});
    global.addEventListener('abort',abort,{once:true});
    if (signal?.aborted || global.aborted) abort();
    this.decoding++;
    let url: string | undefined;
    const timer = timeout > 0 ? setTimeout(()=>controller.abort('timeout'),timeout) : undefined;
    try {
      if (controller.signal.aborted) throw this.error(spec,'abort');
      // No remote image request: the fetch has already enforced origin and byte limits.
      url = URL.createObjectURL(new Blob([entry.bytes],{type:entry.contentType}));
      const work = this.environment.loadImage
        ? this.environment.loadImage(url,{timeoutMs:timeout},controller.signal)
        : this.browserImage(url,controller.signal);
      const image = await this.raceAbort<ImageLike | null>(work, controller.signal, null);
      if (!image || controller.signal.aborted) throw this.error(spec,controller.signal.reason === 'timeout'?'timeout':'abort');
      const w = image.naturalWidth ?? image.width, h = image.naturalHeight ?? image.height;
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0 || w*h > this.maxImagePixels) throw this.error(spec,'too-large','Image dimensions exceed limit or are invalid');
      return image;
    } catch (error) {
      if (controller.signal.aborted) throw this.error(spec,controller.signal.reason === 'timeout'?'timeout':'abort');
      throw error instanceof AssetLoadError ? error : this.error(spec,'decode','Image decoding failed');
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
      signal?.removeEventListener('abort',abort);
      global.removeEventListener('abort',abort);
      this.decoding--;
    }
  }
  private browserImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
    return new Promise((resolve,reject)=>{
      const image = new Image();
      const cleanup = () => { image.onload = null; image.onerror = null; signal.removeEventListener('abort',abort); };
      const abort = () => { cleanup(); image.removeAttribute('src'); reject(new Error('Aborted')); };
      if (signal.aborted) { abort(); return; }
      signal.addEventListener('abort',abort,{once:true});
      image.onload = () => {cleanup();resolve(image);};
      image.onerror = () => {cleanup();reject(new Error('Image decode failed'));};
      image.src = url;
    });
  }
  get<T = unknown>(key: string): T | undefined {
    const alias = this.aliases.get(key);
    const entry = alias && this.cache.get(alias.url);
    if (!alias || !entry) return undefined;
    try { return this.decode(entry, alias.kind) as T; } catch { return undefined; }
  }
  has(key: string): boolean { return this.aliases.has(key); }
  unload(key: string): boolean {
    const alias = this.aliases.get(key);
    if (!alias) return false;
    this.aliases.delete(key);
    if (![...this.aliases.values()].some(ref=>ref.url===alias.url)) {
      const entry = this.cache.get(alias.url);
      if (entry) { this.cache.delete(alias.url); this.cachedBytes -= entry.bytes.byteLength; }
    }
    return true;
  }
  /** Bounded workers, real progress counts, isolated callback errors.
   * Required failures stop queued work, not unrelated in-flight requests. */
  async loadManifest(specs: readonly AssetSpec[], options: ManifestLoadOptions = {}): Promise<ManifestLoadResult> {
    const now = this.environment.now ?? Date.now;
    const start = now(), generation = this.generation;
    const queue = specs.map(spec=>({...spec}));
    const total = queue.length, loaded = new Map<string,unknown>(), failed: AssetFailure[] = [];
    let cursor=0, inFlight=0, successes=0, failures=0, cancellations=0;
    let stopped = this.disposed || options.signal?.aborted === true;
    const emit = (key?: string,status?: AssetStatus,failureReason?: string) => {
      try {options.onProgress?.({total,loaded:successes,failed:failures,cancelled:cancellations,inFlight,queued:total-cursor,key,status,failureReason});}
      catch {/* observers must not disrupt cleanup */}
    };
    const record = (spec: AssetSpec,error: AssetLoadError) => failed.push({key:spec.key,url:spec.url,kind:spec.kind,optional:spec.optional===true,reason:error.message,code:error.code});
    const drain = () => {
      while (cursor < total) {
        const spec=queue[cursor++]; cancellations++;
        record(spec,this.error(spec,'abort')); emit(spec.key,'cancelled','aborted');
      }
    };
    emit();
    const keys = new Set<string>();
    // Duplicate manifest keys would destroy the one-result-per-entry contract.
    const worker = async () => {
      while (cursor < total) {
        if (stopped || options.signal?.aborted || generation !== this.generation || this.disposed) {stopped=true;drain();return;}
        const spec=queue[cursor++]; inFlight++; emit(spec.key,'loading');
        let status: AssetStatus='loaded', reason: string | undefined;
        try {
          if (stopped || options.signal?.aborted || generation !== this.generation || this.disposed) throw this.error(spec,'abort');
          if (keys.has(spec.key)) throw this.error(spec,'invalid-key','Duplicate manifest key');
          keys.add(spec.key);
          const value=await this.load(spec,options.signal);
          loaded.set(spec.key,value); successes++;
        } catch (error) {
          const e=error instanceof AssetLoadError ? error : this.error(spec,'network');
          reason=e.message; record(spec,e);
          if (e.code==='abort'||e.code==='disposed') {cancellations++;status='cancelled';stopped=true;}
          else {failures++;status='failed';if(!spec.optional&&!options.continueOnError)stopped=true;}
        } finally {inFlight--;emit(spec.key,status,reason);}
      }
    };
    await Promise.all(Array.from({length:Math.min(total,this.maxConcurrent)},worker));
    if (cursor<total) drain();
    return {loaded,failed,cancelled:stopped||cancellations>0,durationMs:Math.max(0,now()-start)};
  }
  /** Sequential preload avoids a hidden unbounded request queue. Result order matches input. */
  async preload(urls: readonly string[]): Promise<AssetResult[]> {
    const results: AssetResult[] = [];
    const generation = this.generation;
    for (const url of urls) results.push(this.disposed ? failure('disposed') : generation !== this.generation ? failure('cancelled') : await this.loadBytes(url));
    return results;
  }
  /** Evict cache and aliases; active loads may populate it again. */
  clear(): void { this.cache.clear(); this.aliases.clear(); this.cachedBytes = 0; }
  /** Cancel all current requests and manifests; later calls may retry. */
  cancelAll(): void {
    this.generation++;
    this.keyRequests.clear();
    this.global.abort();
    this.global = new AbortController();
    for (const request of this.pending.values()) request.controller.abort('cancelled');
    this.pending.clear();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelAll();
    this.clear();
  }
  getStats(): AssetStats {
    return {cachedAssets: this.cache.size, cachedBytes: this.cachedBytes, pending: this.pending.size, disposed: this.disposed,
      cachedCount: this.aliases.size, inFlightCount: this.pending.size + this.decoding,
      cacheHits: this.hits, cacheMisses: this.misses, evictions: this.evictions,
      totalRequests: this.total, totalSucceeded: this.succeeded, totalFailed: this.failed, totalCancelled: this.cancelled};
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
      for (const [alias, ref] of this.aliases) if (ref.url === first[0]) this.aliases.delete(alias);
      this.evictions++;
      this.cachedBytes -= first[1].bytes.byteLength;
    }
    this.cache.set(key, entry);
    this.cachedBytes += entry.bytes.byteLength;
  }
  private raceAbort<T>(promise: Promise<T>, signal: AbortSignal, cancelled: T): Promise<T> {
    if (signal.aborted) { void promise.catch(() => {}); return Promise.resolve(cancelled); }
    return new Promise<T>((resolve, reject) => {
      const abort = () => { signal.removeEventListener('abort', abort); resolve(cancelled); };
      signal.addEventListener('abort', abort, {once:true});
      promise.then(value => { signal.removeEventListener('abort', abort); resolve(value); },
        error => { signal.removeEventListener('abort', abort); reject(error); });
    });
  }
  private async download(key: string, controller: AbortController, timeout: number, retries: number): Promise<InternalResult> {
    const signal = controller.signal;
    const abortResult = () => failure(this.disposed ? 'disposed' : 'cancelled');
    try {
      // Register the shared request before starting an attempt.
      await Promise.resolve();
      let result: InternalResult = failure('network');
      for (let i = 0; i <= retries; i++) {
        if (signal.aborted) return abortResult();
        const attempt = new AbortController();
        const forward = () => attempt.abort('cancelled');
        signal.addEventListener('abort', forward, {once:true});
        const timer = timeout > 0 ? setTimeout(() => attempt.abort('timeout'), timeout) : undefined;
        try {
          result = await this.raceAbort(this.read(key, attempt.signal).catch(() => failure('network')), attempt.signal, failure('cancelled'));
          if (signal.aborted) return abortResult();
          if (attempt.signal.aborted) result = failure(attempt.signal.reason === 'timeout' ? 'timeout' : 'cancelled');
        } finally {
          if (timer !== undefined) clearTimeout(timer);
          signal.removeEventListener('abort', forward);
        }
        if (result.ok) { this.remember(key, result.entry); return result; }
        if (i === retries || !this.retriable(result)) break;
        await this.backoff(this.retryBackoffMs * (i+1), signal);
      }
      return signal.aborted ? abortResult() : result;
    } finally {
      if (this.pending.get(key)?.controller === controller) this.pending.delete(key);
    }
  }
  private retriable(result: Extract<AssetResult, {ok:false}>): boolean {
    return result.error === 'network' || result.error === 'timeout' ||
      (result.error === 'http' && (result.status === 429 || (result.status ?? 0) >= 500));
  }
  private backoff(ms: number, signal: AbortSignal): Promise<void> {
    if (!ms || signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done, {once:true});
    });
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
