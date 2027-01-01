import {createHash} from 'node:crypto';
import {candidateRevision,id,timestamp} from '../domain/contracts.mjs';
import {normalizePartner,normalizePartnerEvent} from '../domain/partners.mjs';

const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const check=(ok,reason)=>{if(!ok)throw new TypeError(reason);};
const hash=(prefix,parts)=>prefix+createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const statusByOutcome=Object.freeze({sent:'contacted',reply:'acknowledged',acknowledged:'acknowledged',bounced:'bounced',declined:'declined',redirected:'acknowledged',interested:'interested','terms-received':'negotiating','follow-up':'contacted',note:'prospect'});

// A human-reviewed summary of one authorized mailbox message, never raw email.
// Mailbox identity is a stable private alias, not the mailbox address or token.
export function normalizeReviewedEmail(input,now){
  check(exact(input,['schemaVersion','provider','mailboxAlias','messageId','partner','occurredAt','outcome','note'])&&input.schemaVersion===1&&input.provider==='gmail'&&id(input.mailboxAlias)&&id(input.messageId)&&Number.isFinite(timestamp(now)),'invalid-email-intake');
  check(exact(input.partner,['id','name','domain','contactEmail'])&&Object.hasOwn(statusByOutcome,input.outcome),'invalid-email-partner');
  const partner=normalizePartner({schemaVersion:1,...input.partner,status:statusByOutcome[input.outcome],nextFollowUpAt:null});
  const externalRef=hash('mail:',[input.provider,input.mailboxAlias,input.messageId]);
  const event=normalizePartnerEvent({schemaVersion:1,id:hash('event:',[externalRef]),partnerId:partner.id,occurredAt:input.occurredAt,channel:'email',outcome:input.outcome,externalRef,note:input.note},now);
  return {schemaVersion:1,batchId:hash('mail-batch:',[externalRef]),partners:[partner],events:[event]};
}

// Derive an immutable candidate identity from the recorded communication.
// It is only a lead. No claimed review, evidence or authorization is accepted.
export function normalizeEmailCandidate(input,{source,merchant,event,partner}){
  check(exact(input,['schemaVersion','sourceId','eventId','offerSlot','offer'])&&input.schemaVersion===1&&id(input.sourceId)&&id(input.eventId)&&id(input.offerSlot),'invalid-email-candidate');
  check(source?.id===input.sourceId&&source.kind==='merchant'&&source.enabled===true&&source.redistributionAllowed===true&&merchant?.id===source.merchantId&&merchant.enabled===true,'source-not-authorized');
  check(event?.id===input.eventId&&event.channel==='email'&&event.outcome==='terms-received'&&typeof event.externalRef==='string'&&/^mail:[a-f0-9]{64}$/.test(event.externalRef)&&partner?.id===event.partnerId&&merchant.hosts.includes(partner.domain),'unverified-email-link');
  const o=input.offer;
  check(exact(o,['title','terms','kind','code','destination','startsAt','endsAt','category']),'invalid-email-offer-fields');
  let u;try{u=new URL(o.destination);}catch{throw new TypeError('unapproved-destination');}
  check(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&merchant.hosts.includes(u.hostname),'unapproved-destination');
  // Email leads default to restricted distribution. A separate reviewed public
  // merchant source is needed for a genuinely public promotion.
  check(o.kind==='exclusive'&&typeof o.code==='string'&&o.code.trim().length>0,'email-offer-must-be-restricted');
  const candidate={schemaVersion:1,id:hash('email-offer:',[source.id,event.id,input.offerSlot]),merchantId:merchant.id,sourceId:source.id,...o};
  const revision=candidateRevision(candidate);
  return {candidate,revision};
}
