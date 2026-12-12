export function exactReviewHash(review, digest) {
  return typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest) &&
    review?.reviewedSha256 === digest;
}

export function reviewBindingError(item, currentDigest) {
  if (item?.reviewInput?.decision !== 'approved') return null;
  if (!exactReviewHash(item.reviewInput, item.candidateSha256)) return 'approval must explicitly identify the reviewed image SHA-256';
  if (!exactReviewHash(item.reviewInput, currentDigest)) return 'reviewed image SHA-256 no longer matches repository raster';
  if (item.machinePreflightPassed !== true) return 'approval requires passed machine preflight';
  if (!(Number(item.evidence?.claimEvidenceCount)>0)) return 'approval requires claim evidence';
  return null;
}
