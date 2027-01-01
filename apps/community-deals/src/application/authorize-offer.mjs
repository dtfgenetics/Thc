import { candidateRevision, id, timestamp, VERSION } from '../domain/contracts.mjs';
import { evaluateOffer } from '../domain/verification.mjs';

export const MAX_AGE_MS = 24 * 3600_000;
const denied = reason => ({publish:false,reason});

// All context records MUST come from authenticated private storage, never the importer.
// This is an offline policy boundary, not an authentication or evidence collection service.
export function authorizeOffer(candidate, context, now) {
  let revision;
  try { revision = candidateRevision(candidate); } catch { return denied('invalid-candidate'); }
  const t = timestamp(now);
  if (!Number.isFinite(t)) return denied('invalid-clock');
  const {merchant,source,evidence,review,authorization} = context ?? {};
  if (!source || source.schemaVersion !== VERSION || source.id !== candidate.sourceId || source.merchantId !== candidate.merchantId || source.enabled !== true || source.redistributionAllowed !== true || !['merchant','authorized-feed'].includes(source.kind)) return denied('source-not-authorized');
  if (!evidence || evidence.schemaVersion !== VERSION || !id(evidence.id) || evidence.sourceId !== source.id || evidence.revision !== revision) return denied('evidence-not-bound');
  const observed = timestamp(evidence.verifiedAt);
  if (!Number.isFinite(observed) || observed > t) return denied('invalid-evidence-time');
  if (!review || review.schemaVersion !== VERSION || review.candidateId !== candidate.id || review.revision !== revision || review.evidenceId !== evidence.id || review.decision !== 'approved' || !id(review.actorId) || typeof review.affiliate !== 'boolean' || !Number.isFinite(timestamp(review.decidedAt)) || timestamp(review.decidedAt) < observed || timestamp(review.decidedAt) > t) return denied('review-not-bound');
  if (candidate.category && review.scopeConfirmed !== true) return denied('scope-not-confirmed');
  let authEnd = Infinity;
  if (candidate.kind === 'exclusive') {
    authEnd = timestamp(authorization?.validUntil);
    if (!authorization || authorization.schemaVersion !== VERSION || authorization.merchantId !== candidate.merchantId || authorization.revision !== revision || authorization.active !== true || !Number.isFinite(authEnd) || authEnd <= t) return denied('exclusive-not-authorized');
  }
  const result = evaluateOffer({...candidate,review:'approved',withdrawn:false,evidenceUrl:evidence.url,evidenceType:source.kind,verifiedAt:evidence.verifiedAt,affiliate:review.affiliate,partnerAuthorized:candidate.kind === 'exclusive'},merchant,now,{maxAgeMs:MAX_AGE_MS});
  if (!result.publish) return result;
  const validUntil = new Date(Math.min(observed + MAX_AGE_MS,candidate.endsAt === null ? Infinity : timestamp(candidate.endsAt),authEnd)).toISOString();
  return {publish:true,publicOffer:{...result.publicOffer,validUntil,...(candidate.category?{category:candidate.category}:{})}};
}
