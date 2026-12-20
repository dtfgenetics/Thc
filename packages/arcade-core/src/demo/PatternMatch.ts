import type { GameAction, GameAdapter } from '../core/GameAdapter.js';
import type { EngineSettings } from '../core/types.js';

const tiles = ['Leaf', 'Sun', 'Rain', 'Root', 'Seed', 'Cloud'] as const;
const sequence = [2, 0, 5, 3, 1, 4] as const;
export interface PatternState { step: number; misses: number }

export class PatternMatch implements GameAdapter<PatternState> {
  readonly id = 'pattern-match-pilot';
  readonly title = 'Pattern Match';
  readonly subtitle = 'THC Arcade Core • playable pilot';
  readonly instructions = 'Select the tile named on the board. Find all six in order. Incorrect choices do not erase progress. Use Tab and Enter or tap a tile. Press Escape to pause.';
  private wrapper: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private buttons: HTMLButtonElement[] = [];
  private events: AbortController | null = null;
  newGame(): PatternState { return { step: 0, misses: 0 }; }
  validate(input: unknown): PatternState | null {
    if (!input || typeof input !== 'object') return null;
    const { step, misses } = input as Partial<PatternState>;
    if (typeof step !== 'number' || typeof misses !== 'number' ||
        !Number.isInteger(step) || step < 0 || step >= sequence.length ||
        !Number.isSafeInteger(misses) || misses < 0 || misses > 9999) return null;
    return { step, misses };
  }
  score(state: PatternState) { return state.step * 100; }
  mount(layer: HTMLElement, action: (input: unknown) => void): void {
    if (this.wrapper) throw new Error('This adapter is already mounted.');
    const events = new AbortController();
    this.events = events;
    const wrapper = document.createElement('section');
    wrapper.className = 'thc-pilot';
    wrapper.setAttribute('aria-label','Pattern Match board');
    const style = document.createElement('style');
    style.textContent = `
      .thc-pilot { position:absolute; inset:12% 0 0; display:flex; flex-direction:column; justify-content:center;
        gap:1rem; max-width:34rem; padding:1rem; margin:auto; color:#e8fff1; }
      .thc-pilot p { font-size:clamp(1.12rem,3vw,1.5rem); margin:0; }
      .thc-pilot-tiles { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.65rem; }
      .thc-pilot .thc-ac-button { min-height:3em; min-width:0; font-size:calc(1rem * var(--thc-ac-control-scale,1)); }
      @media (max-width:28rem) { .thc-pilot-tiles { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    `;
    this.status = document.createElement('p');
    this.status.setAttribute('aria-live','polite');
    this.status.setAttribute('aria-atomic','true');
    const grid = document.createElement('div');
    grid.className = 'thc-pilot-tiles';
    this.buttons = tiles.map((name,index) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = name;
      button.className = 'thc-ac-button thc-ac-button-secondary';
      button.disabled = true;
      button.addEventListener('click', () => action(index), { signal: events.signal });
      grid.append(button); return button;
    });
    wrapper.append(style,this.status,grid);
    layer.append(wrapper); this.wrapper = wrapper;
  }
  act(state: PatternState, input: unknown): { state: PatternState; event: GameAction } | null {
    if (!this.validate(state) || typeof input !== 'number' || !Number.isInteger(input) || input < 0 || input >= tiles.length) return null;
    const next = input === sequence[state.step]
      ? { ...state, step: state.step + 1 }
      : { ...state, misses: Math.min(9999,state.misses+1) };
    return { state: next, event: {
      score: this.score(next),
      ...(next.step === sequence.length ? { result: {
        outcome: 'win' as const, score: this.score(next),
        message: `All six found. Extra tries: ${next.misses}.`
      } } : {})
    } };
  }
  render(state: PatternState, active: boolean, _settings: Readonly<EngineSettings>): void {
    if (this.status) this.status.textContent = state.step === sequence.length ? 'All six tiles found.'
      : `Find ${tiles[sequence[state.step]]}. ${state.step} of six found. Extra tries: ${state.misses}.`;
    for (const button of this.buttons) button.disabled = !active;
  }
  focus(): void { this.buttons.find(button => !button.disabled)?.focus({ preventScroll: true }); }
  destroy(): void { this.events?.abort(); this.events = null; this.wrapper?.remove(); this.wrapper = null; this.status = null; this.buttons = []; }
}
