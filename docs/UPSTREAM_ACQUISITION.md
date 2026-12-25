# Upstream acquisition — first eight candidates

Observed 2026-12-20. This is an intake and provenance record, not an integration or release approval.

The existing [code harvest](GITHUB_CODE_HARVEST_2026-09-27.md) and [third-party notices](THIRD_PARTY_NOTICES.md) remain authoritative for code already incorporated into the site. Do not duplicate working libraries, create a parallel game platform, or change canonical ownership merely because a candidate exists.

## Intake result

| Candidate | License reviewed at exact upstream head | Outcome |
|---|---|---|
| Howler.js | MIT | Acquired npm 2.2.4, evaluation only; reuse High Land's existing adapter |
| Dexie.js | Apache-2.0 | Acquired npm 4.4.7, evaluation only; preserve NOTICE and existing save migrations |
| Phaser | MIT | Acquired npm 4.3.0, evaluation only; no automatic major-version upgrade |
| Boardgame.io | MIT | Acquired npm 0.50.2, quarantined; no installation or server rollout |
| Human Atlas | MIT original application code | Acquired exact-commit code-only reference, quarantined; no human geometry or public assets |
| Body Anatomy 3D Viewer | CC BY-SA 4.0 | Reference only; no code or models copied |
| NIGHTFALL | MIT | Reference only; documented client and authoritative server incomplete |
| Quiz-Master | Not established | License hold; no code copied |

Machine-readable evidence is in `data/upstream-acquisition-v1.json`: exact upstream heads and license blob IDs, published package versions and registry integrity hashes, source archive scope and checksum, audit counts, canonical target, and adoption decision. npm package release identity is separately pinned from the GitHub head; the two are not asserted to be identical.

## Reproduce and verify

Requirements: Node 22+, Git, npm, gzip and outbound HTTPS. Fetch runs on Linux/macOS/WSL; offline verification also works on Windows. Create the destination outside the project source and public-route trees; it must not exist already.

```sh
node --test scripts/test-acquire-upstream-candidates.mjs
node scripts/acquire-upstream-candidates.mjs fetch ../thc-upstream-intake
node scripts/acquire-upstream-candidates.mjs verify ../thc-upstream-intake
```

To reconstruct the **quarantined reference inventory** too, explicitly append `--include-quarantine` to both commands, using a different new destination for fetch. The tool downloads packages with lifecycle scripts disabled, verifies byte size, SHA-256 and npm SRI, and checks the Atlas Git commit/tree/license blob and selected tar payload hash. It does not install or run packages, alter lockfiles in the product, execute upstream scripts, publish, or promote anything. Preserve original package notices; do not reuse bundled logos, fixture art, or sample assets without a separate license assessment.

The acquisition bundle contains the verified package tarballs, Atlas code-only tar archive, frozen audit results and resolved dependency locks. Quarantined packages are in a separate directory. The Atlas snapshot intentionally excludes its `public/` assets, including the separate CC BY 4.0 human anatomy data. The code-only tar is not a ready-to-run browser application.

## Dependency audit

Ran npm lock-only resolution with lifecycle scripts disabled and npm audit on the resulting lockfiles. The baseline Howler/Dexie/Phaser set returned zero advisories. Adding Boardgame.io yielded 10 findings (5 high, 3 moderate, 2 low); the combined tree's findings concern Boardgame.io and its dependencies. The upstream Human Atlas lock yielded 34 findings (6 critical, 13 high, 14 moderate, 1 low). These are point-in-time scanner results; they are not manual exploitability judgments, runtime QA, or permanent security clearance. Do not install the latter two dependency graphs before remediation and renewed review. Do not infer that a package is safe merely from a zero finding count.

## Canonical integration decisions

- Plant Atlas: `dtfgenetics/Tools`. Study the narrow, original MIT code patterns for batching, pointer picking/tap discrimination, visible-structure placement and isolation. Existing botanical content and evidence remain the source of truth; independently verify plant geometry and metadata. Extract only reviewed modules into the existing dependency graph and test selection, responsive controls, rendering fallback and scientific labels.
- Terpocalypse: `dtfgenetics/Terpocalapse`, `prototypes/web-fps`. Retain the canonical playable original runtime. Do not import NIGHTFALL's unfinished client/server.
- THC U Know: `dtfgenetics/thc-u-know-card-game-`, shared rule engine and authoritative server; no wholesale gameplay or server replacement. Genetic Wars remains independent in `dtfgenetics/Thc-tcg`; use original card assets and rules. Avoid the quarantined Boardgame.io dependency graph.
- High Land and shared runtime: existing Phaser and Howler use is documented by the code harvest; benchmark observed versions against existing dependency and audio contracts. Do not replace the current save, audio or render layer without a demonstrated need and focused regression coverage.
- High IQ: preserve the existing original engine; no Quiz-Master code until explicit redistribution permission is established.

Next executable work: evaluate a narrow Plant Atlas module in the canonical Tools repository and run its focused tests plus required repository validation; compare baseline audio/render/storage needs against existing THC shared systems. Any actual dependency adoption requires compatible lockfiles, current license and vulnerability review, full project build/functional checks, mobile evidence, exact-head review and the normal release gate. The initial acquisition intake has no production impact.
