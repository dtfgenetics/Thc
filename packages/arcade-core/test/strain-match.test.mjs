import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {StrainMatch,readMatchDecks} from '../dist/demo/StrainMatch.js';
const data=JSON.parse(readFileSync(process.env.STRAIN_MATCH_DATA || new URL('../../../games/strain-match/data/decks.json',import.meta.url),'utf8'));
const build=()=>{const a=new StrainMatch('/decks.json',()=>0.999);a.onAssetsLoaded({loaded:new Map([['decks',data]]),failed:[],cancelled:false,durationMs:0});return a};
const flip=(a,s,index)=>a.act(s,{type:'card',index});
test('canonical four decks and 32 distinct pairs validate',()=>{
  const decks=readMatchDecks(data); assert.equal(decks.length,4);assert.equal(decks.flatMap(d=>d.pairs).length,32);
  assert.throws(()=>readMatchDecks({schemaVersion:1,decks:[data.decks[0],data.decks[0]]}));
  assert.throws(()=>readMatchDecks({schemaVersion:1,decks:[{...data.decks[0],pairs:[]}]}));
});
test('required manifest must load before new round',()=>{
  const a=new StrainMatch('/decks.json');assert.equal(a.assets[0].kind,'json');assert.throws(()=>a.newGame());assert.throws(()=>a.onAssetsLoaded({loaded:new Map()})); 
});
test('one reveal starts clock and matching counts exactly one move',()=>{
  const a=build();let s=a.newGame();assert.equal(a.fixedUpdate(s,100),null);
  s=flip(a,s,0).state;assert.equal(flip(a,s,0),null);
  s=a.fixedUpdate(s,200).state;s=flip(a,s,1).state;
  assert.equal(s.elapsed,200);assert.equal(s.moves,1);assert.equal(s.streak,1);assert.equal(s.lastPair,0);assert.equal(flip(a,s,0),null);
  assert.deepEqual(a.validate(s),s);
});
test('mismatch locks board for 650 simulation milliseconds, then hides both',()=>{
  const a=build();let s=flip(a,a.newGame(),0).state;s=flip(a,s,2).state;
  assert.equal(s.moves,1);assert.equal(s.mismatchMs,650);assert.equal(flip(a,s,1),null);
  s=a.fixedUpdate(s,649).state;assert.equal(s.open.length,2);
  s=a.fixedUpdate(s,1).state;assert.deepEqual(s.open,[]);assert.equal(s.mismatchMs,0);assert.deepEqual(a.validate(s),s);
});
test('all eight pairs win; completed state cannot be reloaded as an active run',()=>{
  const a=build();let s=a.newGame(),result;
  for(let i=0;i<16;i+=2){s=flip(a,s,i).state;const next=flip(a,s,i+1);s=next.state;result=next.event.result}
  assert.equal(result.outcome,'win');assert.equal(result.score,8);assert.equal(s.moves,8);assert.equal(s.bestStreak,8);assert.equal(a.validate(s),null);assert.equal(a.fixedUpdate(s,1),null);
});
test('deck change resets round and restart requires confirmation after play',()=>{
  const a=build();let s=flip(a,a.newGame(),0).state;s=a.act(s,{type:'restart'}).state;assert.equal(s.restartMs,3500);assert.equal(s.open.length,1);
  s=a.act(s,{type:'restart'}).state;assert.deepEqual(s.open,[]);
  s=a.act(s,{type:'deck',id:'tools'}).state;assert.equal(s.deck,'tools');assert.equal(s.elapsed,0);
  assert.equal(a.act(s,{type:'deck',id:'unknown'}),null);
});
test('validation rejects impossible or malformed save data and clones accepted arrays',()=>{
  const a=build(),s=a.newGame();assert.equal(a.validate({...s,order:Array(16).fill(0)}),null);
  assert.equal(a.validate({...s,open:[0,1],mismatchMs:650,moves:1}),null);
  assert.equal(a.validate({...s,matched:[0],moves:0}),null);
  assert.equal(a.validate({...s,elapsed:Infinity}),null);
  const valid=a.validate(s);valid.order.reverse();assert.notDeepEqual(s.order,valid.order);
});
test('fixed updates expire restart confirmation without losing progress',()=>{
  const a=build();let s=flip(a,a.newGame(),0).state;s=a.act(s,{type:'restart'}).state;s=a.fixedUpdate(s,3500).state;
  assert.equal(s.restartMs,0);assert.equal(s.open.length,1);assert.equal(s.elapsed,3500);
});
