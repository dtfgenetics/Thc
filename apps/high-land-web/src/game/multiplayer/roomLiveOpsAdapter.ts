/**
 * Self-contained High Land online live-ops and observability adapter.
 *
 * Mirrors the shared-platform v2.2.0 liveops/observability/online-liveops contract
 * (`games/shared-platform/src/online-liveops.mjs`) because apps/high-land-web
 * builds and typechecks standalone with `tsconfig.json` scoped to `src/`.
 */

export type LiveOpsMode = 'normal' | 'disabled' | 'maintenance' | 'multiplayer-disabled';

export type LiveOpsState = {
  enabled: boolean;
  maintenance: boolean;
  multiplayerEnabled: boolean;
  message: string;
  retryAfterSeconds: number | null;
};

export type MultiplayerAvailability = {
  available: boolean;
  mode: LiveOpsMode;
  state: LiveOpsState;
};

export type ObservabilityRecord = {
  schemaVersion: 1;
  gameId: string;
  releaseVersion: string;
  kind: 'counter' | 'gauge' | 'timing' | 'event' | 'error';
  name: string;
  value: number | null;
  at: number;
  attributes: Record<string, string | number | boolean | null>;
};

export type HighLandHealthPayload = {
  ok: boolean;
  service?: string;
  apiVersion?: string;
  enabled?: boolean;
  maintenance?: boolean;
  multiplayerEnabled?: boolean;
  mode?: LiveOpsMode;
  message?: string;
  retryAfterSeconds?: number | null;
  liveOps?: Partial<LiveOpsState> & { mode?: LiveOpsMode; available?: boolean };
  metricsSchemaVersion?: number;
  roomsStored?: number;
  metrics?: Record<string, number | string | null>;
  serverTime?: string;
};

const SENSITIVE_KEY_PATTERN =
  /(email|phone|password|secret|token|cookie|authorization|message|chat|invite|room.?code|display.?name|player.?name)/i;

const DEFAULT_LIVE_OPS: LiveOpsState = {
  enabled: true,
  maintenance: false,
  multiplayerEnabled: true,
  message: '',
  retryAfterSeconds: null,
};

function sanitizeMessage(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 240);
}

function sanitizeRetryAfter(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}

function sanitizeAttributes(attributes: Record<string, unknown> = {}): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (typeof value === 'string') {
      clean[key] = value.slice(0, 160);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean' || value === null) {
      clean[key] = value;
    }
  }
  return clean;
}

export function normalizeLiveOpsState(input: Partial<LiveOpsState> = {}): LiveOpsState {
  return {
    enabled: input.enabled === undefined ? DEFAULT_LIVE_OPS.enabled : Boolean(input.enabled),
    maintenance: Boolean(input.maintenance),
    multiplayerEnabled:
      input.multiplayerEnabled === undefined ? DEFAULT_LIVE_OPS.multiplayerEnabled : Boolean(input.multiplayerEnabled),
    message: sanitizeMessage(input.message),
    retryAfterSeconds: sanitizeRetryAfter(input.retryAfterSeconds),
  };
}

export function evaluateMultiplayerAvailability(state: LiveOpsState): MultiplayerAvailability {
  const normalized = normalizeLiveOpsState(state);
  if (!normalized.enabled) {
    return {
      available: false,
      mode: 'disabled',
      state: normalized,
    };
  }
  if (normalized.maintenance) {
    return {
      available: false,
      mode: 'maintenance',
      state: normalized,
    };
  }
  if (!normalized.multiplayerEnabled) {
    return {
      available: false,
      mode: 'multiplayer-disabled',
      state: normalized,
    };
  }
  return {
    available: true,
    mode: 'normal',
    state: normalized,
  };
}

export function extractLiveOpsStateFromPayload(
  payload: unknown,
  options: { httpStatus?: number; retryAfterHeader?: string | null } = {},
): Partial<LiveOpsState> {
  const body = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const nested = (body.liveOps && typeof body.liveOps === 'object' ? body.liveOps : {}) as Record<string, unknown>;
  const mode =
    typeof nested.mode === 'string'
      ? nested.mode
      : typeof body.mode === 'string'
        ? body.mode
        : '';

  const retryAfterSeconds = sanitizeRetryAfter(
    nested.retryAfterSeconds ?? body.retryAfterSeconds ?? options.retryAfterHeader ?? null,
  );
  const rawMessage = nested.message ?? body.message ?? (options.httpStatus === 503 ? body.error : '');
  const message = sanitizeMessage(rawMessage);

  const patch: Partial<LiveOpsState> = {};

  if (typeof nested.enabled === 'boolean') patch.enabled = nested.enabled;
  else if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;

  if (typeof nested.maintenance === 'boolean') patch.maintenance = nested.maintenance;
  else if (typeof body.maintenance === 'boolean') patch.maintenance = body.maintenance;

  if (typeof nested.multiplayerEnabled === 'boolean') patch.multiplayerEnabled = nested.multiplayerEnabled;
  else if (typeof body.multiplayerEnabled === 'boolean') patch.multiplayerEnabled = body.multiplayerEnabled;

  if (mode === 'disabled') {
    patch.enabled = false;
  } else if (mode === 'maintenance') {
    patch.maintenance = true;
  } else if (mode === 'multiplayer-disabled') {
    patch.multiplayerEnabled = false;
  } else if (mode === 'normal') {
    patch.enabled = true;
    patch.maintenance = false;
    patch.multiplayerEnabled = true;
  }

  if (options.httpStatus === 503 && !mode && patch.maintenance === undefined && patch.multiplayerEnabled === undefined && patch.enabled === undefined) {
    const errorText = typeof body.error === 'string' ? body.error : '';
    if (/maintenance/i.test(errorText)) {
      patch.maintenance = true;
    } else if (/multiplayer/i.test(errorText)) {
      patch.multiplayerEnabled = false;
    } else {
      patch.enabled = false;
    }
  }

  if (message) patch.message = message;
  if (retryAfterSeconds !== null) patch.retryAfterSeconds = retryAfterSeconds;

  return patch;
}

export type RoomLiveOpsAdapterOptions = {
  gameId?: string;
  releaseVersion?: string;
  initial?: Partial<LiveOpsState>;
  sink?: { emit(record: ObservabilityRecord): void };
  onAvailabilityChange?: (availability: MultiplayerAvailability) => void;
  now?: () => number;
  maxRecords?: number;
};

export type RoomLiveOpsAdapter = {
  availability(): MultiplayerAvailability;
  applyHealthPayload(payload: HighLandHealthPayload): MultiplayerAvailability;
  applyHttpError(input: {
    action: string;
    status: number;
    payload?: unknown;
    retryAfterHeader?: string | null;
    error?: unknown;
  }): { isLiveOpsBlock: boolean; multiplayer: MultiplayerAvailability };
  recordTiming(action: string, durationMs: number, attributes?: Record<string, unknown>): void;
  recordReconnectAttempt(transport?: string): void;
  recordReconnectSuccess(durationMs?: number | null, transport?: string): void;
  recordReconnectFailure(error?: unknown, transport?: string): void;
  clearLiveOpsBlock(): MultiplayerAvailability;
  records(): ObservabilityRecord[];
  snapshot(): {
    gameId: string;
    releaseVersion: string;
    availability: MultiplayerAvailability;
    recordsCount: number;
  };
};

export function createRoomLiveOpsAdapter(options: RoomLiveOpsAdapterOptions = {}): RoomLiveOpsAdapter {
  const gameId = options.gameId ?? 'high-land';
  const releaseVersion = options.releaseVersion ?? '1.1.0';
  const now = options.now ?? (() => Date.now());
  const maxRecords = Math.max(10, options.maxRecords ?? 200);
  const buffer: ObservabilityRecord[] = [];
  let state = normalizeLiveOpsState(options.initial);
  let lastMode: LiveOpsMode = evaluateMultiplayerAvailability(state).mode;

  function emit(
    kind: ObservabilityRecord['kind'],
    name: string,
    value: number | null,
    attributes: Record<string, unknown> = {},
  ): void {
    const record: ObservabilityRecord = {
      schemaVersion: 1,
      gameId,
      releaseVersion,
      kind,
      name,
      value: typeof value === 'number' && Number.isFinite(value) ? value : null,
      at: now(),
      attributes: sanitizeAttributes(attributes),
    };
    buffer.push(record);
    if (buffer.length > maxRecords) {
      buffer.splice(0, buffer.length - maxRecords);
    }
    options.sink?.emit?.({ ...record });
  }

  function applyPatch(patch: Partial<LiveOpsState>): MultiplayerAvailability {
    state = normalizeLiveOpsState({ ...state, ...patch });
    const availability = evaluateMultiplayerAvailability(state);
    if (availability.mode !== lastMode) {
      lastMode = availability.mode;
      emit('event', 'liveops_mode_changed', null, {
        mode: availability.mode,
        available: availability.available,
      });
      options.onAvailabilityChange?.(availability);
    }
    return availability;
  }

  return {
    availability() {
      return evaluateMultiplayerAvailability(state);
    },

    applyHealthPayload(payload) {
      const patch = extractLiveOpsStateFromPayload(payload, { httpStatus: 200 });
      const availability = applyPatch(patch);
      emit('event', 'health_checked', null, {
        mode: availability.mode,
        available: availability.available,
        roomsStored: typeof payload?.roomsStored === 'number' ? payload.roomsStored : -1,
      });
      return availability;
    },

    applyHttpError({ action, status, payload, retryAfterHeader, error }) {
      const isLiveOpsBlock = status === 503;
      const patch = isLiveOpsBlock ? extractLiveOpsStateFromPayload(payload, { httpStatus: status, retryAfterHeader }) : {};
      const availability = isLiveOpsBlock ? applyPatch(patch) : evaluateMultiplayerAvailability(state);

      const errorType = error instanceof Error ? error.name : 'Error';
      const errorCode = isLiveOpsBlock
        ? availability.mode
        : status > 0
          ? `HTTP_${status}`
          : 'NETWORK_ERROR';
      const attributes = {
        action,
        httpStatus: status || null,
        liveOpsMode: isLiveOpsBlock ? availability.mode : null,
      };
      if (action === 'create' || action === 'create-room.php') {
        emit('counter', 'room_create_failed', 1, attributes);
      }
      if (action === 'join' || action === 'join-room.php') {
        emit('counter', 'room_join_failed', 1, attributes);
      }
      emit('error', 'runtime_error', null, { ...attributes, errorType, errorCode });
      return { isLiveOpsBlock, multiplayer: availability };
    },

    recordTiming(action, durationMs, attributes = {}) {
      if (!Number.isFinite(durationMs) || durationMs < 0) return;
      emit('timing', 'request_duration_ms', Math.round(durationMs), { action, ...attributes });
    },

    recordReconnectAttempt(transport = 'poll') {
      emit('counter', 'reconnect_attempt', 1, { phase: transport });
    },

    recordReconnectSuccess(durationMs = null, transport = 'poll') {
      emit('counter', 'reconnect_success', 1, { phase: transport });
      if (typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0) {
        emit('timing', 'network_latency_ms', Math.round(durationMs), { phase: transport, recovered: true });
      }
    },

    recordReconnectFailure(error = null, transport = 'poll') {
      emit('counter', 'reconnect_failed', 1, {
        phase: transport,
        errorCode: error instanceof Error ? error.name : 'RECONNECT_FAILED',
      });
    },

    clearLiveOpsBlock() {
      return applyPatch({ enabled: true, maintenance: false, multiplayerEnabled: true, message: '', retryAfterSeconds: null });
    },

    records() {
      return buffer.slice();
    },

    snapshot() {
      return {
        gameId,
        releaseVersion,
        availability: evaluateMultiplayerAvailability(state),
        recordsCount: buffer.length,
      };
    },
  };
}
