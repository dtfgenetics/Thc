import assert from 'node:assert/strict';
import test from 'node:test';
// CI uses TypeScript build output; Node 24 can also run an isolated source check.
const { GameLoop } = await import(process.env.ARCADE_CORE_SOURCE_TEST === '1'
  ? '../src/core/GameLoop.ts' : '../dist/core/GameLoop.js');

function scheduler() {
  let next = 0;
  const pending = new Map();
  const all = new Map();
  return {
    raf(cb) { const id = next++; pending.set(id, cb); all.set(id, cb); return id; },
    cancelRaf(id) { pending.delete(id); },
    tick(timestamp) {
      const current = [...pending.values()];
      pending.clear();
      for (const cb of current) cb(timestamp);
    },
    stale(id, timestamp) { all.get(id)?.(timestamp); },
    get size() { return pending.size; }
  };
}

function fixture(options = {}) {
  const clock = scheduler();
  const frames = [], updates = [], errors = [];
  const loop = new GameLoop({ raf: clock.raf, cancelRaf: clock.cancelRaf, ...options });
  const hooks = {
    update: dt => updates.push(dt),
    render: (_alpha, frame) => frames.push(frame),
    onError: (error, stage) => errors.push({ error, stage })
  };
  return { clock, loop, frames, updates, errors, hooks };
}

test('timestamp zero works; repeated starts schedule only one callback', () => {
  const { clock, loop, hooks, updates, frames } = fixture({ fixedTimestepMs: 10 });
  loop.start(hooks);
  loop.start(hooks);
  assert.equal(clock.size, 1);
  clock.tick(0);
  clock.tick(10);
  assert.deepEqual(updates, [10]);
  assert.equal(frames[0].deltaMs, 0);
  assert.equal(loop.stepCount, 1);
  assert.equal(loop.frameCount, 2);
  assert.equal(clock.size, 1);
  loop.stop();
  assert.equal(clock.size, 0);
});

test('simulation advances at the same rate at 60, 90, 120 and 144Hz even when rendering is capped', () => {
  for (const hz of [60, 90, 120, 144]) {
    for (const cap of [0, 30, 60]) {
      const { clock, loop, updates, frames, hooks } = fixture({ targetFps: cap });
      loop.start(hooks);
      for (let i = 0; i <= hz; i++) clock.tick(i * 1000 / hz);
      assert.equal(updates.length, 60, `hz=${hz}, cap=${cap}`);
      assert.ok(frames.every(frame => frame.alpha >= 0 && frame.alpha < 1));
      if (cap) assert.ok(frames.length <= Math.min(hz, cap) + 1);
      if (cap && cap < hz) assert.ok(frames.length >= cap, `render cadence ${hz}/${cap}`);
    }
  }
});

test('updates run even before the next permitted render', () => {
  const { clock, loop, hooks, updates, frames } = fixture({ fixedTimestepMs: 10, targetFps: 20 });
  loop.start(hooks); clock.tick(0); clock.tick(10); clock.tick(20);
  assert.deepEqual(updates, [10, 10]);
  assert.equal(frames.length, 1);
  clock.tick(50);
  assert.equal(frames[1].steps, 5);
  assert.equal(frames[1].rawDeltaMs, 50);
});

test('clamp and step cap drop time without losing fractional interpolation', () => {
  const { clock, loop, hooks, frames } = fixture({ fixedTimestepMs: 10, maxDeltaMs: 95, maxSubSteps: 3 });
  loop.start(hooks); clock.tick(0); clock.tick(200);
  assert.equal(loop.stepCount, 3);
  assert.equal(frames[1].droppedMs, 165);
  assert.equal(frames[1].alpha, 0.5);
  assert.equal(frames[1].rawDeltaMs, 200);
  assert.equal(frames[1].fps, 5);
  clock.tick(205);
  assert.equal(loop.stepCount, 4);
});

test('pause cancels RAF; resume resets timing and excludes the hidden interval', () => {
  const { clock, loop, hooks, updates, frames } = fixture({ fixedTimestepMs: 10 });
  loop.start(hooks); clock.tick(0); clock.tick(10);
  loop.pause(); loop.pause();
  assert.equal(clock.size, 0);
  clock.tick(10000);
  loop.resume(); loop.resume();
  assert.equal(clock.size, 1);
  clock.tick(10000);
  assert.deepEqual(updates, [10]);
  assert.equal(frames.at(-1).rawDeltaMs, 0);
  assert.equal(loop.currentFps, 0);
  clock.tick(10010);
  assert.deepEqual(updates, [10, 10]);
});

test('stale callbacks after stop/restart cannot corrupt the new chain', () => {
  const { clock, loop, hooks, frames } = fixture();
  loop.start(hooks); loop.stop(); loop.start(hooks);
  clock.stale(0, 1000);
  assert.equal(frames.length, 0);
  assert.equal(clock.size, 1);
  clock.tick(0);
  assert.equal(frames.length, 1);
  assert.equal(clock.size, 1);
});

test('pause during update suppresses all remaining updates and rendering', () => {
  const { clock, loop, hooks, frames } = fixture({ fixedTimestepMs: 10 });
  let updates = 0;
  loop.start({ ...hooks, update() { updates++; loop.pause(); } });
  clock.tick(0); clock.tick(100);
  assert.equal(updates, 1);
  assert.equal(frames.length, 1);
  assert.equal(clock.size, 0);
  assert.equal(loop.isPaused, true);
});

test('stop from render or onFrame does not reschedule', () => {
  for (const stage of ['render', 'onFrame']) {
    const { clock, loop, hooks } = fixture();
    loop.start({ ...hooks, [stage]() { loop.stop(); } });
    clock.tick(0);
    assert.equal(loop.isRunning, false);
    assert.equal(clock.size, 0);
  }
});

test('callback failures stop the entire loop and report a single error', () => {
  for (const stage of ['update', 'render', 'onFrame']) {
    const { clock, loop, hooks, errors } = fixture({ fixedTimestepMs: 10 });
    loop.start({ ...hooks, [stage]() { throw Error('failure'); } });
    clock.tick(0); clock.tick(20); clock.tick(100);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].stage, stage);
    assert.equal(loop.isRunning, false);
    assert.equal(clock.size, 0);
  }
});

test('an unhandled hook error propagates only after stopping', () => {
  const { clock, loop } = fixture();
  loop.start({ update() {}, render() { throw Error('render failed'); } });
  assert.throws(() => clock.tick(0), /render failed/);
  assert.equal(loop.isRunning, false);
  assert.equal(clock.size, 0);
});

test('scheduler errors fail closed', () => {
  const errors = [];
  const loop = new GameLoop({ raf() { throw Error('RAF unavailable'); }, cancelRaf() {} });
  loop.start({ update() {}, render() {}, onError(error, stage) { errors.push([error.message, stage]); } });
  assert.deepEqual(errors, [['RAF unavailable', 'schedule']]);
  assert.equal(loop.isRunning, false);
});

test('backwards and invalid timestamps do not generate negative or phantom steps', () => {
  const { clock, loop, hooks, updates } = fixture({ fixedTimestepMs: 10, now: () => NaN });
  loop.start(hooks);
  for (const timestamp of [0, 10, -5, 5, NaN, Infinity, 20]) clock.tick(timestamp);
  assert.deepEqual(updates, [10, 10]);
});

test('invalid numerics are normalized and a default maxDelta cannot be below the step', () => {
  const { clock, loop, hooks, updates } = fixture({ fixedTimestepMs: 1000, maxDeltaMs: NaN, maxSubSteps: Infinity, targetFps: NaN });
  loop.start(hooks); clock.tick(0); clock.tick(1000);
  assert.deepEqual(updates, [1000]);
  loop.setFixedTimestep(NaN);
  assert.equal(loop.fixedStep, 1000);
  assert.throws(() => new GameLoop({ raf: clock.raf }), /both raf and cancelRaf/);
});

test('render rate changes independently of fixed timestep; restart resets session counters', () => {
  const { clock, loop, hooks, frames } = fixture({ fixedTimestepMs: 10, targetFps: 30 });
  loop.start(hooks); clock.tick(0); clock.tick(10);
  loop.setTargetFps(0); clock.tick(20);
  assert.equal(loop.stepCount, 2);
  assert.equal(frames.length, 2);
  loop.stop(); loop.start(hooks); clock.tick(100);
  assert.equal(loop.stepCount, 0);
  assert.equal(loop.frameCount, 1);
});
