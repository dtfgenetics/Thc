import {
  createLiveOpsController,
  normalizeGameLiveOpsState,
  resolveGameAvailability,
  resolveMultiplayerAvailability,
} from './liveops.mjs';
import { createGameObservability } from './observability.mjs';

function parseRetryAfter(value) {
  if (value == null || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : null;
}

export function extractLiveOpsStateFromPayload(payload = {}, { httpStatus = 200, retryAfterHeader = null } = {}) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const nested = source.liveOps && typeof source.liveOps === 'object' ? source.liveOps : source;
  const mode = typeof source.mode === 'string'
    ? source.mode
    : (typeof nested.mode === 'string' ? nested.mode : null);
  const errorText = typeof source.error === 'string' ? source.error : '';
  const retryAfterSeconds = parseRetryAfter(
    nested.retryAfterSeconds ?? source.retryAfterSeconds ?? retryAfterHeader
  );

  let enabled = nested.enabled !== undefined ? nested.enabled !== false : true;
  let maintenance = nested.maintenance === true;
  let multiplayerEnabled = nested.multiplayerEnabled !== undefined ? nested.multiplayerEnabled !== false : true;

  if (mode === 'disabled') {
    enabled = false;
  } else if (mode === 'maintenance') {
    maintenance = true;
  } else if (mode === 'multiplayer-disabled') {
    multiplayerEnabled = false;
  } else if (httpStatus === 503 && errorText) {
    if (/maintenance/i.test(errorText)) {
      maintenance = true;
    } else if (/multiplayer.*disabled|temporarily disabled/i.test(errorText)) {
      multiplayerEnabled = false;
    } else if (/game.*disabled|service.*disabled/i.test(errorText)) {
      enabled = false;
    }
  }

  const message = typeof nested.message === 'string' && nested.message
    ? nested.message
    : (httpStatus === 503 ? errorText : '');

  const state = normalizeGameLiveOpsState({
    enabled,
    maintenance,
    multiplayerEnabled,
    message,
    retryAfterSeconds,
  });
  return {
    state,
    game: resolveGameAvailability(state),
    multiplayer: resolveMultiplayerAvailability(state),
    isLiveOpsBlock: httpStatus === 503 && !resolveMultiplayerAvailability(state).available,
  };
}

export function createOnlineLiveOpsAdapter({
  gameId,
  releaseVersion = 'unknown',
  initial = undefined,
  sink = null,
  onAvailabilityChange = null,
  now = () => Date.now(),
} = {}) {
  let lastMode = 'normal';
  const liveOps = createLiveOpsController({
    initial,
    onChange(nextState) {
      const availability = resolveMultiplayerAvailability(nextState);
      if (availability.mode !== lastMode) {
        lastMode = availability.mode;
        observability.event('liveops_mode_changed', {
          mode: availability.mode,
          available: availability.available,
          retryAfterSeconds: nextState.retryAfterSeconds,
        });
        onAvailabilityChange?.(availability);
      }
    },
  });
  lastMode = liveOps.multiplayerAvailability().mode;

  const observability = createGameObservability({
    gameId,
    releaseVersion,
    sink,
    now,
  });

  function applyHealthPayload(payload = {}) {
    const resolved = extractLiveOpsStateFromPayload(payload, { httpStatus: 200 });
    liveOps.update(resolved.state);
    observability.event('health_check', {
      ok: payload?.ok !== false,
      mode: resolved.multiplayer.mode,
      available: resolved.multiplayer.available,
    });
    const roomsCount = Number(payload?.roomsStored ?? payload?.metrics?.rooms_active);
    if (Number.isFinite(roomsCount) && roomsCount >= 0) {
      observability.gauge('rooms_active', roomsCount);
    }
    const playersCount = Number(payload?.playersConnected ?? payload?.metrics?.players_connected);
    if (Number.isFinite(playersCount) && playersCount >= 0) {
      observability.gauge('players_connected', playersCount);
    }
    return liveOps.multiplayerAvailability();
  }

  function applyHttpError({ action = 'request', status = 0, payload = null, retryAfterHeader = null, error = null } = {}) {
    const resolved = extractLiveOpsStateFromPayload(payload ?? { error: error?.message || '' }, {
      httpStatus: status,
      retryAfterHeader,
    });
    if (resolved.isLiveOpsBlock) {
      liveOps.update(resolved.state);
    }

    const attributes = {
      action,
      httpStatus: status || null,
      liveOpsMode: resolved.isLiveOpsBlock ? resolved.multiplayer.mode : null,
    };
    const errObj = error instanceof Error
      ? error
      : Object.assign(new Error(payload?.error || `HTTP ${status || 'network'}`), {
        code: resolved.isLiveOpsBlock ? resolved.multiplayer.mode : (status ? `HTTP_${status}` : 'NETWORK_ERROR'),
      });

    if (action === 'create' || action === 'create-room.php') {
      observability.counter('room_create_failed', 1, attributes);
    } else if (action === 'join' || action === 'join-room.php') {
      observability.counter('room_join_failed', 1, attributes);
    }
    observability.error('runtime_error', errObj, attributes);
    return resolved;
  }

  function recordTiming(action, durationMs, { ok = true, status = 200 } = {}) {
    const numeric = Number(durationMs);
    if (!Number.isFinite(numeric) || numeric < 0) return null;
    return observability.timing('request_duration_ms', Math.round(numeric), {
      action,
      ok,
      httpStatus: status || null,
    });
  }

  function recordReconnectAttempt(phase = 'poll') {
    return observability.counter('reconnect_attempt', 1, { phase });
  }

  function recordReconnectSuccess(durationMs = null, phase = 'poll') {
    if (durationMs != null && Number.isFinite(Number(durationMs)) && Number(durationMs) >= 0) {
      observability.timing('network_latency_ms', Math.round(Number(durationMs)), { phase, recovered: true });
    }
    return observability.counter('reconnect_success', 1, { phase });
  }

  function recordReconnectFailure(error = null, phase = 'poll') {
    return observability.counter('reconnect_failed', 1, {
      phase,
      errorCode: error?.code || 'RECONNECT_FAILED',
    });
  }

  function clearLiveOpsBlock() {
    if (liveOps.multiplayerAvailability().available) return liveOps.multiplayerAvailability();
    liveOps.update({
      enabled: true,
      maintenance: false,
      multiplayerEnabled: true,
      message: '',
      retryAfterSeconds: null,
    });
    return liveOps.multiplayerAvailability();
  }

  return {
    gameId,
    releaseVersion,
    liveOps,
    observability,
    availability: () => liveOps.multiplayerAvailability(),
    applyHealthPayload,
    applyHttpError,
    recordTiming,
    recordReconnectAttempt,
    recordReconnectSuccess,
    recordReconnectFailure,
    clearLiveOpsBlock,
    snapshot() {
      const records = observability.records();
      return {
        gameId,
        releaseVersion,
        availability: liveOps.multiplayerAvailability(),
        liveOps: liveOps.get(),
        metricsCount: records.length,
        recentRecords: records.slice(-25),
      };
    },
  };
}
