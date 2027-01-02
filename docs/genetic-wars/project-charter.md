Historical copy. Current Genetic Wars development is maintained in [dtfgenetics/Thc-tcg](https://github.com/dtfgenetics/Thc-tcg); see the [current project charter](https://github.com/dtfgenetics/Thc-tcg/blob/main/docs/genetic-wars/project-charter.md).

# Genetic Wars TCG — project charter and content contract
Status: proposed product specification; the existing approved emblem placement and independent project identity are mandatory.
## Goal
An original, digital and printable collectible strategy card game about real breeder lineages represented by fantasy characters. Remain independent of Strain Showdown. One canonical catalog and versioned rules, deterministic duel engine, accessible responsive client, and controlled breeder expansion. No seed sales or commercial seed links.
## Canonical content
The Genesis roster is docs/genetic-wars/card-roster.json. It currently contains 32 specified strains, 12 specified environments, 42 held records (6 strains, 8 environments, 15 legacy Equipment, 13 legacy Pressure). Do not assign new collector IDs or publish unresolved entries automatically. Preserve existing engine IDs. Equipment and Pressure must be classified individually into Magic or Trap by activation timing, not by bulk rename.
## Card contract
All cards: stable engine ID, unique collector ID, set ID, version, category, name, subtype where applicable, effect text and structured effect, artwork brief and asset/rights record, approval state, test reference. Never invent provenance.
Strain: breeder ID and credited display name(s), name and generation/seed edition, maternal/paternal parents or explicitly unknown, lineage evidence, one or two provisional environment assignments, character, ATK/DEF, ability name, trigger, target, conditions, cost, operation, duration, usage limit and stacking. Different generations are distinct editions.
Environment: eligible types, bonuses per type, scope, replacement rules; one active global environment, both players' revealed matching strains, foundational total 400, duo 200 per matching type, max 400 per strain; provisional balance.
Magic: activation timing, cost, target, conditions, effect, duration, usage limit, disposal zone and counterability. Trap: set timing, arming delay, trigger, optional/mandatory response, target, effect, expiry, priority and disposal zone. Magic and Trap have no environment emblem.
## Visual system
Header THC only; footer GENETIC WARS TCG; actual breeder above footer for strains, collector ID bottom right; no rarity or Seed Man per current contract. 5:7 trim, 2.5 x 3.5 inches at >=300 ppi; reference 1060x1484. Exact original emblem PNGs, scaled proportionally, never modified. Strain upper-left; duo/chimera side-by-side; Environment centered; Magic/Trap independent illustration. Standalone character or landscape artwork and deterministic text/frame composition. Verify rights, readability, mobile, print bleed/safe area and actual visual proofs before release.
## Proposed rules architecture
Validate deck -> deterministic initial state -> draw/start -> deployment/main -> battle -> end; response windows for Magic and Trap; atomic effect resolution, legal targeting, replacement, expiration and victory checks. State transitions and RNG reproducible; hidden information projected per player. The legacy 30-card deck/10,000 LP/three active strains/one deployment per turn are prototype parameters, subject to rules reconciliation; no silent carryover from Strain Showdown. Define precise Ascension, position changes, first turn, deck exhaustion, simultaneous triggers, reaction priority and restrictions before competitive approval.
## Breeder onboarding
Collect documented credit, permission to use submitted names and art, and breeder-specific line/edition records. Verify pedigree and rights or mark unknown; never claim a third-party breeder line as DTF. Intake creates a pending submission only, not a playable card. Editor reviews factual fields, assigns environment and mechanics, creates artwork, tests balance and approves publication. Preserve original breeder and collaborator attribution.
## Release gates
1. Source recovery, exact art checksum verification, catalog uniqueness and pending metadata review.
2. Deterministic game engine and tests for phases, positions, environments, Magic, Traps, Ascension and invalid actions.
3. All approved cards rendered, keyboard/touch playable, no hidden-information leaks; CPU and seeded simulation.
4. Human balance review and print proofs, then private multiplayer with server-side rules/reconnect.
5. Independent website route, exact revision smoke tests, release coordination. No deployment until qualified.
