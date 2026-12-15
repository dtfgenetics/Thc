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
