import { DatabaseSync } from 'node:sqlite';
import { candidateRevision, id, timestamp } from '../domain/contracts.mjs';
import { prepareRelease } from '../publication/prepare-release.mjs';
import { isAbsolute } from 'node:path';
import {normalizeFeed} from '../ingestion/merchant-feed.mjs';
import {partnerSchema,normalizePartner,normalizePartnerEvent} from '../domain/partners.mjs';
import {planRevalidation} from '../application/revalidation.mjs';
import {planPartnerImport} from '../ingestion/partner-import.mjs';
import {normalizeReviewedEmail,normalizeEmailCandidate} from '../ingestion/email-intake.mjs';

// Offline adapter. Actor identity must be resolved by a trusted server-side composition root.
// A caller-supplied actor is NOT authentication. Keep database outside Git and public web roots.
const schema = `
CREATE TABLE merchants(id TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE sources(id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL REFERENCES merchants(id), body TEXT NOT NULL);
CREATE TABLE revisions(revision TEXT PRIMARY KEY, candidate_id TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES sources(id), body TEXT NOT NULL);
CREATE TABLE candidates(id TEXT PRIMARY KEY, revision TEXT NOT NULL REFERENCES revisions(revision));
CREATE TABLE evidence(id TEXT PRIMARY KEY, revision TEXT NOT NULL REFERENCES revisions(revision), body TEXT NOT NULL);
CREATE TABLE reviews(seq INTEGER PRIMARY KEY, revision TEXT NOT NULL REFERENCES revisions(revision), evidence_id TEXT NOT NULL REFERENCES evidence(id), body TEXT NOT NULL);
CREATE TABLE authorizations(seq INTEGER PRIMARY KEY, revision TEXT NOT NULL REFERENCES revisions(revision), body TEXT NOT NULL);
CREATE TABLE audit(seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, at TEXT NOT NULL);
PRAGMA user_version=1;`;
const requireValue = (condition, reason) => { if (!condition) throw new TypeError(reason); };
const encode = x => JSON.stringify(x);
const decode = row => row ? JSON.parse(row.body) : undefined;
const host = v => typeof v === 'string' && /^[a-z0-9.-]+$/.test(v) && v.includes('.') && !v.startsWith('.') && !v.endsWith('.');
const has = (v,role) => v && id(v.id) && Array.isArray(v.roles) && v.roles.includes(role);
export function openPrivateStore(filename, { actor, clock }) {
  requireValue(filename === ':memory:' || isAbsolute(filename), 'absolute-private-path-required');
  requireValue(typeof actor === 'function' && typeof clock === 'function','trusted-context-required');
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
  try {
    db.exec('BEGIN IMMEDIATE');
    const v=db.prepare('PRAGMA user_version').get().user_version;
    if(v===0)db.exec(schema);
    else requireValue(v===1||v===2,'unsupported-storage-version');
    if(v<2)db.exec(partnerSchema);
    db.exec('COMMIT');
  } catch(e){try{db.exec('ROLLBACK')}finally{db.close()}throw e;}
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  const get=(sql,...args)=>db.prepare(sql).get(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const now=()=>{const t=clock();requireValue(Number.isFinite(timestamp(t)),'invalid-clock');return t;};
  function write(role,action,subject,work){
    const a=actor();requireValue(has(a,role),'forbidden');const t=now();requireValue(id(subject)||/^[a-f0-9]{64}$/.test(subject),'invalid-subject');
    db.exec('BEGIN IMMEDIATE');
    try{const result=work(t,a.id,a);run('INSERT INTO audit(actor,action,subject,at) VALUES(?,?,?,?)',a.id,action,subject,t);db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  function revisionRecord(revision){const r=decode(get('SELECT body FROM revisions WHERE revision=?',revision));requireValue(r,'unknown-revision');return r;}
  function ingestCandidate(c){
      const revision=candidateRevision(c),s=decode(get('SELECT body FROM sources WHERE id=?',c.sourceId));
      requireValue(s?.enabled===true&&s.merchantId===c.merchantId,'source-not-authorized');
      const prior=get('SELECT r.source_id,r.revision FROM candidates c JOIN revisions r ON r.revision=c.revision WHERE c.id=?',c.id);requireValue(!prior||prior.source_id===c.sourceId,'candidate-source-immutable');
      requireValue(!prior||prior.revision===revision||!get('SELECT revision FROM revisions WHERE revision=?',revision),'historical-revision-replay');
      if(prior?.revision===revision)return {revision,changed:false};
      run('INSERT OR IGNORE INTO revisions VALUES(?,?,?,?)',revision,c.id,c.sourceId,encode(c));
      run('INSERT INTO candidates VALUES(?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision',c.id,revision);return {revision,changed:true};
  }
  function readContexts(){const candidates=[],contexts=new Map();for(const row of all('SELECT r.revision,r.body FROM candidates c JOIN revisions r ON r.revision=c.revision ORDER BY c.id')){
        const c=decode(row),revision=row.revision,review=decode(get('SELECT body FROM reviews WHERE revision=? ORDER BY seq DESC LIMIT 1',revision));
        candidates.push(c);contexts.set(c.id,{merchant:decode(get('SELECT body FROM merchants WHERE id=?',c.merchantId)),source:decode(get('SELECT body FROM sources WHERE id=?',c.sourceId)),review,evidence:review?decode(get('SELECT body FROM evidence WHERE id=?',review.evidenceId)):undefined,authorization:decode(get('SELECT body FROM authorizations WHERE revision=? ORDER BY seq DESC LIMIT 1',revision))});
      }return {candidates,contexts};}
  function applyPartnerPlan(plan){
    for(const p of plan.newPartners)run('INSERT INTO partners VALUES(?,?,?)',p.id,p.domain,encode(p));
    for(const e of plan.newEvents)run('INSERT INTO partner_events VALUES(?,?,?,?)',e.id,e.partnerId,e.externalRef,encode(e));
    return plan.receipt;
  }
  function readPartners(){
    return all('SELECT body FROM partners ORDER BY domain').map(row=>{
      const partner=decode(row),events=all('SELECT body FROM partner_events WHERE partner_id=? ORDER BY id',partner.id).map(decode);
      return {partner,events};
    });
  }
  return Object.freeze({
    putMerchant(m){return write('admin','merchant',m?.id,()=>{
      requireValue(id(m.id)&&typeof m.enabled==='boolean'&&[m.hosts,m.evidenceHosts].every(a=>Array.isArray(a)&&a.length>0&&a.every(host)),'invalid-merchant');
      run('INSERT INTO merchants VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',m.id,encode({id:m.id,enabled:m.enabled,hosts:m.hosts,evidenceHosts:m.evidenceHosts}));
    });},
    putSource(s){return write('admin','source',s?.id,()=>{
      requireValue(s.schemaVersion===1&&id(s.id)&&id(s.merchantId)&&typeof s.enabled==='boolean'&&typeof s.redistributionAllowed==='boolean'&&['merchant','authorized-feed'].includes(s.kind),'invalid-source');
      const old=get('SELECT merchant_id FROM sources WHERE id=?',s.id);requireValue(!old||old.merchant_id===s.merchantId,'source-merchant-immutable');
      run('INSERT INTO sources VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',s.id,s.merchantId,encode({schemaVersion:1,id:s.id,merchantId:s.merchantId,enabled:s.enabled,redistributionAllowed:s.redistributionAllowed,kind:s.kind}));
    });},
    ingest(c){return write('collector','candidate',c?.id,(_t,_actorId,a)=>{requireValue(Array.isArray(a.sourceIds)&&a.sourceIds.includes(c.sourceId),'source-scope-forbidden');requireValue(typeof c.id==='string'&&!c.id.startsWith('email-offer:'),'reserved-candidate-id');return ingestCandidate(c).revision;});},
    importFeed(batch){
      requireValue(batch?.schemaVersion===1&&Object.keys(batch).length===3&&Object.hasOwn(batch,'rows'),'invalid-feed-envelope');
      return write('collector','feed-import',batch.sourceId,(_t,_actorId,a)=>{
        requireValue(Array.isArray(a.sourceIds)&&a.sourceIds.includes(batch.sourceId),'source-scope-forbidden');
        const source=decode(get('SELECT body FROM sources WHERE id=?',batch.sourceId));
        const candidates=normalizeFeed(source,batch.rows);
        const merchant=decode(get('SELECT body FROM merchants WHERE id=?',source.merchantId));
        requireValue(merchant?.enabled===true,'merchant-not-approved');
        const records=candidates.map(c=>{
          let u;try{u=new URL(c.destination)}catch{throw new TypeError('unapproved-destination')}
          requireValue(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&merchant.hosts.includes(u.hostname),'unapproved-destination');
          return {id:c.id,...ingestCandidate(c)};
        });
        return {received:records.length,changed:records.filter(r=>r.changed).length,records};
      });
    },
    recordEvidence(e){return write('reviewer','evidence',e?.id,(t)=>{
      const c=revisionRecord(e.revision);requireValue(e.schemaVersion===1&&id(e.id)&&e.sourceId===c.sourceId&&Number.isFinite(timestamp(e.verifiedAt))&&timestamp(e.verifiedAt)<=timestamp(t)&&typeof e.url==='string','invalid-evidence');
      run('INSERT INTO evidence VALUES(?,?,?)',e.id,e.revision,encode({schemaVersion:1,id:e.id,revision:e.revision,sourceId:e.sourceId,verifiedAt:e.verifiedAt,url:e.url}));
    });},
    review(r){return write('reviewer','review',r?.candidateId,(t,actorId)=>{
      const c=revisionRecord(r.revision),e=decode(get('SELECT body FROM evidence WHERE id=?',r.evidenceId));
      requireValue(c.id===r.candidateId&&e?.revision===r.revision&&timestamp(e.verifiedAt)<=timestamp(t)&&['approved','withdrawn','rejected'].includes(r.decision)&&typeof r.affiliate==='boolean'&&(!c.category||r.decision!=='approved'||r.scopeConfirmed===true),'invalid-review');
      run('INSERT INTO reviews(revision,evidence_id,body) VALUES(?,?,?)',r.revision,r.evidenceId,encode({schemaVersion:1,candidateId:c.id,revision:r.revision,evidenceId:e.id,decision:r.decision,affiliate:r.affiliate,actorId,decidedAt:t,...(c.category?{scopeConfirmed:r.scopeConfirmed===true}:{})}));
    });},
    authorize(a){return write('admin','authorization',a?.revision,(t)=>{
      const c=revisionRecord(a.revision);requireValue(c.kind==='exclusive'&&a.merchantId===c.merchantId&&typeof a.active==='boolean'&&Number.isFinite(timestamp(a.validUntil))&&(!a.active||timestamp(a.validUntil)>timestamp(t)),'invalid-authorization');
      run('INSERT INTO authorizations(revision,body) VALUES(?,?)',a.revision,encode({schemaVersion:1,revision:a.revision,merchantId:c.merchantId,active:a.active,validUntil:a.validUntil}));
    });},
    prepare(previous=null){
      requireValue(has(actor(),'publisher'),'forbidden');const t=now();db.exec('BEGIN');
      try{const {candidates,contexts}=readContexts();const result=prepareRelease(candidates,contexts,t,previous);db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
    },
    revalidation(){
      const a=actor();requireValue(has(a,'admin')||has(a,'reviewer'),'forbidden');const t=now();
      db.exec('BEGIN');
      try{const {candidates,contexts}=readContexts();const tasks=planRevalidation(candidates,contexts,t);db.exec('COMMIT');return tasks;}catch(e){db.exec('ROLLBACK');throw e;}
    },
    putPartner(p){return write('admin','partner',p?.id,()=>{
      const record=normalizePartner(p),prior=get('SELECT domain FROM partners WHERE id=?',record.id);
      requireValue(!prior||prior.domain===record.domain,'partner-domain-immutable');
      const duplicate=get('SELECT id FROM partners WHERE domain=?',record.domain);
      requireValue(!duplicate||duplicate.id===record.id,'duplicate-partner-domain');
      run('INSERT INTO partners VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',record.id,record.domain,encode(record));
      return record;
    });},
    recordPartnerEvent(e){return write('admin','partner-event',e?.id,(t)=>{
      const event=normalizePartnerEvent(e,t);
      requireValue(get('SELECT id FROM partners WHERE id=?',event.partnerId),'unknown-partner');
      requireValue(!get('SELECT id FROM partner_events WHERE id=?',event.id),'duplicate-partner-event');
      if(event.externalRef!==null)requireValue(!get('SELECT id FROM partner_events WHERE external_ref=?',event.externalRef),'duplicate-external-reference');
      run('INSERT INTO partner_events VALUES(?,?,?,?)',event.id,event.partnerId,event.externalRef,encode(event));return event;
    });},
    previewPartnerImport(batch){
      requireValue(has(actor(),'admin'),'forbidden');const t=now();db.exec('BEGIN');
      try{const plan=planPartnerImport(batch,readPartners(),t);db.exec('COMMIT');return plan.receipt;}catch(e){db.exec('ROLLBACK');throw e;}
    },
    commitPartnerImport(input){
      requireValue(input&&Object.keys(input).length===2&&Object.hasOwn(input,'batch')&&typeof input.digest==='string'&&/^[a-f0-9]{64}$/.test(input.digest),'invalid-import-commit');
      return write('admin','partner-import',input.batch?.batchId,(t)=>{
        const plan=planPartnerImport(input.batch,readPartners(),t);
        requireValue(plan.digest===input.digest,'stale-import-preview');
        return applyPartnerPlan(plan);
      });
    },
    previewEmailIntake(input){
      requireValue(has(actor(),'admin'),'forbidden');const t=now();db.exec('BEGIN');
      try{const batch=normalizeReviewedEmail(input,t),plan=planPartnerImport(batch,readPartners(),t);db.exec('COMMIT');return {...plan.receipt,eventId:batch.events[0].id};}catch(e){db.exec('ROLLBACK');throw e;}
    },
    commitEmailIntake(input){
      requireValue(input&&Object.keys(input).length===2&&Object.hasOwn(input,'email')&&typeof input.digest==='string'&&/^[a-f0-9]{64}$/.test(input.digest),'invalid-email-commit');
      const subject=normalizeReviewedEmail(input.email,now()).batchId;
      return write('admin','email-intake',subject,(t)=>{
        const batch=normalizeReviewedEmail(input.email,t),plan=planPartnerImport(batch,readPartners(),t);
        requireValue(plan.digest===input.digest,'stale-import-preview');
        return {...applyPartnerPlan(plan),eventId:batch.events[0].id};
      });
    },
    ingestEmailCandidate(input){
      return write('collector','email-candidate',input?.eventId,(_t,_actorId,a)=>{
        requireValue(Array.isArray(a.sourceIds)&&a.sourceIds.includes(input.sourceId),'source-scope-forbidden');
        const source=decode(get('SELECT body FROM sources WHERE id=?',input.sourceId));
        const merchant=source&&decode(get('SELECT body FROM merchants WHERE id=?',source.merchantId));
        const event=decode(get('SELECT body FROM partner_events WHERE id=?',input.eventId));
        const partner=event&&decode(get('SELECT body FROM partners WHERE id=?',event.partnerId));
        const {candidate,revision}=normalizeEmailCandidate(input,{source,merchant,event,partner});
        const prior=get('SELECT revision FROM candidates WHERE id=?',candidate.id);
        requireValue(!prior||prior.revision===revision,'email-candidate-conflict');
        return {id:candidate.id,...ingestCandidate(candidate)};
      });
    },
    partners(){
      requireValue(has(actor(),'admin'),'forbidden');const t=now();
      return all('SELECT body FROM partners ORDER BY domain').map(row=>{
        const partner=decode(row),events=all('SELECT body FROM partner_events WHERE partner_id=? ORDER BY id',partner.id).map(decode).sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt)||a.id.localeCompare(b.id));
        const due=partner.nextFollowUpAt!==null&&timestamp(partner.nextFollowUpAt)<=timestamp(t)&&!['declined','paused','bounced'].includes(partner.status);
        return {partner,events,followUpDue:due};
      });
    },
    queue(){
      const a=actor();requireValue(has(a,'admin')||has(a,'reviewer'),'forbidden');
      return all('SELECT r.revision,r.body FROM candidates c JOIN revisions r ON r.revision=c.revision ORDER BY c.id').map(row=>({candidate:decode(row),revision:row.revision,review:decode(get('SELECT body FROM reviews WHERE revision=? ORDER BY seq DESC LIMIT 1',row.revision))??null,authorization:decode(get('SELECT body FROM authorizations WHERE revision=? ORDER BY seq DESC LIMIT 1',row.revision))??null}));
    },
    audit(){requireValue(has(actor(),'admin'),'forbidden');return all('SELECT actor,action,subject,at FROM audit ORDER BY seq');},
    close(){db.close();}
  });
}
