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


test('staged strike cue is a valid bounded original PCM wave', async () => {
  const {strikeCue}=await import('../dist/demo/CenterStrike.js');
  const bytes=strikeCue(660), view=new DataView(bytes);
  const str=(offset,n)=>String.fromCharCode(...new Uint8Array(bytes,offset,n));
  assert.equal(str(0,4),'RIFF');assert.equal(str(8,4),'WAVE');
  assert.equal(view.getUint32(4,true)+8,bytes.byteLength);
  assert.equal(view.getUint16(20,true),1);assert.equal(view.getUint16(22,true),1);
  assert.equal(view.getUint32(24,true),24000);assert.equal(view.getUint32(40,true),4800);
  assert.equal(view.getInt16(44,true),0);assert.equal(view.getInt16(bytes.byteLength-2,true),0);
  assert.ok(Array.from({length:2400},(_,i)=>Math.abs(view.getInt16(44+2*i,true))).every(v=>v<=3000));
  assert.notDeepEqual(new Uint8Array(strikeCue(220)),new Uint8Array(bytes));
});

test('shared input performs the same strike transition and consumes no extra pass',()=>{
  const game=new CenterStrike();
  const state={...game.newGame(),elapsed:500,previous:500};
  game.shown=500;
  const pressed={wasPressed:key=>key==='strike'};
  const hit=game.fixedUpdate(state,10,pressed);
  assert.equal(hit.state.streak,1);assert.equal(hit.state.elapsed,510);
  assert.equal(game.fixedUpdate(hit.state,10,pressed).state.streak,1);
  game.shown=1500;
  const idle=game.fixedUpdate(hit.state,10,{wasPressed:()=>false});
  assert.equal(idle.state.streak,1);
});

test('gamepad winning edge returns terminal result before another simulation step',()=>{
  const game=new CenterStrike();game.shown=4500;
  const state={elapsed:4500,previous:4490,streak:4,lastHitPass:3};
  const win=game.fixedUpdate(state,10,{wasPressed:()=>true});
  assert.equal(win.event.result.outcome,'win');assert.equal(win.state.elapsed,4500);
});

test('bundled staging cues match the original generated PCM and are optional manifest assets',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {strikeCue}=await import('../dist/demo/CenterStrike.js');
  const game=new CenterStrike('https://example.test/assets/');
  assert.equal(game.assets.length,2);
  for(const [key,hz] of [['hit',660],['miss',220]]){
    const spec=game.assets.find(a=>a.key===key);
    assert.equal(spec.kind,'audio');assert.equal(spec.optional,true);
    assert.equal(spec.url,'https://example.test/assets/'+key+'.wav');
    const bytes=await readFile(new URL('./assets/'+key+'.wav',import.meta.url));
    assert.deepEqual(bytes,Buffer.from(strikeCue(hz)));
  }
});
test('asset handoff passes bundled bytes to audio decoding and falls back if decode fails',async()=>{
  const game=new CenterStrike('https://example.test/assets/');
  const bytes=new ArrayBuffer(8);
  game.onAssetsLoaded({loaded:new Map([['hit',bytes]]),failed:[],cancelled:false,durationMs:1});
  const seen=[];
  const audio={hasBuffer:()=>false,decodeAudioData:async(key,b)=>{seen.push([key,b]);return seen.length===1?null:{};}};
  assert.equal(await game.decodeCue(audio,'hit',660),true);assert.equal(seen[0][1],bytes);
  assert.equal(seen[1][1].byteLength,4844);
});
