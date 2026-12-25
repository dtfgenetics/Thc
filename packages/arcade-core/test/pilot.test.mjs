import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../dist/core/EventBus.js';
import { SaveStore } from '../dist/core/SaveStore.js';
import { PatternMatch } from '../dist/demo/PatternMatch.js';

function memory() {
  const data = new Map();
  return { getItem:key=>data.get(key)??null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) };
}
test('subscribers are isolated per engine and can be removed exactly once', () => {
  const a = new EventBus(), b = new EventBus();
  const calls = [];
  const off = a.on('game:change', value=>calls.push(value));
  b.emit('game:change','other');
  a.emit('game:change','first');
  off(); off(); a.emit('game:change','removed');
  assert.deepEqual(calls,['first']);
});
test('round-trip, wrong game, invalid payload, oversized file, refused write, and explicit delete', () => {
  const storage = memory(), game = new PatternMatch();
  const a = new SaveStore(game.id,()=>storage,game.validate.bind(game));
  a.write('1',{step:2,misses:1});
  const original = a.read('1');
  assert.equal(a.list().length,1);
  assert.deepEqual(original.data,{step:2,misses:1});
  const other = new SaveStore('other-game',()=>storage,game.validate.bind(game));
  assert.equal(other.read('1'),null);
  assert.throws(()=>other.import('1',JSON.stringify(original)),/compatible/);
  assert.throws(()=>a.import('1',JSON.stringify({...original,data:{step:6,misses:0}})),/invalid game data/);
  assert.throws(()=>a.import('1','x'.repeat(128*1024+1)),/too large/);
  assert.throws(()=>a.import('bad-slot',JSON.stringify(original)),/Unknown save slot/);
  assert.deepEqual(a.read('1'),original);
  const refused = new SaveStore(game.id,()=>({...storage,setItem(){ throw Error('quota'); }}),game.validate.bind(game));
  assert.throws(()=>refused.write('1',{step:0,misses:0}),/quota/);
  assert.deepEqual(a.read('1'),original);
  a.delete('1');
  assert.equal(a.read('1'),null);
});
test('corrupt slot does not hide other saves or silently erase existing bytes', () => {
  const storage = memory(), game = new PatternMatch(), key = 'thc-arcade-core:v1:'+game.id+':auto';
  const store = new SaveStore(game.id,()=>storage,game.validate.bind(game));
  storage.setItem(key,'not-json');
  store.write('2',{step:0,misses:0});
  assert.deepEqual(store.list().map(x=>x.slot),['2']);
  assert.equal(storage.getItem(key),'not-json');
});
test('deterministic pilot reaches one win and validates resumable state', () => {
  const game = new PatternMatch();
  let state = game.newGame(), outcome;
  assert.equal(game.act(state,'0'),null);
  state=game.act(state,0).state;
  assert.deepEqual(state,{step:0,misses:1});
  for (const input of [2,0,5,3,1,4]) { outcome=game.act(state,input); state=outcome.state; }
  assert.deepEqual(outcome.event.result,{outcome:'win',score:600,message:'All six found. Extra tries: 1.'});
  assert.equal(game.act(state,1),null);
});
