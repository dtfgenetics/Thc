# Implementation sequence

- [x] Isolated app directory and package manifest.
- [x] Original offline verifier and synthetic regression suite migrated.
- [x] Architecture, contribution and data boundary documentation.
- [x] Versioned candidate runtime validation and revision hash.
- [ ] Complete formal candidate, trusted approval and public snapshot schemas.
- [x] Offline evidence-bound policy and deterministic publication snapshot with expiry checks.
- [ ] Integrate trusted storage, authenticated review, revocation and snapshot publishing.
- [ ] Private storage adapter, migrations, backup and restore tests.
- [ ] First authorized feed adapter tested against fictional fixtures.
- [ ] Source permissions, network protections, throttling, and retry tests.
- [ ] Authenticated administration and audit trail.
- [x] Initial public page, separate exclusive/public sections, offer search, copy control, evidence links and disclosures; offline view tests.
- [ ] Complete served-page browser/clipboard accessibility verification, shared navigation integration, trusted live snapshot delivery and route release.
- [ ] Deduplicated notifications, monitoring and operational runbook.
- [ ] Register project and public route; integrate through existing release gateway.
- [ ] Exact-head CI, independent review, merge and live verification.

Offline test result: 34/34 passed on Node 22.16.0; six source/test Git blob hashes matched the tested local files. Exact-head CI remains unverified.

No real merchant records or partner agreements are present. No upstream code has been acquired. No deployment is authorized by this document.

## Publication staging milestone

- [x] Connect candidate authorization and snapshot generation to deterministic public release staging (`src/publication/prepare-release.mjs`). Only `release.body` may be public; rejection diagnostics are private.
- [x] Skip unchanged canonical datasets, remove revoked offers on next staged release, reject duplicate IDs and invalid validity, regenerate disclosures, and allowlist public fields.
- [x] Offline integration from approved fictional candidate through to existing page reader. Fourteen new tests plus nine existing public-view tests passed on Node 22.16.0.
- [ ] Real authenticated storage, approved offer input, single-writer deployment, rollback, and exact-head CI.

Query strings and fragments are deliberately rejected until merchant-specific allowlists are reviewed. Staging does not publish to WordPress or prove that any merchant offer is real. The checked-in public dataset stays empty.

## Private storage milestone

- [x] Offline SQLite adapter with schema version 1, transaction-scoped writes, role checks, immutable evidence/revisions, append-only review decisions, and staged publication from stored records.
- [x] Ten storage regression tests; 33/33 tests passed in the local storage, public-view, staging and release suites on Node 22.16.0. Both new file blobs and seven dependent modules matched the tested local source hashes.
- [ ] Authenticate actor resolution, scope collectors to specific sources, qualify the SQLite runtime, enforce private filesystem placement, implement backup/restore and migration upgrades, and test production revocation delivery.

No database, private partner information or live coupon is committed. See SECURITY.md for constraints. Full suite and exact-head CI have not been rerun in this session.

## Local operator and offer browsing milestone

- [x] Local POSIX operator CLI, review queue, approval/revocation and public staging; private path checks.
- [x] Search both public and exclusive sections; code-only and actual merchant expiry filters; result counts.
- [x] Twelve new regression cases passed; 45/45 locally available tests passed (the earlier verification/publication suites were not present in this local checkout and were not rerun here). CLI smoke test passed, including mode 0600 database and valid empty staged JSON.
- [ ] Browser administration, independent authentication/authorization, source-scoped collectors, real merchant evidence, backup/restore, route registration, full CI, served-page QA and release gateway.

The local operator uses a single trusted OS account with all commands available; it does not implement individual user permissions. No real offers or production writes.

## Authorized feed milestone

- [x] Locally supplied JSON adapter, stable source-qualified IDs, transactional batch imports, duplicate and replay checks, and source-scoped writes.
- [x] Ten new feed tests; 55/55 locally available tests passed on Node 22.16.0. The two earlier suites absent from this checkout were not rerun.
- [ ] Provider-specific authorized API adapters, real feed permissions/credentials, network protections, scheduled collection, real approvals, and deployment.

The adapter accepts a normalized JSON format, not arbitrary merchant exports. No real data added. Local operator remains a trusted OS account; remote authentication remains outstanding.

## CI and recovery milestone

- [x] Repair missing root lockfile workspace registration (two added records, no dependency changes).
- [x] Add dedicated Community Deals CI and workspace-registration check; new exact-head CI results pending.
- [x] Implement private SQLite backup and restore-to-new-file; six isolated recovery tests passed on Node 22.16.0 using synthetic SQLite fixtures. Production data, actual service cutover and full application suite were not tested locally in this session.
- [ ] Verify exact-head CI, run full-schema recovery exercise, establish backup retention/encryption, authenticated service and controlled publishing.

## Controlled release bundle and full-schema recovery drill

- [x] Previous exact head 445c98214920993413b2341fdcbcedd9a599bbdf: dedicated Community Deals CI passed all 95 tests, and Web quality system passed after lockfile repair. CodeQL was still running when observed; Parallel Project Safety skipped.
- [x] Add local release bundle generator with a fixed four-file public allowlist, private output mode and file hash receipt.
- [x] Add six regression cases covering full application database recovery, public bundle contents, pending records, unchanged data, revocation and private output paths.
- [ ] Verify new exact-head tests and full CI, qualify production gateway packaging/rollback, register route, complete served-page checks, secure browser administration and approved live sources.

The new tests are committed; results are not claimed until executed. No live data or deployment.

## Equipment catalog and scope review

- [x] Register project and execution ownership as canonical preproduction (proposed /deals/ route not exposed).
- [x] Previous head 3243524ae0ec043b7b7f0743c1407b34150817ab: 23 successful workflows, one skipped.
- [x] Add 16 equipment/material/service categories, public browsing filter, revision-bound scope confirmation and release rejection for unclassified records.
- [ ] Verify new exact-head suite and served-page category interactions, then complete gateway route integration.
- [ ] Acquire authorized equipment-only offers, authenticated browser administration and scheduled collection.

Category labels are not automatic content verification. Independent human review of eligible items and merchant destinations remains required. The approved scope excludes plants, seeds and plant products.

## Initial static public route integration

- [x] Previous exact head c23e9de1f2a55b198ab5b6ed240ab23c09464cba: 108/108 application tests, 23 successful workflows and one skipped.
- [x] Mirror exactly five public assets into site/public-route-patch/deals; add /deals/ as ready-to-package in the existing public app registry, on the draft branch only.
- [x] Add deterministic mirror/empty dataset/route ownership validator and CI invocation.
- [ ] Confirm new exact-head CI, full suite packaging, independent review, production release and live browser check before navigation promotion.
- [ ] Qualify controlled offer delivery before adding real data. Static suite redeployment currently contains the empty dataset; do not populate a separate live snapshot until overwrite protection is integrated.

The initial release is an empty directory, not a live promotion collection service. No offers fabricated and no production writes performed.

## Canonical snapshot update milestone

- [x] Prior exact head 5d7ed3022197540ebb088de8bbcf6c6b4e82c318: 108/108 application tests, public mirror check, 35 successful workflows, one skipped.
- [x] Add repository-owned snapshot validation, private-store preparation command, stale/same-version update rejection, and PR-base monotonicity checks.
- [x] Add nine regression cases for classified updates, expiry, revocation, rollback, disclosure boundary and ordering. New-head execution results pending.
- [ ] Reconcile latest main, qualify exact-head CI and independent review, then publish through the existing protected gateway; verify visitor route and release ordering.
- [ ] Add real reviewed equipment-only offers, browser administration and authorized provider integrations.

No live data has been imported or published. The public snapshot remains empty.

## Private administration and distribution milestone

- [x] Persistent hashed sessions, bounded lifetime and revocation; administrative role and collector source boundaries.
- [x] Private HTTPS command handler with strict origin, input size, rate-limit dependency and sanitized errors.
- [x] Private browser review queue and operator command workspace (prototype; served browser QA pending).
- [x] Public-only repository and package distribution guard; private member read boundary using current approval and a trusted membership resolver.
- [ ] Connect actual identity/membership providers, private hosting, HTTP member route, gateway throttling and browser tests.
- [ ] Partner-contact history, authorized feed credentials, scheduled revalidation, operational monitoring and approved real data.
- [ ] Verify exact-head CI, independent review, release gate and production route.

No live deployment, real partner data, member credentials or restricted offers added.

## Partner operations milestone

- [x] Private schema v2 partner registry and immutable communication history, domain and external-reference deduplication, manual follow-up dates.
- [x] CLI, authenticated command API and private dashboard integration.
- [x] Read-only revalidation work queue, expiry lead time and permissions.
- [x] Version-aware backup and migration regression cases added.
- [ ] Verify exact-head tests, connect real authorized partner data, implement approved email import and operational scheduling, qualify browser and production deployment.

## Reviewed partner import milestone

- [x] Bounded, deterministic normalized partner/event batch planner and read-only preview.
- [x] Atomic digest-bound commit; domain/message deduplication; existing CRM status preserved.
- [x] Private CLI, authenticated API and dashboard wiring.
- [x] Seven new regression cases covering rollback, replay, access and confidentiality.
- [ ] Exact-head CI, authorized mailbox export, real private database import and deployment. No actual email records committed.

## Reviewed email intake milestone

- [x] Gmail-summary normalization, stable hashed message references and conservative initial partner status.
- [x] Digest-bound private email preview/commit with existing partner preservation and message deduplication.
- [x] Source-scoped candidate intake bound to a recorded terms communication, merchant domain, classified equipment offer and restricted distribution.
- [x] CLI, authenticated API and dashboard commands; eight regression cases covering privacy, conflicting records, role isolation and no implicit approval.
- [ ] Exact-head CI, authenticated Gmail export/adapter, real private data import, member identity/hosting and production verification.
