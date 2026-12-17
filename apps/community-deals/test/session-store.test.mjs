import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,statSync,chmodSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openSessionStore,MAX_SESSION_MS} from '../src/admin/session-store.mjs';
import {openAdministrativeService} from '../src/admin/administrative-service.mjs';
import {createAdminHttpHandler,ADMIN_PATH} from '../src/admin/http-handler.mjs';
const initial='2026-12-17T12:00:00.000Z';
const digest=t=>createHash('sha256').update(t).digest('hex');
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'deals-sessions-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  let now=initial;const clock=()=>now;
  return {dir,sessionFile:join(dir,'sessions.sqlite'),offerFile:join(dir,'offers.sqlite'),clock,setTime:v=>now=v};
}
test('session tokens are random, hashed at rest and persist across restart',t=>{
  const x=setup(t);
  let s=openSessionStore(x.sessionFile,x);
  const a=s.issue({actorId:'admin-1',roles:['admin']}),b=s.issue({actorId:'admin-1',roles:['admin']});
  assert.match(a.token,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(a.token,b.token);
  s.close();
  const db=new DatabaseSync(x.sessionFile,{readOnly:true});
  const rows=db.prepare('SELECT * FROM sessions').all();db.close();
  assert.ok(rows.some(row=>row.token_digest===digest(a.token)));
  assert.ok(!JSON.stringify(rows).includes(a.token));
  assert.equal(statSync(x.sessionFile).mode&0o777,0o600);
  s=openSessionStore(x.sessionFile,x);try{assert.equal(s.lookupSession(digest(a.token)).actorId,'admin-1');}finally{s.close();}
});
test('invalid grants, duplicate roles and invalid TTL are rejected',t=>{
  const x=setup(t),s=openSessionStore(x.sessionFile,x);t.after(()=>s.close());
  for(const input of [{actorId:'bad actor',roles:['admin']},{actorId:'a',roles:['root']},{actorId:'a',roles:[]},{actorId:'a',roles:['admin','admin']},{actorId:'a',roles:['admin'],sourceIds:['s']}])assert.throws(()=>s.issue(input));
  for(const ttlMs of [0,-1,0.5,MAX_SESSION_MS+1])assert.throws(()=>s.issue({actorId:'a',roles:['admin'],ttlMs}),/invalid-session-ttl/);
});
test('expiry boundary and pruning deny reuse',t=>{
  const x=setup(t),s=openSessionStore(x.sessionFile,x);t.after(()=>s.close());
  const a=s.issue({actorId:'a',roles:['reviewer'],ttlMs:1000});
  assert.ok(s.lookupSession(digest(a.token)));
  x.setTime(a.expiresAt);
  assert.equal(s.lookupSession(digest(a.token)),null);assert.equal(s.pruneExpired(),1);assert.equal(s.pruneExpired(),0);
});
test('session revocation and actor-wide revocation persist',t=>{
  const x=setup(t);let s=openSessionStore(x.sessionFile,x);
  const a=s.issue({actorId:'a',roles:['admin']}),b=s.issue({actorId:'a',roles:['reviewer']}),c=s.issue({actorId:'b',roles:['reviewer']});
  assert.equal(s.revoke(a.sessionId),true);assert.equal(s.revoke(a.sessionId),false);assert.equal(s.revokeActor('a'),1);
  s.close();s=openSessionStore(x.sessionFile,x);
  try{assert.equal(s.lookupSession(digest(a.token)),null);assert.equal(s.lookupSession(digest(b.token)),null);assert.ok(s.lookupSession(digest(c.token)));}finally{s.close();}
});
test('private path and separate database enforcement',t=>{
  const x=setup(t);
  assert.throws(()=>openAdministrativeService({...x,offerFile:x.sessionFile}),/separate-databases-required/);
  chmodSync(x.dir,0o755);assert.throws(()=>openSessionStore(x.sessionFile,x),/private-directory-required/);chmodSync(x.dir,0o700);
});
test('reject unrelated SQLite database without modifying it',t=>{
  const x=setup(t),db=new DatabaseSync(x.sessionFile);db.exec('CREATE TABLE unrelated(id INTEGER)');db.close();chmodSync(x.sessionFile,0o600);
  assert.throws(()=>openSessionStore(x.sessionFile,x),/wrong-session-database/);
  const verify=new DatabaseSync(x.sessionFile,{readOnly:true});try{assert.ok(verify.prepare("SELECT name FROM sqlite_schema WHERE name='unrelated'").get());}finally{verify.close();}
});
test('invalid token cannot create or access offers database',async t=>{
  const x=setup(t),service=openAdministrativeService(x);t.after(()=>service.close());
  await assert.rejects(service.execute({token:'x'.repeat(43),command:'queue'}),/unauthenticated/);
  assert.equal(existsSync(x.offerFile),false);
  assert.deepEqual(Object.keys(service).sort(),['close','execute']);
});
test('real stores compose admin, collector and reviewer with immediate revocation',async t=>{
  const x=setup(t),provision=openSessionStore(x.sessionFile,x);t.after(()=>provision.close());
  const admin=provision.issue({actorId:'admin-1',roles:['admin']});
  const collector=provision.issue({actorId:'collector-1',roles:['collector'],sourceIds:['s']});
  const reviewer=provision.issue({actorId:'reviewer-1',roles:['reviewer']});
  const service=openAdministrativeService(x);t.after(()=>service.close());
  const execute=(session,command,input=null)=>service.execute({token:session.token,command,input});
  await execute(admin,'merchant',{id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']});
  await execute(admin,'source',{schemaVersion:1,id:'s',merchantId:'m',enabled:true,redistributionAllowed:true,kind:'merchant'});
  const candidate={schemaVersion:1,id:'fictional',merchantId:'m',sourceId:'s',title:'Fictional garden tool',terms:'Fixture only',kind:'public',code:null,destination:'https://example.org/',startsAt:initial,endsAt:null};
  await assert.rejects(execute(collector,'ingest',{...candidate,sourceId:'other'}),/source-scope-forbidden/);
  const revision=await execute(collector,'ingest',candidate);
  const queue=await execute(reviewer,'queue');assert.equal(queue[0].revision,revision);assert.equal(queue[0].review,null);
  await assert.rejects(execute(collector,'audit'),/forbidden/);
  await execute(reviewer,'evidence',{schemaVersion:1,id:'e',revision,sourceId:'s',verifiedAt:initial,url:'https://example.org/terms'});
  await execute(reviewer,'review',{candidateId:'fictional',revision,evidenceId:'e',decision:'approved',affiliate:false});
  assert.equal((await execute(admin,'audit')).at(-1).actor,'reviewer-1');
  provision.revoke(reviewer.sessionId);await assert.rejects(execute(reviewer,'queue'),/unauthenticated/);
  assert.equal(statSync(x.offerFile).mode&0o777,0o600);
});

test('HTTP authorization integrates with persistent sessions and actual offer database',async t=>{
  const x=setup(t),provision=openSessionStore(x.sessionFile,x);t.after(()=>provision.close());
  const admin=provision.issue({actorId:'admin-1',roles:['admin']});
  const reviewer=provision.issue({actorId:'reviewer-1',roles:['reviewer']});
  const service=openAdministrativeService(x);t.after(()=>service.close());
  const origin='https://admin.example.org',handle=createAdminHttpHandler({origin,service,allowRequest:()=>true});
  const call=(session,command,input=null)=>handle(new Request(origin+ADMIN_PATH,{method:'POST',headers:{origin,authorization:'Bearer '+session.token,'content-type':'application/json'},body:JSON.stringify({command,input})}),{clientKey:'trusted-fixture'});
  const merchant={id:'m',enabled:true,hosts:['example.org'],evidenceHosts:['example.org']};
  assert.equal((await call(reviewer,'merchant',merchant)).status,403);
  assert.equal((await call(admin,'merchant',merchant)).status,200);
  const audit=await call(admin,'audit');
  assert.equal(audit.status,200);assert.equal((await audit.json()).result[0].actor,'admin-1');
  provision.revoke(admin.sessionId);
  assert.equal((await call(admin,'audit')).status,401);
});
