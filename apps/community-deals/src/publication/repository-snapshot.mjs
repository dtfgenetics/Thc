import {isDeepStrictEqual} from 'node:util';
import {timestamp} from '../domain/contracts.mjs';
import {isCategory} from '../public/categories.mjs';
import {stageSnapshot} from './stage.mjs';

// Validation is deliberately strict: reject private or unknown fields, rather than
// silently stripping them. This checks structure, not the authenticity of a merchant.
export function validateRepositorySnapshot(snapshot){
  const normalized=stageSnapshot(snapshot).snapshot;
  if(!isDeepStrictEqual(snapshot,normalized))throw new Error('noncanonical-public-snapshot');
  if(normalized.offers.some(o=>o.kind!=='public'))throw new Error('restricted-offer-in-public-snapshot');
  if(normalized.offers.some(o=>!isCategory(o.category)))throw new Error('unclassified-offer');
  return normalized;
}

// Exclusive authorization alone does not grant unrestricted distribution.
 // Until an authenticated member delivery path exists, keep all exclusive
 // offers in private storage. Filtering is done before public artifact creation.
export function publicDistributionSnapshot(snapshot){
  const normalized=stageSnapshot(snapshot).snapshot;
  return validateRepositorySnapshot({...normalized,offers:normalized.offers.filter(o=>o.kind==='public')});
}

// Compare Git's previously accepted public data with a newly staged private-store release.
// Expired historical records remain structurally valid; the browser hides them at read time.
export function planRepositorySnapshot(previous,next,now){
  const prior=validateRepositorySnapshot(previous),candidate=validateRepositorySnapshot(next);
  const t=timestamp(now),a=timestamp(prior.generatedAt),b=timestamp(candidate.generatedAt);
  if(!Number.isFinite(t)||a>t||b>t)throw new Error('future-snapshot');
  if(b<a)throw new Error('stale-snapshot');
  if(isDeepStrictEqual(prior.offers,candidate.offers))return {changed:false,snapshot:prior,body:JSON.stringify(prior,null,2)+'\n'};
  if(b<=a)throw new Error('snapshot-version-not-advanced');
  return {changed:true,snapshot:candidate,body:JSON.stringify(candidate,null,2)+'\n'};
}

// Git review guard: any change, including a withdrawal to an empty array, needs a
// newer generatedAt. Unchanged bytes are allowed for normal website releases.
export function assertSnapshotSuccessor(previous,next){
  const prior=validateRepositorySnapshot(previous),candidate=validateRepositorySnapshot(next);
  if(isDeepStrictEqual(prior,candidate))return;
  if(timestamp(candidate.generatedAt)<=timestamp(prior.generatedAt))throw new Error('snapshot-version-not-advanced');
}
