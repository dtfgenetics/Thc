import { describe, expect, it, vi } from 'vitest';
import { createRoomLiveOpsAdapter, extractLiveOpsStateFromPayload } from './roomLiveOpsAdapter';

describe('roomLiveOpsAdapter', () => {
  it('extracts structured liveOps state and Retry-After header from health and 503 payloads', () => {
    expect(
      extractLiveOpsStateFromPayload(
        {
          ok: true,
          liveOps: {
            enabled: true,
            maintenance: true,
            multiplayerEnabled: true,
            mode: 'maintenance',
            message: 'Window restart',
            retryAfterSeconds: 120,
          },
        },
        { httpStatus: 200 },
      ),
    ).toEqual({
      enabled: true,
      maintenance: true,
      multiplayerEnabled: true,
      message: 'Window restart',
      retryAfterSeconds: 120,
    });

    expect(
      extractLiveOpsStateFromPayload(
        { error: 'High Land multiplayer is temporarily disabled.' },
        { httpStatus: 503, retryAfterHeader: '45' },
      ),
    ).toEqual({
      multiplayerEnabled: false,
      message: 'High Land multiplayer is temporarily disabled.',
      retryAfterSeconds: 45,
    });
  });

  it('tracks live-ops mode transitions, strips PII keys, and records reconnect/timing metrics', () => {
    const records: Array<Record<string, unknown>> = [];
    const onAvailabilityChange = vi.fn();
    const adapter = createRoomLiveOpsAdapter({
      sink: { emit: (record) => records.push(record) },
      onAvailabilityChange,
      now: () => 1798264800000,
    });

    expect(adapter.availability().mode).toBe('normal');

    const blocked = adapter.applyHttpError({
      action: 'create-room.php',
      status: 503,
      payload: { error: 'High Land multiplayer is temporarily under maintenance.', mode: 'maintenance' },
      retryAfterHeader: '90',
    });
    expect(blocked.isLiveOpsBlock).toBe(true);
    expect(blocked.multiplayer.mode).toBe('maintenance');
    expect(blocked.multiplayer.state.retryAfterSeconds).toBe(90);
    expect(onAvailabilityChange).toHaveBeenCalledTimes(1);

    adapter.recordTiming('create-room.php', 142, { ok: false, playerName: 'ShouldBeRemoved', token: 'secret' });
    adapter.recordReconnectAttempt('poll');
    adapter.recordReconnectSuccess(88, 'poll');
    adapter.clearLiveOpsBlock();

    expect(adapter.availability().mode).toBe('normal');
    expect(records.some((r) => r.name === 'room_create_failed')).toBe(true);
    expect(records.some((r) => r.name === 'reconnect_attempt')).toBe(true);
    expect(records.some((r) => r.name === 'reconnect_success')).toBe(true);
    const timing = records.find((r) => r.name === 'request_duration_ms') as { attributes: Record<string, unknown> };
    expect(timing.attributes.playerName).toBeUndefined();
    expect(timing.attributes.token).toBeUndefined();
  });
});
