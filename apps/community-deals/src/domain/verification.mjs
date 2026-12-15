// Offline policy spike. No network requests, real promotions or upstream code.
const timestamp = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v ? Date.parse(v) : NaN;
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 500;
const permitted = (v, hosts) => {
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && !u.port && hosts.includes(u.hostname); } catch { return false; }
};
export function evaluateOffer(offer, merchant, now, {maxAgeMs = 24 * 3600_000} = {}) {
  const reject = reason => ({publish: false, reason});
  const t = timestamp(now);
  if (!Number.isFinite(t) || !Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return reject('invalid-policy-clock');
  if (!offer || !merchant || merchant.enabled !== true || !text(merchant.id) || offer.merchantId !== merchant.id || !Array.isArray(merchant.hosts) || !Array.isArray(merchant.evidenceHosts)) return reject('merchant-not-approved');
  if (!text(offer.id) || !text(offer.title) || !text(offer.terms) || !['public','exclusive'].includes(offer.kind)) return reject('invalid-record');
  if (offer.review !== 'approved' || offer.withdrawn !== false) return reject('not-approved-or-withdrawn');
  if (!permitted(offer.destination, merchant.hosts) || !permitted(offer.evidenceUrl, merchant.evidenceHosts)) return reject('unapproved-url');
  if (!['merchant','authorized-feed'].includes(offer.evidenceType)) return reject('untrusted-evidence');
  const seen = timestamp(offer.verifiedAt), starts = timestamp(offer.startsAt), ends = offer.endsAt === null ? null : timestamp(offer.endsAt);
  if (!Number.isFinite(seen) || !Number.isFinite(starts) || (ends !== null && (!Number.isFinite(ends) || ends <= starts)) || seen > t) return reject('invalid-dates');
  if (starts > t) return reject('not-started');
  if (ends !== null && ends <= t) return reject('expired');
  if (t - seen >= maxAgeMs) return reject('stale-evidence');
  if (offer.kind === 'exclusive' && (offer.partnerAuthorized !== true || !text(offer.code))) return reject('exclusive-not-authorized');
  if (typeof offer.affiliate !== 'boolean' || (offer.code != null && !text(offer.code))) return reject('invalid-disclosure-or-code');
  // Intentionally allowlist public fields; do not serialize private reviewer notes or credentials.
  return {publish:true, publicOffer:{id:offer.id,merchantId:merchant.id,title:offer.title,kind:offer.kind,terms:offer.terms,code:offer.code ?? null,destination:offer.destination,evidenceUrl:offer.evidenceUrl,verifiedAt:offer.verifiedAt,startsAt:offer.startsAt,endsAt:offer.endsAt,affiliate:offer.affiliate,disclosure:offer.affiliate ? 'We may earn a commission from this link.' : null}};
}
