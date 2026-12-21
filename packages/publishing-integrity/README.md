# Publishing integrity candidate

This private package is a **non-production integration candidate**, not a WordPress publisher or approval authority. It provides content hashing, bounded retries, cooperative single-host Linux locking, manifest and journal stores, backup artifacts, rollback planning, uncertain-write recovery, remote reconciliation and a read-only health report. Production transport, server-side fencing, verified remote inventory, backup restoration and protected release integration remain required.

## Verify

Node 22 on Linux (TypeScript 5.9.3):
```sh
npm ci --ignore-scripts
npm test
```

## Convergence provenance

The TypeScript candidate was verified from the bounded-catalog delivery (170 tests). The separate existing JS branch `work/publishing-integrity-safe-baseline` at `bc20b28ae684a3bf600037021a25e1e274df1a39` has six standalone modules and 31 passing tests. Keep that branch intact. This candidate ports overlapping safety semantics into the existing TypeScript interfaces (not a second runtime implementation):
- route and manifest validation, immutable byte snapshots and explicit invalid/malformed remote responses;
- no definitive refusal without explicit error and no confirmed absence without a structurally valid failure;
- journal intent cannot bypass pending or reset uncertain outcomes; settlement requires a valid committed manifest;
- durable local stores already sync temporary bytes and parent directories and enforce optimistic revision and ownership checks.

The complete branch is **not** a mechanically equivalent port: the JS journal's transaction-state vocabulary and numeric revision envelope are distinct; these must be evaluated against the TS journal/manifest contracts before considering the branch superseded. Do not use either branch as a real writer until the production adapter and protected release safety are qualified.

Durability follow-up: a typed `PersistenceUncertainError` distinguishes post-rename failure from definite pre-rename failure; never assume the prior value survived or retry a stale revision. The publisher stops and requires inspection/reconciliation. A persisted recovery gate blocks new lock acquisitions, including a recheck after acquisition. The local stores require a trusted, pre-provisioned durable Linux filesystem; the tests simulate filesystem faults, not physical power loss.

Local verification on Node 24.24.0: strict TypeScript build and 184/184 tests passed, including seven convergence and seven durability/recovery-gate regressions. Existing protected THC Release Gate remains the release coordinator.


## Audit hardening candidate

The retry-only entry points are `@dtfgenetics/publishing-integrity/retry` and `@dtfgenetics/publishing-integrity/retry-executor`. The root import includes Node-only modules.

Route policy now rejects percent-encoded paths, repeated slashes and routes over 2048 code units. Before upgrading an existing installation, inspect its manifest and journal under write quiescence. Do not silently normalize routes or discard journal entries; reconcile authoritative identities and preserve backups first. Remote readers enforce a 64 MiB per-response limit by default before copying or hashing; adapters must independently enforce a streamed HTTP byte limit before buffering. This does not qualify the missing WordPress transport or server fencing.

### Reconciliation resource limits

The audit defaults to 1,000 authoritative remote probes, 10,000 raw inventory entries (duplicates and invalid entries count), 10,000 enumerated entries per loaded manifest or journal, and 2,000 findings. `maxRoutes`, `maxInventoryEntries`, `maxLocalEntries`, and `maxFindings` configure these separately. A truncated audit is inconclusive and retains a `scan-limit` finding even when the output budget is full. Counts and findings from a truncated scan describe only processed entries, not an exhaustive inventory. An adapter exception invalidates its completeness claim. The fallback list does not eagerly copy all entries before enforcing its enumeration budget. These are processing and output limits, not a bound on memory already allocated by an adapter or by JSON parsing of local stores. Enforce streamed HTTP limits upstream and provision trusted local manifest/journal storage; local file read/parse size limits remain a separate hardening task. Read-only audits do not repair remote or local state.

### WordPress transport candidate
See [WORDPRESS-PROTOCOL.md](WORDPRESS-PROTOCOL.md). The custom REST client and
read-only legacy transport compatibility are staged for an isolated server
implementation; they are not connected to production publishing. No core REST
write fallback or client-generated server fence is supported.
