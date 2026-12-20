export type EngineState = 'loading' | 'menu' | 'playing' | 'paused' | 'results' | 'error' | 'destroyed';
export type Quality = 'auto' | 'low' | 'medium' | 'high';
export interface EngineSettings {
  masterVolume: number;
  muted: boolean;
  quality: Quality;
  reducedMotion: boolean;
  handedness: 'left' | 'right';
  controlScale: number;
}
export const defaultSettings: Readonly<EngineSettings> = Object.freeze({
  masterVolume: 0.75, muted: false, quality: 'auto', reducedMotion: false, handedness: 'right', controlScale: 1
});
export interface SaveResult { ok: boolean; error?: string }
