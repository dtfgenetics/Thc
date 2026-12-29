import assert from 'node:assert/strict';
import {
  browserStorage,
  storageGet,
  storageSet,
  storageRemove,
  storageReadJson,
  storageWriteJson,
  createSaveEnvelope,
  validateSaveEnvelope,
  migrateSaveEnvelope,
  createVersionedSaveStore,
  DEFAULT_GAME_SETTINGS,
  createGameSettingsStore,
  effectiveAudioGain,
  createReplayRecorder,
  parseReplayBundle,
  serializeReplayBundle,
  createTelemetryBuffer,
  validateTelemetryEvent,
  createInputActionMap,
  createGamepadActionMap,
  createGameAudioManager,
  DETERMINISTIC_RNG_ALGORITHM,
  createDeterministicRng,
  copyText,
  shareGameLink,
  toggleFullscreen,
  vibrateGame,
  createWakeLockController,
  createStateMachine,
  createGameLifecycle,
  GAME_LIFECYCLE_STATES,
  validateMultiplayerAdapter,
  createMultiplayerClient,
  createLiveOpsController,
  resolveMultiplayerAvailability,
  createGameObservability,
  RECOMMENDED_OPERATIONAL_METRICS,
  extractLiveOpsStateFromPayload,
  createOnlineLiveOpsAdapter,
  LoadingTaskError,
  runLoadTasks,
  loadingResultsToObject,
  safeParseJson,
  validateObjectShape,
  field,
} from '../src/index.mjs';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

{
  const throwingGlobal = {};
  Object.defineProperty(throwingGlobal, 'localStorage', {
    get() { throw new Error('blocked'); },
  });
  assert.equal(browserStorage(throwingGlobal), null, 'storage acquisition must tolerate a throwing browser property');

  const storage = memoryStorage();
  assert.equal(storageGet(storage, 'missing', 'fallback'), 'fallback');
  assert.equal(storageSet(storage, 'plain', 42), true);
  assert.equal(storageGet(storage, 'plain'), '42');
  assert.equal(storageWriteJson(storage, 'json', { score: 7 }), true);
  assert.deepEqual(storageReadJson(storage, 'json', { fallback: {} }), { score: 7 });
  assert.equal(storageRemove(storage, 'plain'), true);
  assert.equal(storageGet(storage, 'plain'), null);

  const blocked = {
    getItem() { throw new Error('blocked read'); },
    setItem() { throw new Error('blocked write'); },
    removeItem() { throw new Error('blocked remove'); },
  };
  assert.equal(storageGet(blocked, 'x', 'safe'), 'safe');
  assert.equal(storageSet(blocked, 'x', 'y'), false);
  assert.equal(storageRemove(blocked, 'x'), false);
  assert.deepEqual(storageReadJson({ getItem: () => '[]' }, 'x', {
    fallback: {},
    validate: (value) => value && !Array.isArray(value) && typeof value === 'object',
  }), {});
}

function eventTarget(extra = {}) {
  const handlers = new Map();
  return {
    ...extra,
    handlers,
    addEventListener(type, listener) { handlers.set(type, listener); },
    removeEventListener(type, listener) { if (handlers.get(type) === listener) handlers.delete(type); },
  };
}

class FakeAudioParam {
  constructor() { this.value = 1; }
  setValueAtTime(value) { this.value = value; }
  exponentialRampToValueAtTime(value) { this.value = value; }
}

class FakeAudioNode {
  constructor() { this.connected = []; }
  connect(target) { this.connected.push(target); return target; }
  disconnect() { this.connected = []; }
}

class FakeOscillator extends FakeAudioNode {
  constructor() {
    super();
    this.frequency = new FakeAudioParam();
    this.type = 'sine';
    this.listeners = new Map();
  }
  start() {}
  stop() { this.listeners.get('ended')?.(); }
  addEventListener(type, listener) { this.listeners.set(type, listener); }
}

class FakeAudioContext {
  constructor() {
    this.state = 'suspended';
    this.currentTime = 1;
    this.destination = new FakeAudioNode();
  }
  async resume() { this.state = 'running'; }
  createGain() { const node = new FakeAudioNode(); node.gain = new FakeAudioParam(); return node; }
  createOscillator() { return new FakeOscillator(); }
  async close() { this.state = 'closed'; }
}

{
  const envelope = createSaveEnvelope({
    gameId: 'save-test',
    version: 1,
    releaseVersion: '1.0.0',
    savedAt: '2026-10-01T00:00:00.000Z',
    data: { score: 4, inventory: ['seed'] },
  });
  assert.equal(validateSaveEnvelope(envelope, { gameId: 'save-test', maxVersion: 2 }).valid, true);

  const migrated = migrateSaveEnvelope(envelope, {
    gameId: 'save-test',
    targetVersion: 3,
    migrations: {
      1(data) { return { ...data, lives: 3 }; },
      2(data) { return { ...data, inventory: [...data.inventory, 'water'] }; },
    },
    validateData: (data) => Number.isInteger(data.lives) && Array.isArray(data.inventory),
  });
  assert.equal(migrated.ok, true);
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.save.version, 3);
  assert.deepEqual(migrated.save.data.inventory, ['seed', 'water']);

  const missingMigration = migrateSaveEnvelope(envelope, {
    gameId: 'save-test',
    targetVersion: 2,
    migrations: {},
  });
  assert.equal(missingMigration.ok, false);
  assert.equal(missingMigration.error, 'missing-migration');

  const storage = memoryStorage();
  const v1 = createVersionedSaveStore({
    gameId: 'save-test',
    version: 1,
    storage,
    now: () => '2026-10-01T00:00:00.000Z',
    validateData: (data) => Number.isInteger(data.score),
  });
  assert.equal(v1.save({ score: 10 }).ok, true);

  const v2 = createVersionedSaveStore({
    gameId: 'save-test',
    version: 2,
    storage,
    migrations: {
      1(data) { return { ...data, streak: 0 }; },
    },
    validateData: (data) => Number.isInteger(data.score) && Number.isInteger(data.streak),
  });
  const loaded = v2.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.status, 'migrated');
  assert.equal(loaded.save.version, 2);
  assert.equal(loaded.data.streak, 0);
  assert.equal(v2.load().status, 'loaded');

  const blocked = createVersionedSaveStore({
    gameId: 'blocked-save',
    version: 1,
    storage: {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('blocked'); },
      removeItem() { throw new Error('blocked'); },
    },
  });
  assert.equal(blocked.load({ fallback: { safe: true } }).status, 'unavailable');
  assert.equal(blocked.save({ value: 1 }).ok, false);
}

{
  const storage = memoryStorage();
  const store = createGameSettingsStore({ gameId: 'test-game', storage });
  assert.equal(store.get().masterVolume, DEFAULT_GAME_SETTINGS.masterVolume);
  store.update({ masterVolume: 2, musicVolume: -1, uiScale: 9, reducedMotion: 'on' });
  assert.equal(store.get().masterVolume, 1);
  assert.equal(store.get().musicVolume, 0);
  assert.equal(store.get().uiScale, 1.35);
  assert.equal(store.resolveAccessibility(() => ({ matches: false })).reducedMotion, true);
  assert.equal(effectiveAudioGain({ ...store.get(), muted: true }, 'music'), 0);

  const reloaded = createGameSettingsStore({ gameId: 'test-game', storage });
  assert.deepEqual(reloaded.get(), store.get());
  reloaded.reset();
  assert.deepEqual(reloaded.get(), DEFAULT_GAME_SETTINGS);
}

{
  let tick = 1000;
  const recorder = createReplayRecorder({
    gameId: 'test-game',
    releaseVersion: '1.2.3',
    seedOrCode: 'ABC123',
    saveVersion: 2,
    now: () => tick,
    client: { viewport: '390x844', inputMode: 'touch' },
  });
  tick += 16;
  recorder.record('start');
  tick += 24;
  recorder.record('move', { direction: 'left', value: 2, strainName: 'Blue Mango' });
  recorder.setStateSnapshot({ round: 1, score: 4, cardName: 'Keeper Cut' });
  recorder.setResult({ completed: false });
  tick += 10;
  const text = serializeReplayBundle(recorder.exportBundle());
  const parsed = parseReplayBundle(text, { expectedGameId: 'test-game' });
  assert.equal(parsed.actions.length, 2);
  assert.equal(parsed.actions[1].atMs, 40);
  assert.equal(parsed.actions[1].payload.strainName, 'Blue Mango');
  assert.equal(parsed.state.cardName, 'Keeper Cut');
  assert.equal(parsed.client.inputMode, 'touch');

  assert.throws(() => recorder.record('unsafe', { authToken: 'do-not-export' }), /forbidden\/private fields/);
  assert.throws(() => recorder.setStateSnapshot({ playerName: 'private identity' }), /forbidden\/private fields/);
}

{
  let tick = 500;
  const telemetry = createTelemetryBuffer({ gameId: 'test-game', releaseVersion: '1.2.3', now: () => tick });
  assert.equal(telemetry.track('game_start'), null, 'telemetry must be disabled by default');
  telemetry.setEnabled(true);
  tick += 20;
  const event = telemetry.track('game_start', { difficulty: 'medium', strainName: 'Blue Mango', familyName: 'Fruit' });
  assert.equal(event.atMs, 20);
  assert.equal(event.payload.strainName, 'Blue Mango');
  assert.equal(validateTelemetryEvent(event).valid, true);
  assert.throws(() => telemetry.track('game_complete', { playerEmail: 'private@example.com' }), /private fields/);
  assert.throws(() => telemetry.track('game_complete', { playerName: 'private identity' }), /private fields/);

  const batches = [];
  const flushResult = await telemetry.flush(async (batch) => batches.push(batch));
  assert.equal(flushResult.sent, 1);
  assert.equal(batches[0][0].name, 'game_start');
  assert.equal(telemetry.peek().length, 0);
}

{
  const target = eventTarget();
  const lifecycleTarget = eventTarget();
  const visibilityTarget = eventTarget({ hidden: false });
  const input = createInputActionMap({
    actionMap: { confirm: ['KeyX'] },
    target,
    lifecycleTarget,
    visibilityTarget,
  });
  const events = [];
  input.subscribe('confirm', (event) => events.push(event));
  assert.equal(input.attach(), true);
  let prevented = false;
  target.handlers.get('keydown')({ code: 'KeyX', repeat: false, target: {}, preventDefault() { prevented = true; } });
  target.handlers.get('keyup')({ code: 'KeyX', repeat: false, target: {}, preventDefault() {} });
  assert.equal(prevented, true);
  assert.equal(events.length, 2);
  assert.equal(events[0].phase, 'press');
  assert.equal(events[1].phase, 'release');

  target.handlers.get('keydown')({ code: 'KeyX', repeat: false, target: {}, preventDefault() {} });
  assert.deepEqual(input.pressedCodes(), ['KeyX']);
  lifecycleTarget.handlers.get('blur')();
  assert.deepEqual(input.pressedCodes(), []);
  assert.equal(events.at(-1).phase, 'release');
  assert.equal(events.at(-1).reason, 'blur');

  input.press('confirm', { source: 'touch' });
  assert.deepEqual(input.pressedActions(), ['confirm']);
  visibilityTarget.hidden = true;
  visibilityTarget.handlers.get('visibilitychange')();
  assert.deepEqual(input.pressedActions(), []);
  assert.equal(events.at(-1).phase, 'release');
  assert.equal(events.at(-1).source, 'touch');
  assert.equal(events.at(-1).reason, 'hidden');

  input.trigger('confirm', { source: 'touch' });
  assert.equal(events.at(-1).source, 'touch');
  input.release('confirm', { source: 'touch' });
  assert.equal(events.at(-1).phase, 'release');

  input.setEnabled(false);
  assert.equal(input.trigger('confirm'), false);
  assert.equal(input.detach(), true);
  assert.equal(lifecycleTarget.handlers.has('blur'), false);
  assert.equal(visibilityTarget.handlers.has('visibilitychange'), false);
}

{
  const expected = [
    0.1330479981843382,
    0.9552457584068179,
    0.6820800814311951,
    0.5836122329346836,
    0.3880935769993812,
  ];
  const rng = createDeterministicRng('DTF-420');
  for (const value of expected) assert.equal(rng.next(), value);

  const snapshot = rng.snapshot();
  assert.equal(snapshot.algorithm, DETERMINISTIC_RNG_ALGORITHM);
  const nextValue = rng.next();
  rng.restore(snapshot);
  assert.equal(rng.next(), nextValue, 'restoring RNG state must reproduce the next draw');

  const source = ['a', 'b', 'c', 'd', 'e'];
  const shuffledA = createDeterministicRng('shuffle').shuffle(source);
  const shuffledB = createDeterministicRng('shuffle').shuffle(source);
  assert.deepEqual(shuffledA, shuffledB);
  assert.deepEqual(source, ['a', 'b', 'c', 'd', 'e'], 'shuffle must not mutate source arrays');

  const parent = createDeterministicRng('parent');
  const beforeFork = parent.snapshot();
  const forkA = parent.fork('cosmetic');
  const forkB = parent.fork('cosmetic');
  assert.equal(forkA.next(), forkB.next());
  assert.deepEqual(parent.snapshot(), beforeFork, 'fork must not consume the parent stream');
}

{
  const storage = memoryStorage();
  const store = createGameSettingsStore({ gameId: 'audio-test', storage });
  const audio = createGameAudioManager({ settingsStore: store, AudioContextClass: FakeAudioContext });
  assert.equal(audio.isUnlocked(), false);
  assert.equal(audio.playTone(), false, 'audio must not play before explicit unlock');
  assert.equal(await audio.unlock(), true);
  assert.equal(audio.contextState(), 'running');
  assert.equal(audio.playTone({ category: 'music', frequency: 440 }), true);
  store.update({ muted: true });
  assert.equal(effectiveAudioGain(store.get(), 'music'), 0);
  await audio.close();
  assert.equal(audio.contextState(), 'unavailable');
}


{
  const copied = [];
  const navigatorObject = {
    clipboard: {
      async writeText(value) { copied.push(value); },
    },
  };
  assert.deepEqual(await copyText('ROOM-420', { navigatorObject, documentObject: null }), { ok: true, method: 'clipboard' });
  assert.deepEqual(copied, ['ROOM-420']);

  const shared = [];
  navigatorObject.share = async (payload) => shared.push(payload);
  assert.deepEqual(
    await shareGameLink({ title: 'High Land', text: 'Join my room', url: 'https://dtfseeds.com/games/high-land/?room=420' }, { navigatorObject }),
    { ok: true, method: 'share' },
  );
  assert.equal(shared[0].title, 'High Land');

  navigatorObject.share = async () => {
    const error = new Error('cancelled');
    error.name = 'AbortError';
    throw error;
  };
  assert.deepEqual(
    await shareGameLink({ text: 'Join', url: 'https://example.test' }, { navigatorObject }),
    { ok: false, method: 'cancelled' },
  );
}

{
  let requestedFullscreen = 0;
  let exitedFullscreen = 0;
  const element = { async requestFullscreen() { requestedFullscreen += 1; } };
  const documentObject = {
    fullscreenElement: null,
    documentElement: element,
    async exitFullscreen() {
      exitedFullscreen += 1;
      this.fullscreenElement = null;
    },
  };

  assert.deepEqual(await toggleFullscreen({ documentObject }), { ok: true, active: true });
  assert.equal(requestedFullscreen, 1);
  documentObject.fullscreenElement = element;
  assert.deepEqual(await toggleFullscreen({ documentObject }), { ok: true, active: false });
  assert.equal(exitedFullscreen, 1);

  const vibrations = [];
  assert.equal(vibrateGame([12, 20, 12], { navigatorObject: { vibrate(pattern) { vibrations.push(pattern); return true; } } }), true);
  assert.deepEqual(vibrations, [[12, 20, 12]]);
}

{
  const documentObject = eventTarget({ visibilityState: 'visible' });
  let requests = 0;
  let releases = 0;
  const sentinel = {
    released: false,
    addEventListener() {},
    async release() {
      releases += 1;
      this.released = true;
    },
  };
  const navigatorObject = {
    wakeLock: {
      async request(type) {
        assert.equal(type, 'screen');
        requests += 1;
        sentinel.released = false;
        return sentinel;
      },
    },
  };

  const wake = createWakeLockController({ navigatorObject, documentObject });
  assert.equal(wake.supported(), true);
  assert.equal(wake.attach(), true);
  assert.equal(await wake.acquire(), true);
  assert.equal(wake.active(), true);
  assert.equal(requests, 1);

  documentObject.visibilityState = 'hidden';
  documentObject.handlers.get('visibilitychange')();
  assert.equal(requests, 1);

  sentinel.released = true;
  documentObject.visibilityState = 'visible';
  await documentObject.handlers.get('visibilitychange')();
  assert.equal(requests, 2, 'visible games should reacquire the requested screen wake lock');

  assert.equal(await wake.release(), true);
  assert.equal(releases, 1);
  assert.equal(wake.desired(), false);
  assert.equal(wake.detach(), true);
}


{
  const events = [];
  const context = { entered: 0 };
  const machine = createStateMachine({
    id: 'player',
    context,
    logger: (event) => events.push(event),
  });
  machine
    .addState('idle', {
      onEnter() { this.entered += 1; },
    })
    .addState('run', {
      onEnter() { machine.setState('jump'); },
    })
    .addState('jump');

  assert.equal(machine.setState('idle'), true);
  assert.equal(context.entered, 1);
  assert.equal(machine.isCurrentState('idle'), true);
  assert.equal(machine.setState('run'), true);
  assert.equal(machine.isCurrentState('run'), true);
  assert.deepEqual(machine.snapshot().queued, ['jump']);
  machine.update(1 / 60);
  assert.equal(machine.isCurrentState('jump'), true);
  assert.equal(machine.previousStateName(), 'run');
  assert.equal(machine.setState('missing'), false);
  assert.equal(events.length >= 3, true);

  machine.addState('broken', {
    onEnter() { throw new Error('broken-enter'); },
  });
  assert.throws(() => machine.setState('broken'), /broken-enter/);
  assert.equal(machine.setState('idle'), true, 'callback failures must not leave the machine permanently changing');
  assert.equal(machine.isCurrentState('idle'), true);
}


{
  const progress = [];
  let flakyAttempts = 0;
  const results = await runLoadTasks([
    { id: 'manifest', load: async () => ({ ok: true }) },
    { id: 'levels', load: async () => [1, 2, 3] },
    { id: 'flaky', load: async () => {
      flakyAttempts += 1;
      if (flakyAttempts === 1) throw new Error('temporary');
      return 'recovered';
    } },
  ], {
    retries: 1,
    onProgress: (event) => progress.push(event),
  });
  assert.deepEqual(loadingResultsToObject(results), {
    manifest: { ok: true },
    levels: [1, 2, 3],
    flaky: 'recovered',
  });
  assert.equal(flakyAttempts, 2);
  assert.equal(progress[0].phase, 'start');
  assert.equal(progress.some((event) => event.phase === 'retry' && event.id === 'flaky'), true);
  assert.equal(progress.at(-1).phase, 'ready');
  assert.equal(progress.at(-1).progress, 1);

  await assert.rejects(
    () => runLoadTasks([{ id: 'broken', load: async () => { throw new Error('nope'); } }]),
    (error) => error instanceof LoadingTaskError && error.failed[0].id === 'broken',
  );
}

{
  const schema = {
    version: field.literal('v1'),
    name: field.string({ min: 1, max: 20 }),
    score: field.number({ min: 0, max: 100 }),
    tags: field.stringArray({ maxItems: 3 }),
  };
  const ok = safeParseJson('{"version":"v1","name":"Seed Man","score":42,"tags":["a"]}', (value) =>
    validateObjectShape(value, schema, { allowUnknown: false }));
  assert.equal(ok.success, true);
  assert.equal(ok.data.score, 42);

  const bad = safeParseJson('{"version":"v1","name":"","score":999,"tags":"nope"}', (value) =>
    validateObjectShape(value, schema, { allowUnknown: false }));
  assert.equal(bad.success, false);
  assert.equal(bad.error.issues.length, 3);
}

{
  const events = [];
  const pad = {
    buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0],
  };
  const navigatorObject = { getGamepads: () => [pad] };
  const gamepad = createGamepadActionMap({
    navigatorObject,
    onAction(action, detail) { events.push({ action, ...detail }); },
  });

  assert.equal(gamepad.supported(), true);
  assert.deepEqual(gamepad.poll(), { connected: true, pressed: [] });

  pad.buttons[0] = { pressed: true, value: 1 };
  gamepad.poll();
  assert.equal(events.some((event) => event.action === 'confirm' && event.phase === 'press'), true);
  assert.equal(events.some((event) => event.action === 'primary-action' && event.phase === 'press'), true);

  pad.buttons[0] = { pressed: false, value: 0 };
  pad.axes[0] = -0.75;
  gamepad.poll();
  assert.equal(events.some((event) => event.action === 'move-left' && event.phase === 'press'), true);

  pad.axes[0] = 0;
  gamepad.poll();
  assert.equal(events.some((event) => event.action === 'move-left' && event.phase === 'release'), true);

  pad.buttons[9] = { pressed: true, value: 1 };
  gamepad.poll();
  assert.equal(gamepad.pressedActions().includes('pause'), true);
  gamepad.stop('test-stop');
  assert.equal(gamepad.pressedActions().length, 0);

  const unsupported = createGamepadActionMap({ navigatorObject: {} });
  assert.equal(unsupported.supported(), false);
  assert.throws(() => createGamepadActionMap({ axisThreshold: 0 }), /axisThreshold/);
}

{
  let tick = 1000;
  const tracked = [];
  const transitions = [];
  const lifecycle = createGameLifecycle({
    gameId: 'lifecycle-test',
    releaseVersion: '2.0.0',
    now: () => tick,
    telemetry: { track(name, payload) { tracked.push({ name, payload }); } },
    onTransition(event) { transitions.push(event); },
  });

  assert.deepEqual(GAME_LIFECYCLE_STATES, [
    'booting',
    'loading',
    'ready',
    'playing',
    'paused',
    'completed',
    'failed',
  ]);
  assert.equal(lifecycle.state(), 'booting');
  tick += 10;
  lifecycle.loading({ phase: 'core-assets' });
  tick += 20;
  lifecycle.ready({ coreBytes: 1234 });
  tick += 30;
  lifecycle.play({ inputMode: 'touch' });
  tick += 40;
  lifecycle.pause({ reason: 'visibility' });
  tick += 50;
  lifecycle.play({ reason: 'resume' });
  tick += 60;
  lifecycle.complete({ outcome: 'win' });

  assert.equal(lifecycle.state(), 'completed');
  assert.equal(lifecycle.isTerminal(), true);
  assert.equal(lifecycle.history().length, 7);
  assert.equal(transitions.at(-1).to, 'completed');
  assert.equal(tracked.at(-1).name, 'lifecycle_transition');
  assert.equal(tracked.at(-1).payload.outcome, 'win');
  assert.throws(() => lifecycle.play(), /invalid lifecycle transition/);

  const failed = createGameLifecycle({ gameId: 'failed-game' });
  failed.loading();
  failed.fail({ code: 'asset_load' });
  assert.equal(failed.state(), 'failed');
  assert.throws(() => failed.ready(), /invalid lifecycle transition/);

  const privateMetadata = createGameLifecycle({ gameId: 'privacy-test' });
  assert.throws(
    () => privateMetadata.loading({ playerName: 'private identity' }),
    /private field/,
  );
}

{
  const events = [];
  const states = [];
  const adapter = {
    transport: 'test',
    protocolVersion: 1,
    async connect() { return { ok: true }; },
    async createRoom() { return { room: { code: 'ABCD' }, player: { id: 'p1' } }; },
    async joinRoom(code) { return { room: { code }, player: { id: 'p2' } }; },
    async leaveRoom() { return { ok: true }; },
    async reconnect(token) { return { room: { code: 'ABCD' }, player: { id: token } }; },
    sendAction(type, payload) { events.push({ type, payload }); return true; },
    subscribeState(listener) { states.push(listener); return () => states.splice(states.indexOf(listener), 1); },
  };
  assert.deepEqual(validateMultiplayerAdapter(adapter), { valid: true, errors: [] });
  const multiplayer = createMultiplayerClient({ adapter, gameId: 'mp-test' });
  await multiplayer.connect();
  await multiplayer.joinRoom('ABCD');
  assert.equal(multiplayer.status(), 'joined');
  assert.equal(multiplayer.protocolVersion, 1);
  multiplayer.sendAction('roll', { value: 6 });
  assert.deepEqual(events.at(-1), { type: 'roll', payload: { value: 6 } });
  await multiplayer.leaveRoom();
  assert.equal(multiplayer.status(), 'connected');

  const liveops = createLiveOpsController();
  assert.equal(liveops.multiplayerAvailability().available, true);
  liveops.update({ multiplayerEnabled: false, message: 'maintenance' });
  assert.equal(liveops.multiplayerAvailability().mode, 'multiplayer-disabled');
  liveops.update({ maintenance: true });
  assert.equal(liveops.gameAvailability().mode, 'maintenance');
  assert.equal(resolveMultiplayerAvailability({ enabled: false }).mode, 'disabled');
}

{
  const emitted = [];
  let now = 100;
  const ops = createGameObservability({
    gameId: 'ops-test',
    releaseVersion: '1.2.3',
    now: () => ++now,
    sink: { emit(record) { emitted.push(record); } },
  });
  ops.counter('players_connected', 2, { region: 'test', roomCode: 'PRIVATE' });
  ops.timing('network_latency_ms', 42, { transport: 'socketio' });
  ops.error('runtime_error', Object.assign(new Error('boom'), { code: 'E_TEST' }), { playerName: 'private' });
  assert.equal(emitted.length, 3);
  assert.equal(emitted[0].attributes.roomCode, undefined);
  assert.equal(emitted[2].attributes.playerName, undefined);
  assert.equal(emitted[2].attributes.errorCode, 'E_TEST');
  assert.ok(RECOMMENDED_OPERATIONAL_METRICS.includes('rooms_active'));
}

{
  const transitions = [];
  const emitted = [];
  let now = 2000;
  const adapter = createOnlineLiveOpsAdapter({
    gameId: 'online-adapter-test',
    releaseVersion: '1.0.0',
    now: () => ++now,
    sink: { emit(record) { emitted.push(record); } },
    onAvailabilityChange(next) { transitions.push(next.mode); },
  });
  assert.equal(adapter.availability().available, true);

  const health = adapter.applyHealthPayload({
    ok: true,
    enabled: true,
    maintenance: false,
    multiplayerEnabled: true,
    roomsStored: 4,
  });
  assert.equal(health.mode, 'normal');

  const maintenance = adapter.applyHttpError({
    action: 'create',
    status: 503,
    payload: { error: 'Game is temporarily under maintenance.', mode: 'maintenance', retryAfterSeconds: 60 },
  });
  assert.equal(maintenance.isLiveOpsBlock, true);
  assert.equal(adapter.availability().mode, 'maintenance');
  assert.equal(adapter.availability().state.retryAfterSeconds, 60);
  assert.deepEqual(transitions, ['maintenance']);

  const disabled = extractLiveOpsStateFromPayload(
    { error: 'Multiplayer is temporarily disabled.' },
    { httpStatus: 503, retryAfterHeader: '120' },
  );
  assert.equal(disabled.multiplayer.mode, 'multiplayer-disabled');
  assert.equal(disabled.state.retryAfterSeconds, 120);

  const fullyDisabled = extractLiveOpsStateFromPayload(
    { mode: 'disabled', enabled: false },
    { httpStatus: 503 },
  );
  assert.equal(fullyDisabled.game.mode, 'disabled');

  adapter.recordTiming('create', 37, { ok: false, status: 503 });
  adapter.recordReconnectAttempt('poll');
  adapter.recordReconnectSuccess(21, 'poll');
  adapter.recordReconnectFailure({ code: 'E_NET' }, 'poll');
  adapter.clearLiveOpsBlock();
  assert.equal(adapter.availability().mode, 'normal');
  assert.equal(emitted.some((r) => r.name === 'room_create_failed'), true);
  assert.equal(emitted.some((r) => r.name === 'request_duration_ms' && r.value === 37), true);
  assert.equal(emitted.some((r) => r.name === 'rooms_active' && r.value === 4), true);
  assert.equal(emitted.some((r) => r.name === 'reconnect_success'), true);
  assert.equal(emitted.some((r) => r.name === 'reconnect_failed'), true);
  assert.equal(adapter.snapshot().metricsCount, emitted.length);
}

console.log('shared game platform runtime tests passed');
