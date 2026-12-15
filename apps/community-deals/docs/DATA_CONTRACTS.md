# Data contracts and state

Current interface: evaluateOffer(offer, merchant, now, {maxAgeMs}) returns either {publish:false, reason} or {publish:true, publicOffer}. See source and tests for exact fields; this offline API is provisional.

## Required separation in the next version
- Source: configured ID, allowed domains, authorization/redistribution scope, rate limits and enabled flag; configured by administrator.
- Observation: source ID, external ID, observed time, payload hash and private evidence reference; immutable after ingestion.
- Candidate: normalized merchant/product ID, offer kind, terms, dates, code, destination and provenance; never includes authority to publish.
- Review: candidate revision, evidence IDs, authenticated actor, decision, decision time and reason; private.
- Partnership authorization: merchant, authorized scope, validity, permitted public code and disclosure; private except explicit allowed projection.
- Public offer: versioned, allowlisted display fields; no private evidence payloads, credentials or reviewer identifiers.
- Price observation (later): currency, amount in integer minor units, variant, quantity, region, condition, timestamp and source.

Lifecycle: candidate -> pending review -> approved -> eligible -> published. Expired, withdrawn, rejected or stale records are ineligible regardless of earlier approval. Material changes invalidate the associated approval. A fresh observation alone cannot grant approval. Unknown expiry must remain unknown and subject to a freshness deadline. All comparisons use explicit UTC clocks.

Version and validate contracts before real integration. Add uniqueness constraints, immutable observation IDs, deterministic rejection reasons and evidence-to-revision binding. Do not treat synthetic fixtures as live data.
