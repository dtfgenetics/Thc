# Packaged Public Suite hub verification

The transactional publisher verifies Games, Tools, and Projects against the exact ZIP bytes already hashed for upload. Before any WordPress request, an isolated Python standard-library ZIP reader requires one UTF-8 HTML entry per hub, bounds each entry to 1 MiB, and rejects invalid archives. It never extracts archive paths. The child process has a 60-second timeout and a 20 MiB output limit. Python 3 must be available alongside Node.

The assembler embeds the existing public hub contract implementation into the self-contained publisher after checking the unchanged pinned base hash. Live verification requires each packaged H1 and every internal destination in its main element. Each request rejects redirects, requires HTTP 200 and HTML from the expected route, and has a 20-second timeout. A mismatch follows the existing transactional rollback path before a successful release can finalize.

Run `node --test scripts/test-public-suite-packaged-hubs.mjs` and `node scripts/test-public-hub-contract.mjs`. The regression harness runs the assembled publisher with controlled WordPress adapters, covering preflight before mutation and rollback after stale content. Passing source checks does not establish deployment or verified-live status; those require the protected production workflow and live release evidence.
