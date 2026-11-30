# DTF Game Studio — owner-directed completion work order

This is the user-approved 50-item portfolio completion checklist, not a competing ownership or release registry. Resolve current scope and canonical owners from `data/game-registry-v2.json`; follow `GAME_DEVELOPMENT_FREEDOM.md`, `GAME_DEVELOPMENT_WORKFLOW.md`, `GAME_SHARED_PLATFORM.md`, `GAME_ASSET_PRODUCTION_MASTER.md` and existing release records. The 31-game count is the planning baseline, not a replacement for generated inventory. Only check an item when all applicable games meet its acceptance criteria with recorded evidence. Partial work is recorded below without marking portfolio-wide completion.

## Phase 1: Repository and architecture reconciliation

- [ ] **1.1** Verify canonical ownership for all 31 games
- [ ] **1.2** Audit existing game engines and dependencies
- [ ] **1.3** Identify duplicate and obsolete implementations
- [ ] **1.4** Qualify external game repositories
- [ ] **1.5** Establish permanent engineering completion register

## Phase 2: Shared game infrastructure

- [ ] **2.1** Complete reusable input and controller systems
- [ ] **2.2** Complete graphics and animation adapters
- [ ] **2.3** Complete save and recovery systems
- [ ] **2.4** Complete audio infrastructure
- [ ] **2.5** Complete shared multiplayer interfaces

## Phase 3: Board game completion

- [ ] **3.1** Finish Weedopolis economic and trading systems
- [ ] **3.2** Complete computer-initiated trade offers
- [ ] **3.3** Complete High Land graphical presentation
- [ ] **3.4** Complete High Life game mechanics
- [ ] **3.5** Verify complete board-game matches

## Phase 4: RPG game completion

- [ ] **4.1** Build PhenoQuest graphical battle scenes
- [ ] **4.2** Integrate original character sprite sheets
- [ ] **4.3** Build illustrated exploration environments
- [ ] **4.4** Complete THC RPG interactive world
- [ ] **4.5** Complete Ganjumanji campaign presentation

## Phase 5: Card game completion

- [ ] **5.1** Complete U-Know computer opponents
- [ ] **5.2** Complete Strain Showdown battle engine
- [ ] **5.3** Complete deck-building functionality
- [ ] **5.4** Complete card animations and visual effects
- [ ] **5.5** Verify card-game rules and multiplayer

## Phase 6: Action game completion

- [ ] **6.1** Reconstruct Terpocalypse textured renderer
- [ ] **6.2** Complete enemy AI and animation
- [ ] **6.3** Complete Seed Man and Seed Ascent
- [ ] **6.4** Complete arcade and defense gameplay
- [ ] **6.5** Verify physics, collisions and controls

## Phase 7: Original game asset production

- [ ] **7.1** Complete original character collections
- [ ] **7.2** Complete environment tilesets
- [ ] **7.3** Complete board and deed artwork
- [ ] **7.4** Complete card artwork
- [ ] **7.5** Complete interface graphics and audio

## Phase 8: Player experience and multiplayer

- [ ] **8.1** Complete game tutorials
- [ ] **8.2** Complete matchmaking and private rooms
- [ ] **8.3** Complete reconnect and resume behavior
- [ ] **8.4** Complete progression and achievements
- [ ] **8.5** Complete responsive desktop and mobile controls

## Phase 9: Full gameplay verification

- [ ] **9.1** Execute deterministic simulation suites
- [ ] **9.2** Verify start-to-finish browser playthroughs
- [ ] **9.3** Test mobile and desktop gameplay
- [ ] **9.4** Correct performance and gameplay defects
- [ ] **9.5** Compare finished games against reference quality

## Phase 10: Production release

- [ ] **10.1** Merge verified application changes
- [ ] **10.2** Package canonical builds
- [ ] **10.3** Reconstruct the Game Hub
- [ ] **10.4** Deploy all qualified games
- [ ] **10.5** Verify live production behavior

## Execution contract

Resolve canonical source and existing PRs; inspect reference implementations and verify licenses; implement actual player-facing code; push scoped changes; run game-specific and applicable workspace checks; repair failures; merge exact qualified heads; package canonical builds; perform desktop/mobile browser playthroughs and exact production verification. Do not duplicate registries or edit generated copies as source. No completion claim based solely on a build or merged PR. Preserve required third-party notices and original game identity.

## Verified starting evidence (2026-11-29)

- Weedopolis: [PR #34](https://github.com/dtfgenetics/Weedopolis-strain-Edition/pull/34) merged at `ba9b618c1450b71173e9e932aff79a6906eefab6`; [100/100 headless matches finished](https://github.com/dtfgenetics/Weedopolis-strain-Edition/actions/runs/46294902652/job/141446548814). Human-initiated AI trading implemented; computer-initiated human offers, final art, browser QA and live verification outstanding. Partial evidence for 3.1, 3.5, 9.1 and 10.1.
- PhenoQuest: [PR #13](https://github.com/dtfgenetics/Catching-phenos/pull/13) merged at `c5e8827d5a56ca3dfb38d80d03bff5b82ebaf869`; [project CI passed](https://github.com/dtfgenetics/Catching-phenos/actions/runs/46295296830). Graphical world and procedural battle arena implemented; original species sprites, sequential attack presentation, broader content and browser/live verification outstanding. Partial evidence for 4.1, 4.3 and 10.1.

## Completion evidence format

For each scoped item record game ID, canonical repository, exact commit/PR, test run and outcome, browser viewport/playthrough evidence, asset provenance where applicable, deployment revision and URL if released, remaining gaps, and next action. Update existing registry/release metadata when actual ownership, architecture or release state changes. Do not mark this portfolio checklist complete from partial evidence.
