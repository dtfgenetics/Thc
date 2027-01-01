import type { AssetSpec, ManifestLoadResult } from '../core/AssetManager.js';
import type { GameAdapter, GameAction } from '../core/GameAdapter.js';
import type { EngineSettings } from '../core/types.js';

interface Pair { id: string; term: string; clue: string; note: string }
export interface MatchDeck { id: string; title: string; description: string; pairs: Pair[] }
export interface MatchState {
  deck: string; order: number[]; open: number[]; matched: number[];
  moves: number; streak: number; bestStreak: number; elapsed: number;
  mismatchMs: number; lastPair: number | null; restartMs: number;
}
const integer = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const time = (ms: number) => { const s = Math.floor(ms / 1000); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
export function readMatchDecks(value: unknown): MatchDeck[] {
  if (!record(value) || value.schemaVersion !== 1 || !Array.isArray(value.decks) || !value.decks.length || value.decks.length > 32) throw new Error('Invalid deck manifest');
  const ids = new Set<string>();
  return value.decks.map((d: unknown) => {
    if (!record(d) || !str(d.id) || ids.has(d.id) || !str(d.title) || !str(d.description) || !Array.isArray(d.pairs) || d.pairs.length !== 8) throw new Error('Invalid deck');
    ids.add(d.id);
    const pairIds = new Set<string>();
    const pairs = d.pairs.map((p: unknown) => {
      if (!record(p) || !str(p.id) || pairIds.has(p.id) || !str(p.term) || !str(p.clue) || !str(p.note)) throw new Error('Invalid pair');
      pairIds.add(p.id); return {id:p.id,term:p.term,clue:p.clue,note:p.note};
    });
    return {id:d.id,title:d.title,description:d.description,pairs};
  });
}
const pairOf = (card: number) => Math.floor(card/2);
const indices = (x: unknown, limit: number, max: number): x is number[] =>
  Array.isArray(x) && x.length <= max && x.every(n => integer(n,limit)) && new Set(x).size === x.length;
const bounded = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
type Change = {state: MatchState; event: GameAction};
export class StrainMatch implements GameAdapter<MatchState> {
  readonly id = 'strain-match-arcade-pilot';
  readonly title = 'Strain Match';
  readonly instructions = 'Flip two cards to match each term with its clue. Match all eight pairs. Tap cards or use Tab and Enter. Escape pauses the round.';
  readonly assets: readonly AssetSpec[];
  private decks: MatchDeck[] = [];
  private wrapper: HTMLElement | null = null;
  private picker: HTMLSelectElement | null = null;
  private stats: HTMLElement | null = null;
  private note: HTMLElement | null = null;
  private desc: HTMLElement | null = null;
  private restart: HTMLButtonElement | null = null;
  private cards: HTMLButtonElement[] = [];
  private events: AbortController | null = null;
  private rendered = '';
  constructor(url: string, private readonly random: () => number = Math.random) {
    this.assets = [{key:'decks',kind:'json',url,retries:1,timeoutMs:10000}];
  }
  onAssetsLoaded(result: ManifestLoadResult): void { this.decks = readMatchDecks(result.loaded.get('decks')); }
  private deck(id: string) { return this.decks.find(d => d.id === id); }
  private round(id: string): MatchState {
    const order = Array.from({length:16},(_,i)=>i);
    for (let i=order.length-1;i>0;i--) {
      const draw = this.random();
      if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new Error('Invalid random draw');
      const j=Math.floor(draw*(i+1)); [order[i],order[j]]=[order[j],order[i]];
    }
    return {deck:id,order,open:[],matched:[],moves:0,streak:0,bestStreak:0,elapsed:0,mismatchMs:0,lastPair:null,restartMs:0};
  }
  newGame(): MatchState {
    if (!this.decks[0]) throw new Error('Decks not loaded');
    return this.round(this.decks[0].id);
  }
  validate(value: unknown): MatchState | null {
    if (!record(value)) return null;
    const {deck,order,open,matched,moves,streak,bestStreak,elapsed,mismatchMs,lastPair,restartMs}=value;
    if (!str(deck) || !this.deck(deck) || !indices(order,15,16) || order.length!==16 ||
        !indices(open,15,2) || !indices(matched,7,7) || !integer(moves) || moves<matched.length ||
        !integer(streak,matched.length) || !integer(bestStreak,matched.length) || bestStreak<streak ||
        !bounded(elapsed,Number.MAX_SAFE_INTEGER) || !bounded(mismatchMs,650) || !bounded(restartMs,3500) ||
        !(lastPair===null || (integer(lastPair,7) && matched.includes(lastPair))) ||
        (matched.length>0 && lastPair===null) || (matched.length===0 && lastPair!==null) ||
        open.some(i=>matched.includes(pairOf(order[i]))) ||
        ((open.length===2)!==(mismatchMs>0)) ||
        (open.length===2 && (pairOf(order[open[0]])===pairOf(order[open[1]]) || moves<=matched.length || streak!==0)) ||
        (moves===matched.length && streak!==matched.length) ||
        (matched.length>0 && bestStreak===0)) return null;
    return {deck,order:[...order],open:[...open],matched:[...matched],moves,streak,bestStreak,elapsed,mismatchMs,lastPair,restartMs};
  }
  score(state: MatchState) { return state.matched.length; }
  private change(state: MatchState): Change {
    return {state,event:{score:this.score(state),...(state.matched.length===8?{result:{outcome:'win' as const,score:8,message:`Solved all 8 pairs in ${state.moves} moves · ${time(state.elapsed)} · Best streak ${state.bestStreak}.`}}:{})}};
  }
  act(state: MatchState, input: unknown): Change | null {
    if (state.matched.length===8 || !record(input)) return null;
    if (input.type==='deck' && str(input.id) && input.id!==state.deck && this.deck(input.id)) return this.change(this.round(input.id));
    if (input.type==='restart') {
      if ((state.moves || state.open.length) && state.restartMs===0) return this.change({...state,restartMs:3500});
      return this.change(this.round(state.deck));
    }
    if(input.type!=='card' || !integer(input.index,15) || state.mismatchMs>0 || state.open.includes(input.index)) return null;
    const pair=pairOf(state.order[input.index]);
    if(state.matched.includes(pair)) return null;
    if(!state.open.length) return this.change({...state,open:[input.index],restartMs:0});
    const moves=Math.min(Number.MAX_SAFE_INTEGER,state.moves+1);
    if(pair===pairOf(state.order[state.open[0]])) {
      const streak=state.streak+1;
      return this.change({...state,open:[],matched:[...state.matched,pair],moves,streak,bestStreak:Math.max(streak,state.bestStreak),lastPair:pair,restartMs:0});
    }
    return this.change({...state,open:[state.open[0],input.index],moves,streak:0,mismatchMs:650,restartMs:0});
  }
  fixedUpdate(state: MatchState, dt: number): Change | null {
    if (!Number.isFinite(dt) || dt<=0 || state.matched.length===8 || (!state.moves && !state.open.length && !state.restartMs)) return null;
    const mismatchMs=Math.max(0,state.mismatchMs-dt);
    return this.change({...state,elapsed:Math.min(Number.MAX_SAFE_INTEGER,state.elapsed+dt),mismatchMs,
      open:state.mismatchMs>0 && mismatchMs<=1e-8?[]:state.open,
      ...(mismatchMs<=1e-8?{mismatchMs:0}:{}),restartMs:Math.max(0,state.restartMs-dt)});
  }
  mount(layer: HTMLElement, action: (input: unknown)=>void): void {
    if(this.wrapper) throw new Error('Already mounted');
    const events=new AbortController(); this.events=events;
    const w=document.createElement('section'); this.wrapper=w; w.className='strain-pilot'; w.setAttribute('aria-label','Strain Match board');
    const css=document.createElement('style');css.textContent=`
      .strain-pilot{position:absolute;inset:4rem 0 0;overflow:auto;overscroll-behavior:contain;max-width:54rem;margin:auto;padding:.65rem 1rem;color:#f2fff6;display:flex;flex-direction:column;gap:.55rem}
      .strain-pilot p{margin:0}.strain-controls{display:flex;flex-wrap:wrap;gap:.5rem}.strain-controls select{flex:1;min-width:8rem;color:#f2fff6;background:#142d20;border:1px solid #8dffb0;border-radius:.5rem;padding:.4rem;font:inherit}
      .strain-board{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.45rem}.strain-board button{white-space:normal;overflow-wrap:anywhere;min-width:0;min-height:calc(5rem * var(--thc-ac-control-scale,1));padding:.35rem;font:600 calc(.9rem * var(--thc-ac-control-scale,1)) system-ui;background:#153a26;color:#f5fff5;border:1px solid #639e75;border-radius:.5rem}
      .strain-board button[data-state="open"]{background:#e5f5e8;color:#092519}.strain-board button[data-state="matched"]{background:#a7efb7;color:#092519;border:2px solid #fff}.strain-board button:focus-visible{outline:3px solid #ffd47a;outline-offset:2px}.strain-board button:disabled{opacity:1}
      @media(max-width:440px){.strain-board{grid-template-columns:repeat(2,minmax(0,1fr))}.strain-board button{min-height:calc(3.75rem * var(--thc-ac-control-scale,1))}}
    `;
    const controls=document.createElement('div');controls.className='strain-controls';
    this.picker=document.createElement('select');this.picker.setAttribute('aria-label','Choose a deck');this.picker.addEventListener('change',()=>action({type:'deck',id:this.picker?.value}),{signal:events.signal});
    this.restart=document.createElement('button'); this.restart.type='button';this.restart.className='thc-ac-button thc-ac-button-secondary';this.restart.addEventListener('click',()=>action({type:'restart'}),{signal:events.signal});
    controls.append(this.picker,this.restart);
    this.stats=document.createElement('p'); this.desc=document.createElement('p');this.note=document.createElement('p');this.note.setAttribute('role','status');
    const board=document.createElement('div');board.className='strain-board';
    this.cards=Array.from({length:16},(_,index)=>{
      const b=document.createElement('button');b.type='button';b.disabled=true;b.addEventListener('click',()=>action({type:'card',index}),{signal:events.signal});board.append(b);return b;
    });
    w.append(css,controls,this.desc,this.stats,board,this.note);layer.append(w);
  }
  render(state: MatchState, active: boolean, _settings: Readonly<EngineSettings>): void {
    const deck=this.deck(state.deck);if(!deck || !this.picker || !this.restart || !this.stats || !this.note || !this.desc)return;
    if(!this.picker.options.length) for(const d of this.decks){const o=document.createElement('option');o.value=d.id;o.textContent=d.title;this.picker.add(o);}
    const stats=`Moves ${state.moves} · Time ${time(state.elapsed)} · Pairs ${state.matched.length}/8 · Streak ${state.streak}`;
    if(this.stats.textContent!==stats)this.stats.textContent=stats;
    const signature=JSON.stringify([state.deck,state.order,state.open,state.matched,state.lastPair,state.streak,state.restartMs>0,active]);
    if(this.rendered===signature)return; this.rendered=signature;
    this.picker.value=state.deck;this.picker.disabled=!active; this.restart.disabled=!active;this.restart.textContent=state.restartMs>0?'Confirm restart':'Shuffle & restart';
    this.desc.textContent=deck.description;
    this.note.textContent=state.lastPair===null?'Solve a pair to reveal a learning note.':deck.pairs[state.lastPair].note;
    for(let i=0;i<this.cards.length;i++){
      const b=this.cards[i], card=state.order[i], pair=deck.pairs[pairOf(card)], matched=state.matched.includes(pairOf(card)), open=state.open.includes(i);
      const label=card%2===0?pair.term:pair.clue;
      b.textContent=matched||open?label:`Card ${i+1}`;
      b.dataset.state=matched?'matched':open?'open':'hidden';
      b.setAttribute('aria-label',matched?`Matched: ${label}`:open?`Revealed: ${label}`:`Hidden card ${i+1} of 16`);
      b.setAttribute('aria-pressed',String(matched||open));
      b.disabled=!active||matched||open||state.mismatchMs>0;
    }
  }
  focus(){this.picker?.focus({preventScroll:true});}
  destroy(){this.events?.abort();this.events=null;this.wrapper?.remove();this.wrapper=null;this.cards=[];this.picker=null;this.stats=null;this.desc=null;this.note=null;this.restart=null;this.rendered='';this.decks=[];}
}
