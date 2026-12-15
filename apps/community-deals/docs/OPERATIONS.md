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

Withdraw an offer by appending a review with decision withdrawn, or revoke exclusive authorization by appending active=false. Stage again. To compare against an existing published artifact, pass its JSON on stdin to stage. Staging prints public JSON only to stdout and changed/unchanged to stderr; do not publish when unchanged. Do not redirect output directly over a live public file: stage privately, verify successful exit and use the existing release gateway. Queue/audit output is private, never a public artifact.

The CLI has no network collector, no live publisher, no login/session handling, and no per-source external collector isolation. Backup/restore, atomic public deployment, rollback, and production browser QA remain required. Run the local suite with npm --prefix apps/community-deals test from the repository root.
