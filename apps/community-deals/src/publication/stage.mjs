import {isCategory} from '../public/categories.mjs';
// Staging only: input must come from the trusted buildSnapshot pipeline.
// Never pass collector payloads or private context to this module.
const fields = ['id','merchantId','title','kind','terms','code','destination','evidenceUrl','verifiedAt','startsAt','endsAt','affiliate','disclosure','validUntil'];
const time = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v ? Date.parse(v) : NaN;
const text = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 500;
const cleanUrl = v => {
  if (typeof v !== 'string' || v.length > 2048) return false;
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash; } catch { return false; }
};
function project(o, generated) {
  if (!o || !['id','merchantId','title','terms'].every(k => text(o[k])) || !['public','exclusive'].includes(o.kind) || !(o.code === null || text(o.code)) || (o.kind === 'exclusive' && !text(o.code)) || typeof o.affiliate !== 'boolean' || !cleanUrl(o.destination) || !cleanUrl(o.evidenceUrl)) throw new TypeError('unsafe-public-offer');
  const seen = time(o.verifiedAt), start = time(o.startsAt), end = o.endsAt === null ? Infinity : time(o.endsAt), until = time(o.validUntil);
  if (!(seen <= generated && start <= generated && generated < until && until <= seen + 86400000 && until <= end)) throw new TypeError('invalid-public-validity');
  if (Object.hasOwn(o,'category') && !isCategory(o.category)) throw new TypeError('invalid-category');
  return {...Object.fromEntries(fields.map(k => [k,k === 'disclosure' ? (o.affiliate ? 'We may earn a commission from this link.' : null) : o[k]])),...(o.category?{category:o.category}:{})};
}
function normalized(snapshot) {
  const generated = time(snapshot?.generatedAt);
  if (snapshot?.schemaVersion !== 1 || !Number.isFinite(generated) || !Array.isArray(snapshot.offers)) throw new TypeError('invalid-public-snapshot');
  const offers = snapshot.offers.map(o => project(o, generated)).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (new Set(offers.map(o => o.id)).size !== offers.length) throw new TypeError('duplicate-public-id');
  return {schemaVersion:1,generatedAt:snapshot.generatedAt,offers};
}
export function stageSnapshot(snapshot, previous = null) {
  const next = normalized(snapshot);
  let unchanged = false;
  // A previous snapshot containing extra fields must be replaced, not treated as equivalent.
  if (previous) {
    try {
      const prior = normalized(previous);
      unchanged = time(prior.generatedAt) <= time(next.generatedAt) && JSON.stringify(previous) === JSON.stringify(prior) && JSON.stringify(prior.offers) === JSON.stringify(next.offers);
    } catch { /* malformed previous output must be replaced */ }
  }
  return {changed:!unchanged,snapshot:next,body:JSON.stringify(next,null,2)+'\n'};
}
