import type { HighLandRoomPlayer, HighLandRoomState } from './roomState';
import type { GameState } from '../types/gameTypes';
import type { HighLandHealthPayload, RoomLiveOpsAdapter } from './roomLiveOpsAdapter';

export const HIGH_LAND_ROOM_API_VERSION = '1.1.0';

export type WebsiteRoomPayload = {
  apiVersion?: string;
  code: string;
  status?: HighLandRoomState['status'];
  players?: HighLandRoomPlayer[];
  state?: GameState | null;
  createdAt?: string;
  updatedAt?: string;
  stateRevision?: number;
};

type WebsiteRoomResponse = {
  ok: boolean;
  room?: WebsiteRoomPayload;
  error?: string;
  mode?: string;
  retryAfterSeconds?: number | null;
};

export type WebsiteRoomApiRequestOptions = {
  liveOps?: RoomLiveOpsAdapter;
};

export function defaultWebsiteRoomApiBase(): string {
  if (typeof location === 'undefined') return '/api/';
  const url = new URL(location.href);
  const pathname = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
  if (pathname.startsWith('/games/high-land/')) {
    return `${url.origin}/games/high-land/api/`;
  }
  return new URL('api/', `${url.origin}${pathname}`).toString();
}

export async function postWebsiteRoomApi(
  apiBase: string,
  endpoint: string,
  body: unknown,
  options: WebsiteRoomApiRequestOptions = {}
): Promise<HighLandRoomState> {
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(joinApiUrl(apiBase, endpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (error) {
    options.liveOps?.recordTiming(endpoint, Date.now() - startedAt, { ok: false, status: 0 });
    options.liveOps?.applyHttpError({ action: endpoint, status: 0, error });
    throw error;
  }
  options.liveOps?.recordTiming(endpoint, Date.now() - startedAt, { ok: response.ok, status: response.status });
  return parseWebsiteRoomResponse(response, endpoint, options.liveOps);
}

export async function getWebsiteRoomApi(
  apiBase: string,
  roomCode: string,
  options: WebsiteRoomApiRequestOptions = {}
): Promise<HighLandRoomState> {
  const url = `${joinApiUrl(apiBase, 'get-room.php')}?room=${encodeURIComponent(roomCode)}`;
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
  } catch (error) {
    options.liveOps?.recordTiming('get-room.php', Date.now() - startedAt, { ok: false, status: 0 });
    options.liveOps?.applyHttpError({ action: 'get-room.php', status: 0, error });
    throw error;
  }
  options.liveOps?.recordTiming('get-room.php', Date.now() - startedAt, { ok: response.ok, status: response.status });
  return parseWebsiteRoomResponse(response, 'get-room.php', options.liveOps);
}

export async function getWebsiteRoomHealthApi(
  apiBase: string,
  options: WebsiteRoomApiRequestOptions = {}
): Promise<HighLandHealthPayload> {
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(joinApiUrl(apiBase, 'health.php'), { method: 'GET', headers: { Accept: 'application/json' } });
  } catch (error) {
    options.liveOps?.recordTiming('health.php', Date.now() - startedAt, { ok: false, status: 0 });
    options.liveOps?.applyHttpError({ action: 'health.php', status: 0, error });
    throw error;
  }
  options.liveOps?.recordTiming('health.php', Date.now() - startedAt, { ok: response.ok, status: response.status });
  const payload = (await response.json().catch(() => null)) as HighLandHealthPayload | null;
  if (!response.ok || !payload?.ok) {
    options.liveOps?.applyHttpError({
      action: 'health.php',
      status: response.status,
      payload,
      retryAfterHeader: response.headers?.get?.('Retry-After') ?? null
    });
    throw new Error(`Room health check failed with status ${response.status}.`);
  }
  options.liveOps?.applyHealthPayload(payload);
  return payload;
}

function joinApiUrl(apiBase: string, endpoint: string): string {
  return `${apiBase.endsWith('/') ? apiBase : `${apiBase}/`}${endpoint}`;
}

async function parseWebsiteRoomResponse(
  response: Response,
  endpoint: string,
  liveOps?: RoomLiveOpsAdapter
): Promise<HighLandRoomState> {
  const payload = (await response.json().catch(() => null)) as WebsiteRoomResponse | null;
  if (!response.ok || !payload?.ok || !payload.room) {
    const resolved = liveOps?.applyHttpError({
      action: endpoint,
      status: response.status,
      payload,
      retryAfterHeader: response.headers?.get?.('Retry-After') ?? null
    });
    const error = new Error(payload?.error ?? `Room API failed with status ${response.status}.`) as Error & {
      status?: number;
      liveOpsMode?: string;
    };
    error.status = response.status;
    if (resolved?.isLiveOpsBlock) {
      error.liveOpsMode = resolved.multiplayer.mode;
    }
    throw error;
  }
  liveOps?.clearLiveOpsBlock();
  return normalizeWebsiteRoom(payload.room);
}

function normalizeWebsiteRoom(room: WebsiteRoomPayload): HighLandRoomState {
  if (room.apiVersion && room.apiVersion !== HIGH_LAND_ROOM_API_VERSION) {
    throw new Error(`High Land room API version ${room.apiVersion} is incompatible with client ${HIGH_LAND_ROOM_API_VERSION}.`);
  }
  const players = Array.isArray(room.players) ? room.players.map(normalizeWebsitePlayer) : [];
  const host = players.find((player) => player.host) ?? players[0];
  const createdAt = room.createdAt ?? new Date().toISOString();
  return {
    id: room.code,
    code: room.code,
    status: room.status ?? 'waiting',
    hostPlayerId: host?.id ?? '',
    players,
    gameState: room.state ?? null,
    createdAt,
    updatedAt: room.updatedAt ?? createdAt,
    stateRevision: Number.isSafeInteger(room.stateRevision) && (room.stateRevision ?? 0) >= 0 ? room.stateRevision : 0
  };
}

function normalizeWebsitePlayer(player: HighLandRoomPlayer): HighLandRoomPlayer {
  return {
    ...player,
    connected: player.connected ?? true,
    host: player.host ?? false,
    joinedAt: player.joinedAt ?? new Date().toISOString()
  };
}
