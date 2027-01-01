# Private storage: operations and security

The offline adapter in src/storage/private-store.mjs uses Node 22.16's experimental built-in SQLite API. This is a dependency-free prototype choice, not a final production runtime qualification. No database or live partner data is committed.

## Roles and trust
- admin: configure merchant/source permissions, record or revoke exclusive authorization, inspect audit records.
- collector: submit strictly shaped candidates. Cannot configure permissions or grant review.
- reviewer: record evidence and append review decisions.
- publisher: stage a public snapshot from private records, without access to audit or approval writes.

The injected actor resolver must be supplied by a trusted server authentication layer. It is not a login mechanism, and no HTTP route should pass a client-supplied actor or role. Implement per-source collector scoping, least privilege, session security, CSRF defenses and server-side authorization before production. Store evidence provenance and source redistribution agreements privately; evidence fields alone are not proof of verification.

## Storage and recovery
Use an absolute database path in a private directory outside Git and every web document root, owned by the service account with restrictive filesystem permissions. The adapter does not enforce ownership, symlink checks, or deployment filesystem isolation. Configure those at the service boundary. Never place SQLite or its sidecar files in a publicly served directory or upload them as CI artifacts.

Schema version 1 is initialized transactionally; unsupported schema versions fail closed. Writes use transactions and prepared statements; evidence IDs and historical revisions are immutable through the adapter. Audit entries are appended with successful writes; the database is not a tamper-proof log. Latest review and authorization decisions are selected by sequence. Historical revision replay is blocked; legitimate reversion needs a new reviewed revision strategy. Backups, restore drills, migration upgrades, concurrency/load qualification and audit retention remain outstanding.

## Publication
prepare().release.body is a PRIVATE intermediate snapshot, potentially containing restricted offers. Only the public-only repository preparation and release bundle outputs are eligible for public distribution. Rejection diagnostics and audit data remain private. Revocation stages a replacement dataset; existing public copies persist until the release gateway actually publishes the replacement. Read-time expiration remains in force. No production writes or live offer ingestion are enabled.

## Local checks
Run node --test test/private-store.test.mjs from the app directory. All test records are fictional.

## Local operator boundary

The local CLI checks private POSIX directory ownership and mode, rejects symlinked and multiply linked database paths, and creates files with a restrictive umask. It trusts a single local OS account and does not independently authenticate human users or isolate roles from each other. It must never be exposed as an HTTP handler. See OPERATIONS.md. Production isolation and multi-user security remain outstanding.

## Feed import boundary

Both single and batch collector writes require sourceIds from the trusted actor resolver. The batch adapter also checks redistribution permission, enabled merchant and exact destination hosts; no network request is made. The local CLI explicitly trusts its OS account to select a source. Remote service code must not derive sourceIds from incoming records or requests. Single manual candidate ingestion remains provisional and all public release checks still apply. Missing feed rows do not authorize withdrawal; revocation and freshness controls remain separate.

## Recovery boundary

Recovery uses the same local POSIX private-path checks as the operator. It only copies to a previously absent destination and verifies the expected schema version/table names plus SQLite integrity/foreign keys. This is not a complete schema validator, encrypted backup service, or production disaster recovery plan. Trusted filesystem isolation, backup retention, and supervised cutover remain mandatory.

See ADMIN_HTTP_AND_DISTRIBUTION.md for transport and public-distribution controls. All exclusive codes are excluded from the public release until authenticated member delivery is available.
