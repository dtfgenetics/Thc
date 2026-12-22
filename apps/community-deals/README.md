# THC Community Deals — engine foundation

Status: isolated offline development; not a production route or a live offer service.

## Ownership and goals
Canonical owner: dtfgenetics/Thc, apps/community-deals/. Proposed public route: /deals/, subject to project registration and existing release gateway approval. Scope: general gardening equipment, instruments, and supplies; no checkout, seed sales, or regulated goods. Public offers require documented permission to redistribute and current source evidence. No live data or private agreements in Git.

## Start here for engineers
- [Architecture and dependency boundaries](docs/ARCHITECTURE.md)
- [Contributor setup and conventions](docs/CONTRIBUTING.md)
- [Data contracts and lifecycle](docs/DATA_CONTRACTS.md)
- [Implementation roadmap](docs/ROADMAP.md)
- [Upstream acquisition gates](docs/upstream-acquisition.md)

Quick check from repository root: `npm --prefix apps/community-deals test`.

## Boundaries
- src/domain/: pure offer and merchant policy; no I/O.
- src/ingestion/: adapter contracts; imported data is untrusted, never self-approves.
- src/storage/: durable private data and history (planned).
- src/publication/: deterministic, allowlisted snapshots; no direct WordPress writes.
- test/: fictional fixtures and regression tests.
- docs/: upstream acquisition and integration decisions.
- config/: non-secret source registry (planned; no active sources).

Node 22+, ESM. Run npm --prefix apps/community-deals test after the test files are present. No third-party runtime dependency in this slice.

## Release gates
1. Verify exact-head tests and production conventions.
2. Review upstream license, commit, advisories, fixtures, and network security before importing code.
3. Add authenticated administration, persistent private storage, immutable evidence, approved feeds and network protections.
4. Require source freshness and expiry at public read time, schema checks, no private field leakage, deterministic snapshots, and single-writer publish via the existing gateway.
5. Register route only after mobile, accessibility, navigation, and live release checks.

Evidence and approvals in offline tests are assertions, not external verification. URL checks are publication-only, not SSRF protection. No merchant or code is live. Do not add this application to production navigation yet.

## Local administration

See [OPERATIONS.md](docs/OPERATIONS.md) for the trusted local operator CLI, command inputs and staging workflow. This is not an internet-facing dashboard.

## Equipment catalog

This page lists general gardening equipment, materials and services, not plants, seeds or plant products. See src/public/categories.mjs for the shared 16-category catalog and docs/OPERATIONS.md for revision-bound scope review. Public release packaging requires classified, independently reviewed records. The production route is still pending.
