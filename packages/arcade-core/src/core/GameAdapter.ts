import type { EngineSettings } from './types.js';

export interface GameResult {
  outcome: 'win' | 'lose' | 'draw';
  score?: number;
  message?: string;
}
export interface GameAction {
  score: number;
  result?: GameResult;
}
export interface GameAdapter<State> {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly instructions: string;
  readonly capabilities?: { audio?: boolean; handedness?: boolean };
  /** Opt in to fixed simulation; null means no change. */
  fixedUpdate?(state: State, dtMs: number): { state: State; event: GameAction } | null;
  /** Optional interpolated rendering; regular render still handles lifecycle transitions. */
  renderFrame?(state: State, settings: Readonly<EngineSettings>, alpha: number): void;
  newGame(): State;
  validate(input: unknown): State | null;
  score(state: State): number;
  mount(layer: HTMLElement, action: (input: unknown) => void): void;
  act(state: State, input: unknown): { state: State; event: GameAction } | null;
  render(state: State, active: boolean, settings: Readonly<EngineSettings>): void;
  focus?(): void;
  destroy(): void;
}
