import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openSessionStore} from '../src/admin/session-store.mjs';
import {openAdministrativeService} from '../src/admin/administrative-service.mjs';
import {createAdminHttpHandler,createLocalRateLimit,ADMIN_PATH} from '../src/admin/http-handler.mjs';

const origin='https://admin.example.org';
const start='2026-12-17T12:00:00.000Z';
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'deals-admin-e2e-'));
  let now=start;
  const clock=()=>now,sessionFile=join(dir,'sessions.sqlite'),offerFile=join(dir,'offers.sqlite');
  const sessions=openSessionStore(sessionFile,{clock});
  const service=openAdministrativeService({sessionFile,offerFile,clock});
  const handle=createAdminHttpHandler({origin,service,allowRequest:createLocalRateLimit({limit:100,clock:()=>Date.parse(now)})});
  t.after(()=>{service.close();sessions.close();rmSync(dir,{recursive:true,force:true});});
  const issue=(roles,sourceIds=[],ttlMs=3600000)=>sessions.issue({actorId:'fixture-'+roles.join('-'),roles,sourceIds,ttlMs});
  const request=async(token,command,input=null)=>{
    const result=await handle(new Request(origin+ADMIN_PATH,{method:'POST',headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({command,input})}),{clientKey:'fixture-client'});
    return {status:result.status,headers:result.headers,body:await result.json()};
  };
  return {sessions,sessionFile,offerFile,issue,request,advance:v=>now=v};
}
const merchant={id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']};
const source={schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'};
const candidate={schemaVersion:1,id:'demo',merchantId:'m',sourceId:'s',title:'Fictional garden container',terms:'Fixture only',kind:'public',category:'containers',code:null,destination:'https://example.org/tool',startsAt:start,endsAt:null};
async function seed(x){
  const admin=x.issue(['admin']),collector=x.issue(['collector'],['s']),reviewer=x.issue(['reviewer']);
  assert.equal((await x.request(admin.token,'merchant',merchant)).status,200);
  assert.equal((await x.request(admin.token,'source',source)).status,200);
  const imported=await x.request(collector.token,'ingest',candidate);
  assert.equal(imported.status,200);
  const revision=imported.body.result;
  assert.equal(typeof revision,'string');
  return {admin,collector,reviewer,revision};
}
test('real HTTP adapter, session database and private offer database support independent review',async t=>{
  const x=setup(t),{admin,collector,reviewer,revision}=await seed(x);
  assert.equal((await x.request(collector.token,'review',{candidateId:'demo',revision,evidenceId:'e1',decision:'approved',affiliate:false,scopeConfirmed:true})).status,403);
  const queue=await x.request(reviewer.token,'queue');
  assert.equal(queue.status,200);assert.equal(queue.body.result[0].review,null);
  assert.equal((await x.request(reviewer.token,'evidence',{schemaVersion:1,id:'e1',revision,sourceId:'s',verifiedAt:start,url:'https://example.org/terms'})).status,200);
  assert.equal((await x.request(reviewer.token,'review',{candidateId:'demo',revision,evidenceId:'e1',decision:'approved',affiliate:false,scopeConfirmed:true})).status,200);
  const after=await x.request(reviewer.token,'queue');assert.equal(after.body.result[0].review.decision,'approved');
  assert.equal(after.headers.get('cache-control'),'no-store');
  assert.equal((await x.request(admin.token,'audit')).status,200);
  assert.equal(statSync(x.sessionFile).mode&0o777,0o600);
  assert.equal(statSync(x.offerFile).mode&0o777,0o600);
});
test('real session revocation and expiration take effect on next HTTP request',async t=>{
  const x=setup(t),admin=x.issue(['admin']),short=x.issue(['reviewer'],[],1000);
  assert.equal((await x.request(admin.token,'audit')).status,200);
  assert.equal(x.sessions.revoke(admin.sessionId),true);
  assert.equal((await x.request(admin.token,'audit')).status,401);
  assert.equal((await x.request(short.token,'queue')).status,200);
  x.advance('2026-12-17T12:00:01.000Z');
  assert.equal((await x.request(short.token,'queue')).status,401);
});
test('source scope is enforced by the composed service and publication stays inaccessible',async t=>{
  const x=setup(t),{admin}=await seed(x);
  const other=x.issue(['collector'],['another']);
  assert.equal((await x.request(other.token,'ingest',{...candidate,id:'wrong-scope'})).status,403);
  assert.equal((await x.request(admin.token,'stage')).status,400);
  assert.equal((await x.request(admin.token,'queue')).body.result.length,1);
});
