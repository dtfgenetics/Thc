import { authorizeOffer } from '../application/authorize-offer.mjs';
import { timestamp, VERSION } from '../domain/contracts.mjs';

// Private context lookup is supplied by the composition root, not by imported records.
export function buildSnapshot(candidates, trustedContexts, now) {
  if (!Array.isArray(candidates) || !(trustedContexts instanceof Map) || !Number.isFinite(timestamp(now))) throw new TypeError('invalid-snapshot-input');
  const seen = new Set(), offers = [], rejected = [];
  for (const candidate of candidates) {
    if (seen.has(candidate?.id)) throw new TypeError('duplicate-candidate-id');
    seen.add(candidate?.id);
    const result = authorizeOffer(candidate,trustedContexts.get(candidate?.id),now);
    if (result.publish) offers.push(result.publicOffer);
    else rejected.push({id:typeof candidate?.id === 'string' ? candidate.id : null,reason:result.reason});
  }
  offers.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {snapshot:{schemaVersion:VERSION,generatedAt:now,offers},rejected};
}

// Only consume a snapshot produced by the trusted publication pipeline.
// A static snapshot cannot reflect revocation until republished; expiry still applies at read time.
export function activeOffers(snapshot, now) {
  const t = timestamp(now), generated = timestamp(snapshot?.generatedAt);
  if (snapshot?.schemaVersion !== VERSION || !Number.isFinite(t) || !Number.isFinite(generated) || generated > t || !Array.isArray(snapshot.offers)) return [];
  return snapshot.offers.filter(offer => Number.isFinite(timestamp(offer?.validUntil)) && timestamp(offer.validUntil) > t && timestamp(offer.startsAt) <= t);
}
