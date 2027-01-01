import {id,timestamp} from '../domain/contracts.mjs';

export const partnerSchema=`
CREATE TABLE partners(id TEXT PRIMARY KEY, domain TEXT NOT NULL UNIQUE, body TEXT NOT NULL);
CREATE TABLE partner_events(id TEXT PRIMARY KEY, partner_id TEXT NOT NULL REFERENCES partners(id), external_ref TEXT UNIQUE, body TEXT NOT NULL);
CREATE INDEX partner_events_partner ON partner_events(partner_id);
PRAGMA user_version=2;`;
const statuses=new Set(['prospect','contacted','acknowledged','interested','negotiating','confirmed','declined','bounced','paused']);
const outcomes=new Set(['sent','reply','acknowledged','bounced','declined','redirected','interested','terms-received','follow-up','note']);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const domain=v=>typeof v==='string'&&v.length<=253&&v.split('.').length>=2&&v.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))&&/[a-z]/.test(v.split('.').at(-1));
const email=v=>typeof v==='string'&&v.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/.test(v)&&domain(v.split('@')[1]);
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
export function normalizePartner(p){
  check(exact(p,['schemaVersion','id','name','domain','contactEmail','status','nextFollowUpAt'])&&p.schemaVersion===1&&id(p.id)&&text(p.name,160)&&typeof p.domain==='string'&&statuses.has(p.status),'invalid-partner');
  const normalizedDomain=p.domain.trim().toLowerCase().replace(/^www\./,'');
  const contactEmail=typeof p.contactEmail==='string'?p.contactEmail.trim().toLowerCase():p.contactEmail;
  check(domain(normalizedDomain)&&(contactEmail===null||email(contactEmail))&&(p.nextFollowUpAt===null||Number.isFinite(timestamp(p.nextFollowUpAt))),'invalid-partner-details');
  return {...p,name:p.name.trim(),domain:normalizedDomain,contactEmail};
}
export function normalizePartnerEvent(e,now){
  check(exact(e,['schemaVersion','id','partnerId','occurredAt','channel','outcome','externalRef','note'])&&e.schemaVersion===1&&id(e.id)&&id(e.partnerId)&&Number.isFinite(timestamp(e.occurredAt))&&timestamp(e.occurredAt)<=timestamp(now)&&['email','form','phone','other'].includes(e.channel)&&outcomes.has(e.outcome)&&(e.externalRef===null||id(e.externalRef))&&text(e.note,1000),'invalid-partner-event');
  return {...e,note:e.note.trim()};
}
