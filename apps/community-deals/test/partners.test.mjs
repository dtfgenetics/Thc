import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openPrivateStore} from '../src/storage/private-store.mjs';
import {copyPrivateDatabase} from '../src/storage/recovery.mjs';
import {createSessionService} from '../src/admin/session-service.mjs';
const now='2026-12-17T12:00:00.000Z';
const partner={schemaVersion:1,id:'p1',name:'Fictional garden tools',domain:'WWW.Example.org',contactEmail:'Contact@Example.org',status:'contacted',nextFollowUpAt:now};
const event={schemaVersion:1,id:'event-1',partnerId:'p1',occurredAt:now,channel:'email',outcome:'reply',externalRef:'fixture-message-1',note:'Fictional reply; no offer authorization.'};
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'deals-partners-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'deals.sqlite');let role='admin';
 const options={actor:()=>({id:'operator',roles:[role],sourceIds:[]}),clock:()=>now};
 const store=openPrivateStore(file,options);chmodSync(file,0o600);t.after(()=>store.close());
 return {store,file,dir,options,setRole:r=>role=r};
}
test('normalized partner identity and due follow-up; duplicate domains rejected',t=>{
 const {store}=setup(t);const p=store.putPartner(partner);
 assert.equal(p.domain,'example.org');assert.equal(p.contactEmail,'contact@example.org');
 assert.throws(()=>store.putPartner({...partner,id:'p2',domain:'example.org'}),/duplicate-partner-domain/);
 assert.throws(()=>store.putPartner({...partner,domain:'other.org'}),/partner-domain-immutable/);
 assert.equal(store.partners()[0].followUpDue,true);
 store.putPartner({...partner,status:'declined'});assert.equal(store.partners()[0].followUpDue,false);
});
test('append-only communication history, duplicate references and invalid records',t=>{
 const {store}=setup(t);store.putPartner(partner);store.recordPartnerEvent(event);
 assert.throws(()=>store.recordPartnerEvent({...event,note:'changed'}),/duplicate-partner-event/);
 assert.throws(()=>store.recordPartnerEvent({...event,id:'new'}),/duplicate-external-reference/);
 assert.throws(()=>store.recordPartnerEvent({...event,id:'new',externalRef:null,partnerId:'unknown'}),/unknown-partner/);
 assert.throws(()=>store.recordPartnerEvent({...event,id:'new',externalRef:null,occurredAt:'2027-01-01T00:00:00.000Z'}),/invalid-partner-event/);
 assert.equal(store.partners()[0].events.length,1);assert.equal(store.audit().length,2);
});
test('partner contact and event data is restricted to admin and never staged',t=>{
 const {store,setRole}=setup(t);store.putPartner(partner);store.recordPartnerEvent(event);
 setRole('reviewer');assert.throws(()=>store.partners(),/forbidden/);assert.throws(()=>store.putPartner(partner),/forbidden/);
 assert.deepEqual(store.revalidation(),[]);
 setRole('publisher');assert.throws(()=>store.partners(),/forbidden/);assert.throws(()=>store.revalidation(),/forbidden/);
 assert.doesNotMatch(store.prepare().release.body,/contact@example|Fictional reply/);
});
test('version 1 migrates transactionally; version 2 backup preserves private history',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'deals-migration-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'legacy.sqlite'),copy=join(dir,'backup.sqlite');
 const opts={actor:()=>({id:'operator',roles:['admin'],sourceIds:[]}),clock:()=>now};
 let store=openPrivateStore(file,opts);store.putMerchant({id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});store.close();
 const old=new DatabaseSync(file);old.exec('DROP TABLE partner_events; DROP TABLE partners; PRAGMA user_version=1;');old.close();chmodSync(file,0o600);
 store=openPrivateStore(file,opts);store.putPartner(partner);store.recordPartnerEvent(event);assert.equal(store.audit()[0].subject,'m');store.close();
 assert.deepEqual(await copyPrivateDatabase(file,copy),{ok:true,schemaVersion:2});
 store=openPrivateStore(copy,opts);try{assert.equal(store.partners()[0].events[0].id,event.id);}finally{store.close();}
});
test('session authorization prevents reviewer access to partner registry',async t=>{
 const {file}=setup(t),token='x'.repeat(43);
 const service=createSessionService({clock:()=>now,lookupSession:()=>({actorId:'reviewer',roles:['reviewer'],sourceIds:[],revoked:false,expiresAt:'2026-12-17T13:00:00.000Z'}),openStore:ctx=>openPrivateStore(file,ctx)});
 await assert.rejects(service.execute({token,command:'partners'}),/forbidden/);
 assert.deepEqual(await service.execute({token,command:'revalidation'}),[]);
});
