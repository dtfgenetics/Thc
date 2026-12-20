export { Engine } from './core/Engine.js';
export type { EngineOptions } from './core/Engine.js';
export type { GameAdapter, GameAction, GameResult } from './core/GameAdapter.js';
export type { EngineState, EngineSettings } from './core/types.js';

export { GameLoop } from './core/GameLoop.js';
export type { FrameInfo, GameLoopHooks, GameLoopOptions, GameLoopFailureStage } from './core/GameLoop.js';

export { InputManager, VirtualJoystick } from './core/InputManager.js';
export type { InputManagerOptions, InputAction, InputEnvironment, AxisValue, MovementInput, VirtualJoystickConfig, GestureConfig, GestureEvent, GamepadBinding } from './core/InputManager.js';

export { PerformanceMonitor } from './core/PerformanceMonitor.js';
export type { PerformanceMonitorOptions, PerformanceSnapshot, FrameReport, QualityMode, EffectiveQuality } from './core/PerformanceMonitor.js';
export { detectCapabilities } from './core/CapabilityDetector.js';
export type { CapabilityEnvironment, DeviceCapabilities, RecommendedQuality } from './core/CapabilityDetector.js';

export { AudioManager } from './core/AudioManager.js';
export type { AudioContextLike, AudioContextConstructor, AudioEnvironment, AudioManagerOptions, AudioStats, PlayMusicOptions, PlaySfxOptions, CrossfadeOptions, StopMusicOptions } from './core/AudioManager.js';

export { AssetManager, AssetLoadError } from './core/AssetManager.js';
export type { AssetManagerOptions, AssetError, AssetResult, AssetStats, AssetKind, AssetErrorCode, AssetSpec, AssetEnvironment, ImageLike, ImageLoadOptions, AssetStatus, AssetProgress, ManifestLoadOptions, ManifestLoadResult, AssetFailure } from './core/AssetManager.js';
