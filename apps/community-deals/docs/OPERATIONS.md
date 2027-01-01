# Local discount operator

This is a POSIX-only, single trusted OS account workflow, not an authenticated multi-user dashboard. Anyone with access to that account can invoke every command. Never expose this CLI or its actor resolver through HTTP. Use an isolated service account and a database directory outside the repository and all document roots.

## Setup and commands

Use Node 22.16+ (the built-in SQLite API is experimental in the tested version).
From the application directory, set DB to an absolute path in a private directory owned by the operator. Create that directory with mode 0700; the database will use mode 0600. Symlinked paths, non-private directories/files and multiply linked database files are rejected. These checks are not a sandbox and assume the directory cannot be concurrently modified by another principal.

```sh
node scripts/operator.mjs "$DB" merchant < merchant.json
node scripts/operator.mjs "$DB" source < source.json
node scripts/operator.mjs "$DB" ingest < candidate.json
node scripts/operator.mjs "$DB" queue </dev/null
node scripts/operator.mjs "$DB" evidence < evidence.json
node scripts/operator.mjs "$DB" review < review.json
node scripts/operator.mjs "$DB" authorize < authorization.json
node scripts/operator.mjs "$DB" audit </dev/null
node scripts/operator.mjs "$DB" stage </dev/null
```

Input records must remain private. The ingest command returns the exact candidate revision. Queue returns the candidate, revision, latest review and authorization; use these to prepare independent review inputs. See DATA_CONTRACTS.md, private-store.mjs and test/operator.test.mjs for field definitions and synthetic examples. Do not treat synthetic records as real offers. Verify merchant permissions and evidence before entering a review or authorization.

Withdraw an offer by appending a review with decision withdrawn, or revoke exclusive authorization by appending active=false. Stage again. Staging prints a PRIVATE intermediate snapshot to stdout and changed/unchanged to stderr. It can contain restricted codes; never publish, log or commit it. Use the canonical repository preparation or release bundle command to project public-only offers, compare against the accepted public artifact, and use the existing release gateway. Queue/audit output is private, never a public artifact.

The CLI has no network collector, no live publisher, no login/session handling, and no per-source external collector isolation. Backup/restore, atomic public deployment, rollback, and production browser QA remain required. Run the local suite with npm --prefix apps/community-deals test from the repository root.

## Authorized merchant JSON imports

Use `node scripts/operator.mjs "$DB" feed < feed.json` for a locally obtained, permitted JSON export. The envelope has exactly schemaVersion (1), sourceId, and rows (maximum 500). Each row has exactly externalId, title, terms, kind, code (null if none), destination, startsAt, endsAt (null if unknown). Use UTC timestamps with milliseconds. See test/feed.test.mjs for fictional fixtures. Source and merchant are resolved from the private registry; the operator must first verify redistribution rights. IDs are derived from source and external ID. Each batch is transactional; duplicate IDs, unapproved destinations, and historical revision replay fail the entire batch. Identical revisions are not rewritten. Missing rows in a feed do not imply withdrawal; explicit review or authorization revocation is required. Import is not approval. No network collection is performed. The trusted local operator selects the source; an eventual remote collector must obtain sourceIds exclusively from server-side authorization, never from the request.

## Backup and restore (local operator)

Use `node scripts/recovery.mjs "$DB" "$BACKUP"` to copy the private SQLite database to a **new** absolute filename in a private, operator-owned directory. Use the same command with the backup as source and a new recovery filename as destination to restore. Never overwrite the active database. The SQLite backup API creates a consistent copy; the tool checks schema version, expected table names, quick_check and foreign keys, and uses mode 0600. A no-overwrite link installs the completed copy. If a command fails after the destination is linked, inspect the destination before retrying. Do not store copies under Git, CI artifacts or web roots. Test the restored file with the operator and stage a snapshot before a supervised service cutover. The tool does not switch the running service to a restored database, encrypt backups, enforce retention or perform remote replication. Those remain operational tasks.

## Package the public page for release

Use `node scripts/package-release.mjs "$DB" "$STAGING_PARENT" </dev/null` to create a fresh local release directory in an existing private, operator-owned directory outside every web root. The operator can optionally provide the prior public snapshot on stdin. The result is a JSON receipt containing the local directory, whether the promotion data changed, and SHA-256/byte counts of exactly five files: index.html, deals.css, deals.mjs, categories.mjs and offers.json. The public data is prepared from the private database via approval, staging and public-only distribution rules; exclusive offers remain private. The checked-in empty data file is not copied. Pending candidates are not published. No private database or diagnostics are copied. Unchanged promotion data keeps its previous canonical serialization, while page assets are packaged again so the release gateway can compare all five hashes. This tool does not upload, deploy, register a route, or verify a live website. Use the existing release gateway and compare the complete manifest before publication. Do not restore an old public snapshot as a rollback without regenerating against current permissions and expiry.

## Equipment-only offer scope

Use the shared catalog in src/public/categories.mjs for offer categories. New production offers must carry a category from the list; review input must explicitly set scopeConfirmed=true after inspecting the exact offer, eligible products, terms, and linked destination. No plants, seeds, plant products, or storewide promotions that include those excluded products. A category label alone does not establish eligibility. Do not approve ambiguous promotions; request an equipment-only restriction from the merchant. The revision hash includes the category, so changes require new evidence and review. Legacy uncategorized records may still be reviewed offline, but release packaging rejects them; import a newly classified revision before release. The category field is an optional extension to the v1 JSON feed shape for compatibility, required for production release. No real offers have been added.

## Initial public route integration

The canonical five browser assets have a checked-in mirror at site/public-route-patch/deals, registered for the existing static public suite on the draft branch. Run node apps/community-deals/scripts/check-public-route.mjs from the repository root to verify the byte-identical mirror, exact public file allowlist, validated public dataset and route owner. This initial release intentionally does not include real offers. Do not upload a nonempty offers.json independently: use the canonical offer update procedure below. Complete the protected release gateway and live browser verification before adding a public navigation link. No separate production publisher is introduced.

## Canonical offer updates (repository-owned snapshot)

The checked-in public snapshot is now the authoritative release input, rather than a separate mutable live upload. Run `node apps/community-deals/scripts/prepare-repository-update.mjs "$DB" > "$PRIVATE_STAGING/next-offers.json"` from a trusted checkout (DB and staging outside the repository and web roots). The command uses the existing private database approval workflow, validates the current canonical and mirrored snapshots, and emits only a classified, projected public snapshot. Review the result and exit status; if changed, copy the exact same bytes into apps/community-deals/src/public/offers.json and site/public-route-patch/deals/offers.json in one reviewed PR. Never commit the database, raw evidence, reviewer identities or unapproved offers. Unchanged input preserves the accepted snapshot. Withdrawals create a newer empty/reduced snapshot; never restore older public JSON as rollback. CI checks exact mirror parity, strict public fields, category, and snapshot generation monotonicity against the PR base. Normal deployments of current main therefore use the accepted public dataset instead of a permanent empty seed file. This does not qualify an older queued production build: the existing gateway must still enforce current-main/release ordering and live verification. No real data or production writes in this milestone.

See ADMIN_HTTP_AND_DISTRIBUTION.md for the private HTTP/dashboard boundary and the restricted offer publication guard.

## Partner registry and offer revalidation

The private offer database now migrates transactionally from schema version 1 to version 2. Take a private backup before upgrading. The recovery utility accepts both versions and verifies version-specific table presence. Opening a restored v1 database with the new application upgrades it.

Admin-only commands: partner, partner-event, partners. Partner domains are normalized and unique; communication events are append-only and external references are unique. The partner list reports due follow-ups. A prospect record or communication event never grants publication permission, and no email is sent automatically. The existing merchant/source permissions remain separate. Use bounded summaries, not raw email bodies or credentials.

Reviewer/admin command: revalidation. Returns a read-only queue of unresolved or soon-expiring offers, using a four-hour lead time and the current verification policy. It does not renew evidence, send messages or publish anything. Schedule only via a trusted operator/gateway; no scheduler has been deployed.

## Reviewed partner import
Prepare a minimal, manually reviewed JSON envelope with schemaVersion:1, batchId, partners and events (at most 100 combined records). Use the exact partner and event contracts in src/domain/partners.mjs. Record verified company domains and stable record IDs; preserve original provider message identifiers as externalRef only when authorized. Never include raw email bodies, passwords, session tokens, coupon codes or attachments in contact notes. Do not infer a merchant grant from a reply.

Run the local operator with partner-import-preview and the envelope on stdin. Review its counts and digest. Then pass {"batch": <the identical envelope>, "digest": "<receipt digest>"} to partner-import-commit. The private dashboard supports the same two steps. The transaction rechecks the digest against the current proposed write set; if it changed, preview again. Existing CRM fields are preserved, identical events are skipped, and conflicting IDs/domains/message references reject the entire batch. The digest binds the proposed import, not a cryptographic human signature; administrative authentication and review remain required.

This importer neither accesses a mailbox nor sends emails, grants offer approval, or publishes data. Real records must be transferred through private authorized infrastructure, not committed to Git.

## Reviewed email intake and promotion leads

Use email-intake-preview with a manually reviewed Gmail summary: schemaVersion:1, provider:"gmail", mailboxAlias (stable private alias, not an email address), messageId (provider record ID), partner:{id,name,domain,contactEmail}, occurredAt (UTC ISO timestamp), outcome and note (minimal summary). The adapter hashes the provider/mailbox/message identity into stable private event and batch IDs. It never fetches Gmail, checks sender authenticity or parses raw mail. Verify the sender, organization and message in the authorized mailbox before preparing the summary. Do not include raw bodies, attachments, credentials or coupon codes in notes.

Review the preview receipt and then submit email-intake-commit with {email:<identical summary>,digest:<receipt digest>}. Existing partner statuses are not overwritten. Initial prospect statuses are derived conservatively from the reviewed outcome; a terms-received record is negotiating, not confirmed. Replaying an identical message does not duplicate history. Conflicting summaries require supervised correction rather than overwriting immutable history.

For a reviewed terms-received event only, the source-scoped collector may submit email-candidate with schemaVersion:1, sourceId, eventId (from the receipt), offerSlot (stable identifier unique within the message) and offer:{title,terms,kind:"exclusive",code,destination,startsAt,endsAt,category}. The registered merchant must be enabled and explicitly include the partner's canonical domain among its destination hosts. The registered merchant source must be enabled with redistribution permission. Only exact HTTPS merchant destinations without credentials, query or fragment are accepted. The result is a private unapproved lead, not evidence, a review, permission or a public offer. Unknown discount amounts must remain unknown; incomplete or ambiguous terms stay in the communications queue rather than being fabricated. Use a separately reviewed public source for genuinely public promotions.

The lead's identity is deterministic per source, event and offer slot. Identical replays are idempotent for candidate storage; conflicting payloads fail. Use the dedicated collector command, not the generic candidate importer. The email message link is provenance to a reviewed CRM summary, not proof of authenticity. Independent approval and current evidence are still mandatory.

No mailbox connector, raw provider response, production credentials, actual email records or live offer codes are included in this milestone. Use private authorized infrastructure for real imports.
