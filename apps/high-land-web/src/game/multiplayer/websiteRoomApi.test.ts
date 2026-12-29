import { describe, expect, it, vi } from 'vitest';
import { HIGH_LAND_ROOM_API_VERSION, defaultWebsiteRoomApiBase, getWebsiteRoomHealthApi, postWebsiteRoomApi } from './websiteRoomApi';
import { createRoomLiveOpsAdapter } from './roomLiveOpsAdapter';

describe('website room api contract', () => {
  it('pins the deployed room API semantic version', () => {
    expect(HIGH_LAND_ROOM_API_VERSION).toBe('1.1.0');
  });

  it('rejects an explicitly incompatible room API version', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: true,
      room: { apiVersion: '2.0.0', code: 'ABC123', players: [] }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    await expect(postWebsiteRoomApi('/api/', 'create-room.php', {})).rejects.toThrow(/incompatible/);
    vi.unstubAllGlobals();
  });

  it('temporarily accepts a version-less legacy room snapshot', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: true,
      room: { code: 'ABC123', players: [] }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    const room = await postWebsiteRoomApi('/api/', 'create-room.php', {});
    expect(room.code).toBe('ABC123');
    expect(room.stateRevision).toBe(0);
    vi.unstubAllGlobals();
  });
  it('uses the High Land api folder on the live route', () => {
    vi.stubGlobal('location', new URL('https://dtfseeds.com/games/high-land/') as unknown as Location);
    expect(defaultWebsiteRoomApiBase()).toBe('https://dtfseeds.com/games/high-land/api/');
    vi.unstubAllGlobals();
  });

  it('uses the same api folder when the live route has no trailing slash', () => {
    vi.stubGlobal('location', new URL('https://dtfseeds.com/games/high-land') as unknown as Location);
    expect(defaultWebsiteRoomApiBase()).toBe('https://dtfseeds.com/games/high-land/api/');
    vi.unstubAllGlobals();
  });

  it('applies health payloads and 503 live-ops blocks via the optional adapter', async () => {
    const liveOps = createRoomLiveOpsAdapter();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: true,
      service: 'high-land-room-api',
      apiVersion: '1.1.0',
      mode: 'multiplayer-disabled',
      multiplayerEnabled: false,
      retryAfterSeconds: 60,
      roomsStored: 2
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    await getWebsiteRoomHealthApi('/api/', { liveOps });
    expect(liveOps.availability().mode).toBe('multiplayer-disabled');
    expect(liveOps.availability().state.retryAfterSeconds).toBe(60);

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ok: false,
      error: 'High Land multiplayer is temporarily under maintenance.',
      mode: 'maintenance',
      retryAfterSeconds: 120
    }), { status: 503, headers: { 'Content-Type': 'application/json', 'Retry-After': '120' } })));
    await expect(postWebsiteRoomApi('/api/', 'create-room.php', {}, { liveOps })).rejects.toMatchObject({
      status: 503,
      liveOpsMode: 'maintenance'
    });
    vi.unstubAllGlobals();
  });
});
