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
  newGame(): State;
  validate(input: unknown): State | null;
  score(state: State): number;
  mount(layer: HTMLElement, action: (input: unknown) => void): void;
  act(state: State, input: unknown): { state: State; event: GameAction } | null;
  render(state: State, active: boolean, settings: Readonly<EngineSettings>): void;
  focus?(): void;
  destroy(): void;
}
