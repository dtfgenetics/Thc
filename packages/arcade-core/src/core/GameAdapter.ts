import type { AssetManager, AssetManagerOptions, AssetSpec, ManifestLoadResult } from './AssetManager.js';
import type { AudioManager, AudioManagerOptions } from './AudioManager.js';
import type { EngineSettings } from './types.js';
import type { InputManager, InputManagerOptions } from './InputManager.js';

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
  /** Optional shared input for a fixed-step adapter. Existing adapters need not opt in. */
  readonly inputOptions?: InputManagerOptions;
  /** Explicit opt-in: existing adapters may keep their own audio implementation. */
  readonly audioOptions?: AudioManagerOptions;
  /** Optional bounded per-instance asset loader; adapter controls readiness and decoding. */
  readonly assetOptions?: AssetManagerOptions;
  /** Optional startup manifest. Required failures prevent gameplay. */
  readonly assets?: readonly AssetSpec[];
  /** Receives caller-owned decoded results after manifest completes, before menu. */
  onAssetsLoaded?(result: ManifestLoadResult): void;
  /** Opt in to fixed simulation; null means no change. */
  fixedUpdate?(state: State, dtMs: number, input?: InputManager): { state: State; event: GameAction } | null;
  /** Optional interpolated rendering; regular render still handles lifecycle transitions. */
  renderFrame?(state: State, settings: Readonly<EngineSettings>, alpha: number): void;
  newGame(): State;
  validate(input: unknown): State | null;
  score(state: State): number;
  mount(layer: HTMLElement, action: (input: unknown) => void, input?: InputManager, audio?: AudioManager, assets?: AssetManager): void;
  act(state: State, input: unknown): { state: State; event: GameAction } | null;
  render(state: State, active: boolean, settings: Readonly<EngineSettings>): void;
  focus?(): void;
  destroy(): void;
}

