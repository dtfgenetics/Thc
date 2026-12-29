import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
const sourcePath = process.env.CHESS_CHECKERS_TEST_SOURCE || new URL('../site/public-route-patch/games/chess-checkers/chess-checkers.js',import.meta.url);
const source = readFileSync(sourcePath,'utf8');
const E = createRequire(import.meta.url)('../site/public-route-patch/games/chess-checkers/chess-checkers.js');
class Element {
  constructor(){this.children=[];this.dataset={};this.attrs={};this.listeners={};this.classList={add(){}};this.hidden=false;this.value='';}
  appendChild(child){this.children.push(child);return child;}
  replaceChildren(){this.children=[];}
  setAttribute(key,value){this.attrs[key]=value;}
  addEventListener(key,fn){this.listeners[key]=fn;}
  querySelectorAll(){return this.children;}
  querySelector(){return this.children[0];}
  focus(){}
  fire(type){this.listeners[type]?.({target:this});this['on'+type]?.({target:this});}
}
function mount(raw=null){
 const ids=Object.fromEntries(['board','status','captured','moves','mode','level','new','undo','flip','draw','resign','promo'].map(id=>[id,new Element()]));
 const tabs=['chess','checkers'].map(game=>Object.assign(new Element(),{dataset:{game}}));
 ids.promo.children=['q','r','b','n'].map(promo=>Object.assign(new Element(),{dataset:{promo}}));
 let saved=raw,ready,next=0;
 const jobs=new Map(),history=new Map();
 const doc={getElementById:id=>ids[id],createElement:()=>new Element(),querySelectorAll:()=>tabs,addEventListener:(event,fn)=>{if(event==='DOMContentLoaded')ready=fn;}};
 const ctx={document:doc,localStorage:{getItem:()=>saved,setItem:(_,value)=>{saved=value;}},setTimeout:fn=>{const id=++next;jobs.set(id,fn);history.set(id,fn);return id;},clearTimeout:id=>jobs.delete(id)};
 ctx.window=ctx;runInNewContext(source,ctx);ready();
 const square=coord=>{const el=ids.board.children.find(b=>b.attrs['aria-label']?.startsWith(coord+' '));assert.ok(el,'square '+coord);el.fire('click');};
 return {ids,tab:game=>tabs.find(b=>b.dataset.game===game).fire('click'),square,move:(a,b)=>{square(a);square(b);},
  mode:value=>{ids.mode.value=value;ids.mode.fire('change');},level:value=>{ids.level.value=String(value);ids.level.fire('change');},
  save:()=>JSON.parse(saved),raw:()=>saved,queued:()=>Array.from(jobs.keys()),flush:id=>{const fn=jobs.get(id);jobs.delete(id);fn?.();},forceStale:id=>history.get(id)?.()};
}
const empty=()=>Array.from({length:8},()=>Array(8).fill(null));
const chainFixture=(mode='2p')=>{
 const chess=E.chessStart();chess.reps[E.posKey(chess)]=1;
 const checkers=E.checkersStart();checkers.board=empty();
 for(const [r,c,s] of [[5,0,'w'],[5,6,'w'],[4,1,'b'],[2,3,'b'],[4,5,'b']])checkers.board[r][c]={s,king:false};
 return JSON.stringify({game:'checkers',mode,level:1,chess,checkers,over:null});
};
const run=(name,fn)=>{if(process.env.CHESS_CHECKERS_TEST_CASE&&!name.includes(process.env.CHESS_CHECKERS_TEST_CASE))return;fn();console.log('PASS '+name);};
run('restart invalidates queued computer move even if callback fires',()=>{
 const ui=mount();ui.level(1);ui.move('e2','e4');const [timer]=ui.queued();assert.ok(timer);
 ui.ids.new.fire('click');ui.forceStale(timer);assert.equal(ui.save().chess.history.length,0);assert.equal(ui.save().chess.turn,'w');
});
run('undo never restores previous match after reset',()=>{
 const ui=mount();ui.mode('2p');ui.move('e2','e4');ui.move('e7','e5');ui.ids.new.fire('click');ui.ids.undo.fire('click');assert.equal(ui.save().chess.history.length,0);assert.equal(ui.save().chess.turn,'w');
});
run('reload enforces same-piece mandatory continuation',()=>{
 const ui=mount(chainFixture());ui.move('a3','c5');
 const resumed=mount(ui.raw());resumed.move('g3','e5');assert.equal(resumed.save().checkers.history.length,1);
 assert.deepEqual(ui.save().checkersChain,[3,2]);assert.match(resumed.ids.status.textContent,/jump again/);
 resumed.square('e7');assert.equal(resumed.save().checkers.history.length,2);assert.equal(resumed.save().checkers.turn,'b');
});
run('switching tabs preserves independent board, chain and completed result',()=>{
 const ui=mount(chainFixture());ui.move('a3','c5');ui.tab('chess');ui.ids.resign.fire('click');ui.tab('checkers');
 assert.deepEqual(ui.save().checkersChain,[3,2]);assert.match(ui.ids.status.textContent,/jump again/);
 ui.square('e7');ui.tab('chess');assert.match(ui.ids.status.textContent,/resigns/);
});
run('late computer callback cannot mutate another tab or resigned match',()=>{
 const ui=mount();ui.level(1);ui.move('e2','e4');const [first]=ui.queued();ui.tab('checkers');ui.forceStale(first);assert.equal(ui.save().checkers.history.length,0);
 ui.tab('chess');const [next]=ui.queued();assert.ok(next);ui.ids.resign.fire('click');ui.forceStale(next);assert.equal(ui.save().chess.history.length,1);assert.match(ui.ids.status.textContent,/resigns/);
});
run('computer continuation resumes after reload and cancels after new game',()=>{
 const ui=mount(chainFixture('ai-b'));const [first]=ui.queued();ui.flush(first);assert.ok(ui.save().checkersChain);const [next]=ui.queued();assert.ok(next);
 const resumed=mount(ui.raw());const [jump]=resumed.queued();assert.ok(jump);resumed.flush(jump);assert.equal(resumed.save().checkersChain,null);assert.equal(resumed.save().checkers.turn,'b');
 ui.ids.new.fire('click');ui.forceStale(next);assert.equal(ui.save().checkers.history.length,0);
});
run('legacy in-progress capture migrates to version 2 with continuation',()=>{
 const ui=mount(chainFixture());ui.move('a3','c5');const data=ui.save();delete data.version;delete data.checkersChain;data.over=null;
 const resumed=mount(JSON.stringify(data));assert.deepEqual(resumed.save().checkersChain,[3,2]);assert.match(resumed.ids.status.textContent,/jump again/);
});
run('save parser rejects injected piece or repetition keys and reconstructs known data',()=>{
 const normal=JSON.parse(chainFixture());normal.chess.board[6][0].s='__proto__';
 assert.throws(()=>E.parseBoardSave(JSON.stringify(normal)),/invalid piece side/);
 const bad=JSON.parse(chainFixture());Object.defineProperty(bad.chess.reps,'__proto__',{value:1,enumerable:true});
 assert.throws(()=>E.parseBoardSave(JSON.stringify(bad)),/invalid repetition/);
 const clean=JSON.parse(chainFixture());clean.chess.board[6][0].secret='discard';clean.unrelated='discard';
 const result=E.parseBoardSave(JSON.stringify(clean));assert.deepEqual(result.chess.board[6][0],{t:'p',s:'w'});assert.equal(result.unrelated,undefined);
 const ui=mount(chainFixture());ui.move('a3','c5');const modified=ui.save();modified.checkersChain=[5,6];
 assert.throws(()=>E.parseBoardSave(JSON.stringify(modified)),/invalid jump continuation/);
});
