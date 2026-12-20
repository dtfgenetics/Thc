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
- This patch does not add a 3D renderer, audio engine, multiplayer services, standardized game timing, or automated production deployment. The next integration should be one existing licensed game on a separate staging route, with its own runtime, mobile input, save recovery, and release checks.

To replay the lifecycle regression in a browser after building, open
`http://127.0.0.1:8080/test/lifecycle.html`. The page reports PASS only if a
partial mount releases the game, separate hosts receive separate input,
leaving a game deactivates the board, and closing/reopening the same host
restores controls without bringing back detached listeners.
