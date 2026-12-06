# Project OS status

Generated from canonical repository state on 2026-10-07 UTC.

## Portfolio mode

**Release closure.** The architecture is established; current work is integration, verification, human validation, and retirement of stale branches/repositories.

| Lane | State | Current evidence / next gate |
| --- | --- | --- |
| Encyclopedia | **Infrastructure closed** | 420/420 canonical routes, 21/21 topic hubs, search indexes published, visitor verification passed, Volume 03 curated visuals persisted after retirement scrub |
| Tools | **Production closed** | 23/23 canonical routes verified live; runtime/MIME closure #1909 merged; THC mirror pinned to Tools `49b6cd3…`. Issue #90 is an operational speed enhancement for event-driven sync, not a production blocker. |
| GrowLens | **Integration verification** | PR #2090 merged the measured-context canonical observation producer to main; the public `/growlens/` route is reachable with the cultivation journal/measurement workflow. Exact deployed-fingerprint and registered live-behavior verification remain the closure gate. |
| Release observability | **Merged** | #1911 adds release ledger, hashes, and artifact attestations |
| Security | **Enabled** | CodeQL security-extended across canonical repos; Python coverage added to Thc and Academy |
| Web quality | **Policy updated** | Historical #1912 measurement baseline retained; Lighthouse release enforcement retired by owner decision (2026-12-02). Functional and accessibility checks remain required. |
| Grow Doc | **Evidence expansion** | #1880 live visual API verifier plus dataset evidence/reference work |
| Academy | **Human validation pending** | Machine/course layer has no open PRs; pilot/SME/accessibility/assessment governance remain human gates |
| Games | **Completion factory** | Live hub now reports 23 playable browser games and 2 multiplayer tables; High Land and Weedopolis public routes are serving runtime UIs. Continue browser/touch QA and candidate/multiplayer verification. |
| Dtf420 / dtf-thc-hub | **Archive candidates** | No open PRs; final archive action needs repository administration permission |

## Canonical repository snapshot

| Repository | SHA | Open PRs |
| --- | --- | ---: |
| dtfgenetics/Thc | `c691841b701b20eeac6a72f92a67418976c2b05c` | 7 |
| dtfgenetics/thc-grow-hub | `48b05b31523012793c5558f59af01d8a7b63c0fb` | 1 |
| dtfgenetics/Thc-learning-courses- | `2ee9fe91c7da16eea6136eee064e6e2df08a3bda` | 0 |
| dtfgenetics/Tools | `49b6cd302a5131e1d0ac9cfcde7462b44b938431` | 1 |
| dtfgenetics/Thc-dataset | `6633d50428f41208b72868d05c8217597b7b1e74` | 0 |

## Operating rule

Optimize for **closed blockers, verified live routes, and retired stale branches**. A merge is not production success; source, test, package, attestation, deploy, live verification, and checkpoint evidence remain separate release states.

## 2026-10-06 convergence audit

The live-copy audit hardening is merged as PR #2079. Stale/superseded PRs #2015, #2019, #2034, #2056, #2062, and #2063 were closed after comparing them with current canonical source ownership and newer integrated work. The production repository now has 7 active pull requests.
