# Data contracts and state

Current interface: evaluateOffer(offer, merchant, now, {maxAgeMs}) returns either {publish:false, reason} or {publish:true, publicOffer}. See source and tests for exact fields; this offline API is provisional.

## Implemented offline v1

- `src/domain/contracts.mjs`: strict candidate shape, schemaVersion=1, UTC timestamps and SHA-256 revision computed from a fixed set of material fields.
- `src/application/authorize-offer.mjs`: requires independent source permission, evidence bound to candidate revision, review bound to evidence, and current revision-specific authorization for exclusive offers. Context is trusted by contract; the private authenticated storage boundary is not implemented.
- `src/publication/snapshot.mjs`: sorts public offers by ID, rejects duplicate candidate IDs, separates rejection details from public output and sets a public validity deadline equal to the earliest of 24-hour evidence freshness, stated expiry and exclusive authorization expiry. Consumers must filter with activeOffers using an explicit UTC clock. Revocations require republishing; no public route exists yet.

These are executable runtime contracts, not complete JSON Schema definitions or database constraints. Source and review identities must be resolved server-side. No raw provider payload may be passed as trusted context.

## Required separation for persistent integration
- Source: configured ID, allowed domains, authorization/redistribution scope, rate limits and enabled flag; configured by administrator.
- Observation: source ID, external ID, observed time, payload hash and private evidence reference; immutable after ingestion.
- Candidate: normalized merchant/product ID, offer kind, terms, dates, code, destination and provenance; never includes authority to publish.
- Review: candidate revision, evidence IDs, authenticated actor, decision, decision time and reason; private.
- Partnership authorization: merchant, authorized scope, validity, permitted public code and disclosure; private except explicit allowed projection.
- Public offer: versioned, allowlisted display fields; no private evidence payloads, credentials or reviewer identifiers.
- Price observation (later): currency, amount in integer minor units, variant, quantity, region, condition, timestamp and source.

Lifecycle: candidate -> pending review -> approved -> eligible -> published. Expired, withdrawn, rejected or stale records are ineligible regardless of earlier approval. Material changes invalidate the associated approval. A fresh observation alone cannot grant approval. Unknown expiry must remain unknown and subject to a freshness deadline. All comparisons use explicit UTC clocks.

Version and validate contracts before real integration. Add uniqueness constraints, immutable observation IDs, deterministic rejection reasons and evidence-to-revision binding. Do not treat synthetic fixtures as live data.
