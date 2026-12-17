import { describe, expect, it } from 'vitest';
import { createLocalTestPlayer } from './localRoomFlow';
import { rollCurrentTurn } from '../systems/gameEngine';
import { createGameFromRoom, createNamedLocalGame, restartNamedLocalGame } from './roomGameFactory';
import type { HighLandRoomState } from './roomState';

function makeRoom(): HighLandRoomState {
  return {
    id: 'room-1',
    code: 'ABCD23',
    status: 'waiting',
    hostPlayerId: 'local-player-1',
    players: [
      { ...createLocalTestPlayer(0), joinedAt: 'now', connected: true, host: true },
      { ...createLocalTestPlayer(1), joinedAt: 'now', connected: true, host: false }
    ],
    gameState: null,
    createdAt: 'now',
    updatedAt: 'now'
  };
}

describe('room game factory', () => {
  it('creates a named local game', () => {
    const game = createNamedLocalGame(4, ['Blaze Runner', 'Terp Queen', '', 'Cloud Nine']);

    expect(game.players).toHaveLength(4);
    expect(game.players.map((player) => player.name)).toEqual([
      'Blaze Runner',
      'Terp Queen',
      'Player 3',
      'Cloud Nine'
    ]);
    expect(game.message).toBe('Blaze Runner, roll to begin.');
  });

  it('keeps the single-name local factory call backwards compatible', () => {
    const game = createNamedLocalGame(2, 'Blaze Runner');

    expect(game.players.map((player) => player.name)).toEqual(['Blaze Runner', 'Player 2']);
  });

  it('keeps the whole local roster and clears progress when restarting', () => {
    const initial = createNamedLocalGame(3, ['Player A', 'Player B', 'Player C']);
    const moved = rollCurrentTurn(initial, () => 0);
    expect(moved.players[0].positionIndex).toBeGreaterThan(0);
    const restarted = restartNamedLocalGame(moved);
    expect(restarted.players).toEqual(initial.players);
    expect(restarted.currentPlayerIndex).toBe(0);
    expect(restarted.lastRoll).toBeNull();
    expect(restarted.message).toBe('Player A, roll to begin.');
  });

  it('creates a game from room players and preserves identity', () => {
    const game = createGameFromRoom(makeRoom());

    expect(game.players).toHaveLength(2);
    expect(game.players[0]).toMatchObject({ id: 'local-player-1', name: 'Player 1', token: 'tokenA' });
    expect(game.players[1]).toMatchObject({ id: 'local-player-2', name: 'Player 2', token: 'tokenB' });
  });
});
