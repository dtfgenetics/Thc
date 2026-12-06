# THC Christmas Duck Race

Public route: `/giveaway/` (not live until production gateway succeeds). Canonical source: `apps/thc-giveaway/index.html`; byte-identical public mirror: `site/public-route-patch/giveaway/index.html`.

## Host operation
Open the page in a private host window. Enter consenting display names, select the gift recipient, prepare the exhibition, then share the browser view in Discord. The page explicitly labels the race as scripted. The recipient is not hardcoded, and there are no public prize entries. The state is ephemeral; refreshing resets it. Do not present the race as a random giveaway. Viewers should watch the host stream rather than start a separate race. No seed distribution or other purchase features are included.

## Verification
Run `node --test apps/thc-giveaway/race.test.mjs`; confirm source parity. Perform narrow and wide browser checks of prepare, start, pause, resume, reset, camera change and reduced-motion reveal. Confirm the public page displays the exhibition disclosure and Discord link. Use the existing production gateway and verify the exact live route before sharing it. No independent deployment workflow or database is required for this exhibition.

## Scope
Canvas perspective illustration is a lightweight 2.5D first version, not a full WebGL 3D engine. No server-side accounts, synchronized multi-viewer broadcast, random public drawing, or registration are implemented. Any future genuine giveaway must have separate published rules, server-side registration and independently auditable random selection.
