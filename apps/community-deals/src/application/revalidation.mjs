import {authorizeOffer,MAX_AGE_MS} from './authorize-offer.mjs';
import {timestamp} from '../domain/contracts.mjs';
import {isCategory} from '../public/categories.mjs';
// Read-only work queue. Never renew evidence or permissions automatically.
export function planRevalidation(candidates,contexts,now,{leadMs=4*3600000}={}){
  const t=timestamp(now);
  if(!Number.isFinite(t)||!Number.isSafeInteger(leadMs)||leadMs<0||leadMs>MAX_AGE_MS||!Array.isArray(candidates)||!(contexts instanceof Map))throw new TypeError('invalid-revalidation-input');
  const seen=new Set(), tasks=[];
  for(const c of candidates){
    if(seen.has(c.id))throw new TypeError('duplicate-candidate-id');seen.add(c.id);
    const ctx=contexts.get(c.id), result=authorizeOffer(c,ctx,now);
    const decision=ctx?.review?.decision;
    if(decision==='withdrawn'||decision==='rejected'||(c.endsAt!==null&&timestamp(c.endsAt)<=t))continue;
    if(result.publish&&isCategory(c.category)){
      const due=timestamp(result.publicOffer.validUntil);
      if(due<=t+leadMs)tasks.push({id:c.id,merchantId:c.merchantId,reason:'verification-expiring',dueAt:result.publicOffer.validUntil,priority:'soon'});
    }else if(!result.publish&&result.reason==='not-started'){
      continue;
    }else{
      tasks.push({id:c.id,merchantId:c.merchantId,reason:result.publish?'unclassified-offer':result.reason,dueAt:now,priority:'now'});
    }
  }
  return tasks.sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.id.localeCompare(b.id));
}
