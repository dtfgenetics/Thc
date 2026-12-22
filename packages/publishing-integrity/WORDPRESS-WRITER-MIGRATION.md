# WordPress writer migration register — read-only source review

Baseline inspected: `dtfgenetics/Thc` main commit `1dde68c4e3eda5a8bf05a92914ee32f109ccf60a`. This is a scoped inventory, not evidence that these workflows ran in production or caused any particular historical incident. No WordPress requests were sent. No credentials were used or captured. Preserve the existing protected release lane; do not activate legacy scripts or deploy this candidate.

| Source file (under scripts/) | Role and mutation target | Observed risk / available safeguards | Migration priority |
| --- | --- | --- | --- |
| `finalize-wordpress-learn-v3.mjs` | Update existing Learn page by ID using core pages POST, apply flag | Shared GET/POST request helper retries up to six attempts, including thrown errors; page discovery retries eight times; slug uniqueness and marker verification, raw-or-rendered fallback; no receipt/precondition or unchanged-byte skip | P0 |
| `finalize-wordpress-genetics-v4.mjs` | Update existing Seeds page by ID, apply flag | Shared helper retries up to ten attempts; slug uniqueness and presentation checks; raw-or-rendered fallback; marker checks are not exact independent byte receipts | P0 |
| `apply-wordpress-genetics-visual-v1.mjs` | Update Seeds and catalogued child pages by ID, apply flag | Seven-attempt shared helper, redirect follow, parent-qualified child lookup, backups to configured local path and marker verification; no server-side compare-and-commit | P0 |
| `apply-learning-visual-v1.mjs` | Update learning surfaces by ID, apply flag | Seven-attempt shared helper, redirect follow, slug uniqueness, before/after backup files, marker validation; no server-side compare-and-commit | P0 |
| `publish-wordpress-gallery-v2.mjs` | Update Gallery page by ID, apply flag | Single request per call, redirect follow and timeout; unique slug result and local JSON backup; no durable independent receipt/precondition or unchanged-byte skip | P1 |
| `rebuild-wordpress-learn-visual-v4.mjs` | Read-only retirement/ownership guard | GET only in inspected source; validates canonical Learn markers, raw-or-rendered fallback; migrate read path when appropriate, not a publisher | Read-only |
| `ensure-learn-infographic-entry.mjs` | Read-only retirement guard | GET only in inspected source; canonical visual library markers, raw-or-rendered fallback | Read-only |
| `wordpress-learning-page-query.mjs` | Query construction and single-page validation helper | No network mutation; supports parent-qualified lookup; a single response does not certify complete inventory | Shared helper |

## Workflow references independently located

- `.github/workflows/wordpress-learn-v3-finalize.yml`: production environment, push and manual triggers, apply-enabled finalizer plus shared shell, polish and cascade writers. Inspect those other writers before making migration complete.
- `.github/workflows/wordpress-genetics-v4-finalize.yml`: production environment, push/manual triggers, apply-enabled finalizer.
- `.github/workflows/deploy-thc-learning-center-expansion-v1.yml`: production environment, push/manual triggers, learning ownership apply flags; referenced by code search for the learning visual writer. Trace nested shell/transaction scripts before changing the workflow.
- `.github/workflows/visual-redesign-v1-ci.yml` and `.github/workflows/genetics-learning-route-ci.yml`: references require classification; do not infer live writes merely from a filename match.
- `scripts/publish-wordpress-genetics-library-cdn.mjs`: additional reference for the genetics writer; follow indirect invocation and CDN mutations in the broader inventory.
- The Gallery script had no workflow reference returned by the scoped code search. That is not proof it is unused.

All inspected direct writers use environment-injected WordPress authentication, not credentials embedded in this register. Core REST page updates use POST; slug/parent checks do not provide durable uniqueness or conditional mutation at the database boundary. Local backup dumps do not constitute a verified provider backup or isolated restore drill.

## Required migration sequence

1. Inventory remaining direct and indirect writers, including media uploads, PHP/mu-plugin installation, SFTP/static deploy, cron, shell and generated scripts. Trace exact workflow triggers, apply flags, environment protection, and existing owner policy. Record inactive/retired code separately. No production execution during discovery.
2. Coordinate with the protected release lane: verify current writer quiescence and no unresolved transactions; establish provider backup inventory and restore evidence (#2615), exact active target site, and route-to-post identity. Existing writers must not run concurrently with a new publisher.
3. Qualify custom authenticated, cache-bypassing transport and server-issued leases. Implement durable fencing, conditional mutation, idempotency and canonical route-to-post uniqueness at the actual write boundary; reject uncertain outcomes without replay. Standard core REST POST alone cannot satisfy the proposed contract.
4. Read authoritative raw content and metadata, inventory all managed pages with complete pagination, reconcile duplicates and identities, and seed a compatible manifest only using verified evidence. Never substitute rendered HTML for raw content. Preserve snapshots and rollback artifacts. Do not silently normalize or discard invalid routes.
5. In disposable staging, exercise no-op publication (zero remote mutations), changed publication, concurrent admin edits, response loss after commit, DB refusal, cache staleness, rollback and recovery. Confirm seed purchasing remains disabled and existing educational content remains available.
6. Replace one writer through the reviewed release gate, retain its ownership and content-generation rules, then verify exact-head CI and production readback before migrating further writers. Never re-enable an uncertified writer as a fallback.

Open blockers: qualified WordPress transport, server plugin and database concurrency contract, full writer inventory, actual provider backup/restore proof, staging and protected release authorization. This document does not authorize or change production behavior.
