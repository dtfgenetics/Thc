# Architecture and module map

Status: proposed modular monolith; offline verification, candidate revision checks, trusted-context policy and snapshot projection are implemented. This is the canonical application source, not the production mirror.

## Data flow
Authorized source -> ingestion adapter -> normalized candidate -> private storage -> authenticated review and evidence -> domain verification -> allowlisted snapshot -> existing THC publication gateway -> public interface. Notifications consume approved publication events, not raw imports.

## Module ownership
| Path | Responsibility | May depend on |
| --- | --- | --- |
| src/domain/ | Pure business rules and public projection | Standard language APIs, domain modules |
| src/application/ | Use cases and orchestration | Domain and application ports |
| src/ingestion/ | Authorized source adapters and normalization | Application ports and schemas |
| src/storage/ | Private persistence and migrations | Application ports |
| src/publication/ | Deterministic, sanitized output | Application and domain |
| src/notifications/ | Deduplicated publication notifications | Approved publication events |
| src/admin/ | Authenticated review and partner management | Application use cases |
| src/public/ | Read-only offer UI | Public schema and snapshot |
| config/sources/ | Non-secret permitted source configuration | Schemas |
| schemas/ | Versioned external and internal contracts | No runtime I/O |
| scripts/ | CLI composition and operational entry points | Application and adapters |
| test/ | Unit, integration, contract and fixture tests | Modules under test |

Do not let domain modules import storage, networking, UI or WordPress. Implement a port before binding an external integration. Use explicit dependency injection and clocks for reproducible tests. Avoid global singleton clients, circular imports, duplicate policy implementations, and direct writes from UI. Keep source-specific parsing out of the domain. Add directories when they contain real functionality.

## Trust boundaries
Imported claims are untrusted. Collector data cannot set review approval, partner authorization, redistribution permission or trusted merchant configuration. Persist original observations separately from normalized candidates and reviewer decisions. Approval is a private, authenticated action tied to evidence and revision. No credentials, private offers, raw emails or agreements in this public repository. Browser and HTTP clients require separately reviewed network protections before use.

## Existing entry points
- src/domain/verification.mjs exports evaluateOffer(offer, merchant, now, options).
- test/verification.test.mjs defines 18 synthetic regression cases.
- npm --prefix apps/community-deals test runs the offline suite.

The current function checks caller-provided assertions; it does not authenticate an approver, prove redistribution rights, or obtain external evidence. It must never be wired directly to arbitrary source payloads. Domain URL checks do not prevent SSRF in collectors. Publication and persistence are not implemented yet.

## Additional implemented entry points
- src/domain/contracts.mjs: candidateRevision and shared version/time validation.
- src/application/authorize-offer.mjs: policy composition; trusted context must be supplied by private storage.
- src/publication/snapshot.mjs: buildSnapshot and activeOffers; output is not a deployment or signed artifact.
- test/publication.test.mjs: 16 additional synthetic regression cases.

The snapshot is a static view; expiry is enforced by the read helper, but a withdrawal requires a new publication. Authentication, persistence, formal schemas, URL sanitization for private tracking tokens, renderer escaping and network protections remain required before any real offer is exposed.

## Next implementation
Finish formal schemas and private persistence, enforce authenticated approval writes and evidence provenance, implement snapshot change detection and revocation publication, then test malformed and adversarial imports. Only after these gates implement the first authorized feed adapter. No production route until registered and release-qualified.
