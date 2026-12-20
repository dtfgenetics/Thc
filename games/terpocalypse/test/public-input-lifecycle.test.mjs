import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

// Exercise the shipped scripts and their actual input listeners without a
// browser dependency or a writable gameplay/debug hook in the production game.
function gameHarness({lockRequest,coarse=false}={}) {
  class KeyboardEvent extends Event {
    constructor(type, options = {}) {
      super(type, options);
      this.code = options.code;
      this.key = options.key;
      this.repeat = options.repeat ?? false;
    }
  }
  class Element extends EventTarget {
    constructor(hold) {
      super();
      const classes = new Set();
      this.dataset = { hold };
      this.classList = {
        add: value => classes.add(value),
        remove: value => classes.delete(value),
        contains: value => classes.has(value),
      };
    }
    setAttribute() {}
    getContext() { return {}; }
  }
  const elements = new Map();
  const heldButtons = ['forward', 'back', 'left', 'right', 'turnLeft', 'turnRight'].map(name => new Element(name));
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    pointerLockElement:null,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    querySelectorAll(selector) {
      if (selector === '[data-hold]') return heldButtons;
      if (selector === '[data-hold].active') return heldButtons.filter(button => button.classList.contains('active'));
      return [];
    },
  });
  const window = new EventTarget();
  const canvas=document.getElementById("game");
  if(lockRequest)canvas.requestPointerLock=lockRequest;
  let reloads=0;
  const context = vm.createContext({
    document, window, Event, KeyboardEvent,
    addEventListener: window.addEventListener.bind(window),
    innerWidth: 1000, innerHeight: 700,
    performance: { now: () => 2000 },
    matchMedia: () => ({ matches: coarse }),
    setTimeout: () => 1, clearTimeout() {}, requestAnimationFrame() {},
    location: { reload() { reloads++ } },
    localStorage: { getItem: () => null, setItem() {} },
  });
  const data = fs.readFileSync('site/public-route-patch/games/terpocalypse/game-data.js', 'utf8').replaceAll('export const ', 'const ');
  const main = fs.readFileSync('site/public-route-patch/games/terpocalypse/main.js', 'utf8').replace(/^import[^\n]+\n/, '');
  vm.runInContext(`${data}\n${main}`, context);
  vm.runInContext(fs.readFileSync('site/public-route-patch/games/terpocalypse/visibility-pause-v1.js', 'utf8'), context);
  return {
    lock(value){document.pointerLockElement=value?canvas:null;document.dispatchEvent(new Event("pointerlockchange"))},
    clickCanvas(button=0){canvas.dispatchEvent(Object.assign(new Event("mousedown"),{button}))},
    fire(){document.getElementById("touchFire").dispatchEvent(new Event("pointerdown",{cancelable:true}))},
    reloads:()=>reloads,
    toast:()=>document.getElementById("toast").textContent,
    read: expression => vm.runInContext(expression, context),
    start: () => document.getElementById('startButton').dispatchEvent(new Event('click')),
    key: code => window.dispatchEvent(new KeyboardEvent('keydown', { code })),
    hide() { document.hidden = true; document.dispatchEvent(new Event('visibilitychange')); },
    show() { document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); },
    blur: () => window.dispatchEvent(new Event('blur')),
    touchForward: () => heldButtons[0].dispatchEvent(new Event('pointerdown', { cancelable: true })),
    forwardActive: () => heldButtons[0].classList.contains('active'),
  };
}

test('hiding a manually paused game never resumes it', () => {
  const game = gameHarness();
  game.start();
  game.key('Escape');
  assert.equal(game.read('mode'), 'paused');
  game.hide();
  assert.equal(game.read('mode'), 'paused');
  game.hide();
  assert.equal(game.read('mode'), 'paused', 'repeated interruptions must be idempotent');
  game.show();
  assert.equal(game.read('mode'), 'paused', 'returning to a tab requires an explicit resume');
});

test('hiding running gameplay pauses and releases held keyboard and touch controls', () => {
  const game = gameHarness();
  game.start();
  game.key('KeyW');
  game.key('Space');
  game.touchForward();
  assert.equal(game.read('keysDown.size'), 2);
  assert.equal(game.read('touchState.size'), 1);
  assert.equal(game.forwardActive(), true);
  game.hide();
  assert.equal(game.read('mode'), 'paused');
  assert.equal(game.read('keysDown.size'), 0);
  assert.equal(game.read('touchState.size'), 0);
  assert.equal(game.forwardActive(), false);
});

test('window focus loss pauses and clears controls even while the tab remains visible', () => {
  const game = gameHarness();
  game.start();
  game.key('KeyW');
  game.key('Space');
  game.touchForward();
  game.blur();
  assert.equal(game.read('mode'), 'paused');
  assert.equal(game.read('keysDown.size'), 0);
  assert.equal(game.read('touchState.size'), 0);
  game.blur();
  assert.equal(game.read('mode'), 'paused');
});

test('interrupting the title screen never starts gameplay', () => {
  const game = gameHarness();
  game.hide();
  game.blur();
  game.show();
  assert.equal(game.read('mode'), 'menu');
});

test('player resume still works through the existing Escape control', () => {
  const game = gameHarness();
  game.start();
  game.hide();
  game.show();
  game.key('Escape');
  assert.equal(game.read('mode'), 'running');
});

test('blocked pointer lock keeps keyboard aiming available without throwing', async () => {
  const game=gameHarness({lockRequest:()=>Promise.reject(new Error('Pointer lock denied'))});
  game.start();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(game.read('mode'),'running');
  assert.match(game.toast(),/arrow keys/i);
});

test('synchronous pointer-lock denial is handled',()=>{
  const game=gameHarness({lockRequest:()=>{throw new Error('Denied')}});
  game.start();
  assert.match(game.toast(),/arrow keys/i);
});

test('losing acquired pointer lock pauses and releases held controls',()=>{
  const game=gameHarness();
  game.start();
  game.lock(true);
  game.key('KeyW');
  game.touchForward();
  game.lock(false);
  assert.equal(game.read('mode'),'paused');
  assert.equal(game.read('keysDown.size'),0);
  assert.equal(game.read('touchState.size'),0);
  assert.equal(game.forwardActive(),false);
  game.lock(false);
  assert.equal(game.read('mode'),'paused');
});

test('resume click does not fire and right click cannot fire',()=>{
  const game=gameHarness();
  game.start();
  game.key('Escape');
  game.clickCanvas(2);
  assert.equal(game.read('mode'),'paused');
  game.clickCanvas();
  assert.equal(game.read('mode'),'running');
  assert.equal(game.read('player.lastShot'),0);
  game.clickCanvas(2);
  assert.equal(game.read('player.lastShot'),0);
});

test('canvas click and touch fire can restart the terminal run',()=>{
  const desktop=gameHarness();
  desktop.start();
  desktop.read('applyDamage(1000)');
  desktop.clickCanvas();
  assert.equal(desktop.reloads(),1);
  const mobile=gameHarness({coarse:true});
  mobile.start();
  mobile.read('applyDamage(1000)');
  mobile.fire();
  assert.equal(mobile.reloads(),1);
});
