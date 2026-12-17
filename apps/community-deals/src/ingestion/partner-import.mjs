import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {id,timestamp} from '../domain/contracts.mjs';
import {normalizePartner,normalizePartnerEvent} from '../domain/partners.mjs';

export const MAX_PARTNER_IMPORT=100;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const check=(v,reason)=>{if(!v)throw new TypeError(reason);};
const unique=(rows,key)=>new Set(rows.map(r=>r[key])).size===rows.length;
const canonical=v=>Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]));
const same=(a,b)=>isDeepStrictEqual(a,b);

// Input is a manually reviewed, minimal export, not raw mailbox contents.
// An import creates private prospects/history only, never permissions or offers.
export function planPartnerImport(batch,existing,now){
  check(exact(batch,['schemaVersion','batchId','partners','events'])&&batch.schemaVersion===1&&id(batch.batchId)&&Number.isFinite(timestamp(now)),'invalid-partner-batch');
  check(Array.isArray(batch.partners)&&Array.isArray(batch.events)&&batch.partners.length+batch.events.length>0&&batch.partners.length+batch.events.length<=MAX_PARTNER_IMPORT,'invalid-partner-batch-size');
  const partners=batch.partners.map(normalizePartner).map(canonical).sort((a,b)=>a.id.localeCompare(b.id));
  const events=batch.events.map(e=>normalizePartnerEvent(e,now)).map(canonical).sort((a,b)=>a.id.localeCompare(b.id));
  check(unique(partners,'id')&&unique(partners,'domain')&&unique(events,'id')&&unique(events.filter(e=>e.externalRef!==null),'externalRef'),'duplicate-batch-record');
  const byId=new Map(existing.map(p=>[p.partner.id,p.partner])),byDomain=new Map(existing.map(p=>[p.partner.domain,p.partner.id]));
  const existingEvents=existing.flatMap(p=>p.events);
  const byEvent=new Map(existingEvents.map(e=>[e.id,e])),byRef=new Map(existingEvents.filter(e=>e.externalRef!==null).map(e=>[e.externalRef,e.id]));
  const newPartners=[],newEvents=[],preservedPartners=[],skippedEvents=[];
  for(const p of partners){
    const prior=byId.get(p.id);
    check(!prior||prior.domain===p.domain,'partner-id-conflict');
    check(!byDomain.has(p.domain)||byDomain.get(p.domain)===p.id,'partner-domain-conflict');
    if(prior){preservedPartners.push(p.id);continue;} // Never overwrite live CRM fields.
    newPartners.push(p);byId.set(p.id,p);byDomain.set(p.domain,p.id);
  }
  for(const e of events){
    check(byId.has(e.partnerId),'unknown-partner');
    const prior=byEvent.get(e.id);
    check(!prior||same(canonical(prior),e),'partner-event-conflict');
    check(e.externalRef===null||!byRef.has(e.externalRef)||byRef.get(e.externalRef)===e.id,'partner-reference-conflict');
    if(prior){skippedEvents.push(e.id);continue;}
    newEvents.push(e);
  }
  // Bind both normalized input and the proposed write set; changes between
  // preview and commit require a new preview. No private fields in receipt.
  const digest=createHash('sha256').update(JSON.stringify({batchId:batch.batchId,partners,events,newPartners,newEvents,preservedPartners,skippedEvents})).digest('hex');
  return {digest,newPartners,newEvents,receipt:{batchId:batch.batchId,digest,partnersToCreate:newPartners.length,eventsToCreate:newEvents.length,existingPartners:preservedPartners.length,existingEvents:skippedEvents.length}};
}
