# Engineer onboarding

1. Read the application README, ARCHITECTURE.md, DATA_CONTRACTS.md and upstream-acquisition.md; then read the parent repository START_HERE.md and production standards.
2. Review the active PR and exact branch head before changing anything. Do not create overlapping work or change production navigation.
3. Use Node 22+; run npm --prefix apps/community-deals test from the repository root. No runtime dependencies are required today.
4. Place pure rules in domain, orchestration in application, provider-specific adapters in ingestion, and persistence in storage. Never add a second implementation of verification.
5. Add fictional fixtures, regression cases and contract tests alongside each change. Explicitly test failure behavior. Do not put credentials or live partner data into fixtures.
6. Record any new dependency or copied source, exact version, license, attribution and security review before adoption. Keep changes narrowly scoped and reviewable.
7. Record exact SHA, checks, outstanding blockers and next executable action in the PR. Do not mark a release complete until exact-head checks and live verification succeed.

Naming: kebab-case module and file names, descriptive exports, one responsibility per module. UTC timestamps, stable machine-readable reason codes, explicit versioning for data exchanged across boundaries. Avoid generic helpers that obscure ownership.
