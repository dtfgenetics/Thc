import test from 'node:test';
import assert from 'node:assert/strict';
import { CenterStrike, markerAt, strikeAt } from '../dist/demo/CenterStrike.js';

const game = new CenterStrike();
test('center strike earns at most one point per sweep pass', () => {
  let state = game.newGame();
  for (const displayed of [500,1500,2500,3500,4500]) {
    state = strikeAt(state, displayed);
    assert.equal(strikeAt(state, displayed + 20), null);
  }
  assert.equal(state.streak, 5);
  assert.equal(game.validate(state), null, 'a completed run is not a resumable save');
});

test('a miss resets the streak without rearming the previously scored pass', () => {
  const scored = strikeAt(game.newGame(), 500);
  const missed = strikeAt(scored, 1100);
  assert.equal(missed.streak, 0);
  assert.equal(missed.lastHitPass, 0);
  assert.equal(strikeAt(missed, 1500).streak, 1);
});

test('the fixed-step adapter renders a triangular sweep and resumes valid saved time', () => {
  assert.deepEqual([0,500,1000,1500,2000].map(markerAt), [0,.5,1,.5,0]);
  const tick = game.fixedUpdate(game.newGame(), 17).state;
  assert.deepEqual(game.validate(tick), { ...tick, previous: 17 });
  assert.equal(game.validate({ ...tick, lastHitPass: 3 }), null);
});
