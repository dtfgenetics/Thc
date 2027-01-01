# Administrative session provisioning (preproduction)

The administrative engine now includes a persistent SQLite session repository and a composition root that connects it to the private offer store. These are server-side modules, not a login page or an HTTP API.

## Trust boundary

- A trusted authentication/provisioning component must establish the real identity and determine roles and source grants before calling `openSessionStore(...).issue(...)`. Do not forward user-provided roles or actor IDs.
- Session tokens are 32 random bytes encoded as base64url; only SHA-256 digests are stored. Deliver raw tokens through a protected channel and never log, commit or put them in a URL.
- Sessions expire at a hard maximum of eight hours; individual and actor-wide revocation are available. Revoke an actor's sessions when privileges change. A request already authorized and executing is not interrupted by revocation.
- Both databases must use separate absolute filenames in an isolated operator-owned POSIX directory with mode 0700, outside Git, web roots and public artifacts. Database files use mode 0600. A compromised service account defeats this boundary.
- Use `openAdministrativeService({sessionFile,offerFile})` on the server. It exposes execute and close only; issue and revoke remain separate trusted operations. It does not expose publisher commands. Publishing still uses the protected release pipeline.
- Do not restore old session databases after an incident: invalidate all sessions and provision new ones instead. The existing offer database recovery workflow does not back up session credentials.

## Required before public deployment

Integrate an approved identity provider, current account status checks, protected session issuance, TLS, secure cookie transport, CSRF and origin validation, rate limits, request size limits, sanitized HTTP errors, audit/monitoring, and browser accessibility and security tests. The session repository does not authenticate a human, implement MFA, expose HTTP, or deliver tokens to a browser. Real production deployment and live offers are outside this milestone.

Run `npm --prefix apps/community-deals test` from the repository root. All integration examples use fictional records.
