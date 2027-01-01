# THC Arcade Core pilot

A standalone package for testing shared browser game infrastructure before adopting it in existing games. The supplied Arcade Core stylesheet and UI are preserved as the starting point; the truncated UI tail and compatible host, adapter, and save contracts are implemented here. The pilot is not a production route.

## Run locally

```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1
```

Open `http://127.0.0.1:8080/`. Pattern Match is a complete six-move starter game. Start it, select the named tiles, pause with Escape, save to Slot 1, reload, Continue, and play to the results screen. The demo has no external runtime dependencies, networking, account access, or shared browser globals.

`src/index.ts` exports `Engine` and the adapter contract. In a browser, construct an engine with a host element and a new adapter instance. Destroy it when the host is removed. Do not attach it to a host used by another shadow-root runtime.

## Boundaries and recovery

- Existing games, production routes, checkout, and data are unchanged.
- Saves are versioned and scoped by game identifier and fixed slot. An import must pass size, identity, timestamp, and adapter checks before committing. An unavailable store fails honestly without stopping play or replacing an existing save. The UI asks before replacing Slot 3 with an import.
- Pause gates input and is triggered when the page is hidden. Dialogs trap Tab, hide underlying controls from interaction, and restore focus inside the Shadow DOM. CSS honors reduced-motion settings; controls only appear when the adapter supports them.
- This package does not add a 3D renderer, multiplayer services, or automated production deployment. The next integration should be one existing licensed game on a separate staging route, with its own runtime, mobile input, save recovery, and release checks.

To replay the lifecycle regression in a browser after building, open
`http://127.0.0.1:8080/test/lifecycle.html`. The page reports PASS only if a
partial mount releases the game, separate hosts receive separate input,
leaving a game deactivates the board, and closing/reopening the same host
restores controls without bringing back detached listeners.

## Fixed-step timing foundation (next-stage integration)

`GameLoop` is exported for real-time adapters. The event-driven Pattern Match pilot intentionally does not start a continuous animation loop. Engine owns loop start, pause, replacement, result, and teardown for adapters that implement `fixedUpdate`.

- Call `start({ update, render, onError })` once when entering a real-time session. Simulation receives fixed milliseconds on every scheduler tick; the render cap does not gate simulation.
- Call `pause()` for user or visibility suspension, `resume()` only when the host's pause policy permits, and `stop()` before teardown or replacing a session. Pausing cancels RAF and resuming starts a fresh timing baseline. Counters reset on a new start.
- Handle `onError(error, stage)` in Engine by transitioning to its error state. The loop stops before reporting a failure. Do not create a competing game-owned RAF loop.
- Clamp excessive elapsed time and bound catch-up steps. `FrameInfo.droppedMs` reports discarded simulation time; `rawDeltaMs` and FPS represent actual render intervals, not clamped simulation time. These are scheduler metrics, not hardware benchmarks.
- The scheduler is injectable for deterministic testing. `npm test` runs the compiled package tests, including `test/game-loop.test.mjs`. For isolated source-mode verification with Node 24, run `ARCADE_CORE_SOURCE_TEST=1 node --test test/game-loop.test.mjs`.

Center Strike is a staged real-time adapter at `test/timing-pilot.html`. The canvas and native Strike button are separate, and a hit can count only once per sweep pass. No change to production visitor routes or existing games. An existing game still needs separate migration and acceptance.

### Session handoff safety

The engine retires the previous loop before new-game initialization, and guards
session-dependent UI writes against synchronous adapter callbacks that restart,
pause, or destroy it. A hidden document pauses instead of processing input or
fixed updates, even before the visibility event arrives. A host return callback
runs only after the current session has left gameplay; a save load reports
failure if its replacement run cannot start. Adapters remain synchronous and
must not create their own animation scheduler.

### Optional shared input (Batch 3A)

A real-time adapter opts in by declaring `inputOptions` (including an empty
object). The Engine provides the same InputManager as the optional third
argument to `mount` and `fixedUpdate`. Existing event-driven adapters are
unchanged. Use `getMovement()` for normalized movement and `wasPressed()`
for one-shot actions. The Engine polls gamepads before each fixed substep and
clears edges after that substep, not after drawing. A render-only tick cannot
lose a press; several catch-up updates cannot replay it. No independent RAF.
Input requires focused ownership, including within shadow roots. Native
interactive elements and modifier shortcuts keep browser behavior.
Joysticks are opt-in, disabled outside playing sessions, and follow handedness
and control-scale settings. DOM input tests use synthetic events; real
touch, controller and Shadow DOM browser acceptance remains required.

### Measured performance and capabilities

Fixed-step engines cache an initial capability probe and pass a concrete effective
quality tier to adapters while leaving the user setting (`auto` or manual) intact.
`engine.getEffectiveQuality()` returns that tier, and `getDiagnostics()` includes
the frozen capability observations and rolling performance snapshot. Event-driven
adapters do not start a simulation or collect synthetic performance data.

The monitor uses the actual unclamped rendered-frame interval, summed simulation
steps and dropped time from the loop. The first frame after start/resume establishes
the baseline; paused time is excluded. Statistics are provisional until warmup
completes. Automatic adaptation requires sustained degradation/recovery and
cooldowns; manual tiers override it. Capability recommendations are startup
heuristics, not benchmarks or guarantees of GPU usability.


### Shared audio (opt-in)

Set `adapter.audioOptions = {}` to receive an AudioManager as the fourth
`mount(layer, action, input, audio)` argument. Existing adapters retain
their own audio implementations. The engine supplies master volume and mute
settings, attempts unlock only on trusted gameplay gestures, suspends on pause
and visibility loss, resumes only with gameplay, clears voices on run changes
and disposes on teardown. Menu/result sounds are intentionally not automatically
played; the shared graph is gameplay-only. Adapters should handle a false
unlock/playback result and may retry unlock directly in a trusted gesture.
The first asynchronous unlock may complete after the initial render.

Register or decode owned/licensed audio buffers explicitly. Decoding clones
input bytes and rejects superseded completions; callers unregister unused
buffers. Effects are capped at 8 by default (1–64); crossfades retain at most
one outgoing music voice. No extra frame loop or timers are used. Diagnostics
report observed context state, not whether a device can actually produce sound.


### Combined staging acceptance: Center Strike

Build and open `test/timing-pilot.html`. This staged adapter now opts into
shared gamepad input and audio while keeping its accessible native Strike
button. The two optional audio cues are original bundled PCM files loaded on the
staging route, with generated fallback cues if loading or decoding fails. No
third-party assets. Enable/test sound after Start, and
verify a hit/miss, mute/volume settings, pause and resume, and a gamepad
button-0 strike. Use Read diagnostics to inspect measured render intervals,
observed capabilities and context state; use Remount engine to check cleanup.
Before production migration repeat this on desktop and real mobile browsers,
including unsupported audio and a hidden-tab transition. No production
routes are changed and test-run output is not a real-device audio guarantee.

### Shared asset loading (opt-in)

Set `assetOptions` to receive the per-engine `AssetManager` as the fifth
`mount` argument. Set the optional `assets` manifest to show startup progress
and block the menu until required assets load. `onAssetsLoaded(result)` receives
decoded values before the menu; keep caller-owned resources as needed. Optional
load failure is reported but does not block play. Audio is loaded as bytes and
must still be decoded after successful user-gesture unlock. Center Strike's
staging page exercises this with the original two WAV files in `test/assets`.

`load(spec, signal)` supports JSON, text, audio/ArrayBuffer, Blob and image.
`loadManifest(specs, options)` has bounded workers and real per-item progress,
including optional failures and cancelled queued work. `loadBytes` and
sequential `preload` are also available. Default requests are same-origin
HTTP(S), with redirects rejected; extra origins must be explicitly configured
by the host. Cross-origin credential requests are denied. Without a browser
base URL, provide `baseUrl` or an allowed origin for absolute URLs.

Identical canonical URLs share a byte fetch regardless of requested kind;
every caller gets an independent decoded value. The first request's timeout
and retries govern a shared fetch. Defaults: 8 MiB per asset, 32 MiB / 64
raw entries in an LRU cache, 4 concurrent distinct requests, 15 s timeout.
Typed loads retry transient failures up to twice by default; raw byte calls
default to no retries. Direct overload returns a structured `busy` error.
Concurrent manifests share the same global request limit and may see busy
errors; no hidden unbounded queue. A zero timeout explicitly disables the
attempt timeout; cancelAll and disposal still settle the callers.

Named `get/has/unload` access applies to non-image aliases backed by cached
raw bytes (fresh copy/decode each time, no shared mutable object identity).
Images decode from temporary object URLs and are not kept in a decoded cache;
their decoded ownership belongs to the caller, as do manifest results.
Image dimensions are checked after decoding; compressed byte limits do not
guarantee a cap on browser decoder peak memory. Injected image decoders must
honor the provided signal and object URL contract. Limits apply to retained
raw bytes, not caller-owned arrays, JSON, blobs, images or audio buffers.
`clear()` evicts cache entries; `cancelAll()` retires current work while
allowing later loads; engine teardown disposes the instance.
No production route changes.

### Strain Match migration (staging only)

Build the package, then serve the **repository root** over HTTP, and open
`/packages/arcade-core/test/strain-match.html`. The pilot reads the existing
canonical `games/strain-match/data/decks.json` via the shared AssetManager;
no duplicated deck data or production route replacement is required.
All four decks, matching rules, moves, elapsed simulation time, streaks,
learning notes, restart confirmation, and engine save/pause/results work
through a serializable adapter state. The engine's visibility policy pauses
the game until the player resumes. Native buttons work by tap or keyboard.
The staging save namespace is deliberately distinct from production. Local
best-score history, the production agent bridge, and existing card artwork
are not yet migrated. Verify on real mobile/desktop, including keyboard
focus, save/resume, and the production agent-bridge contract, before cutover.
