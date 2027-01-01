import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,statSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {provisionSession,revokeSession} from '../src/admin/provision-session.mjs';
import {openSessionStore} from '../src/admin/session-store.mjs';
const clock=()=> '2026-12-17T12:00:00.000Z';
function setup(t){const dir=mkdtempSync(join(tmpdir(),'deals-provision-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return {sessionFile:join(dir,'sessions.sqlite'),credentialFile:join(dir,'credential.json'),clock,grants:{actorId:'fixture-reviewer',roles:['reviewer'],ttlMs:60000}};}
test('credentials are written only to new mode-0600 file; receipt has no token',t=>{
  const x=setup(t),receipt=provisionSession(x),secret=JSON.parse(readFileSync(x.credentialFile,'utf8'));
  assert.deepEqual(Object.keys(receipt).sort(),['expiresAt','sessionId']);assert.equal(secret.sessionId,receipt.sessionId);
  assert.equal(statSync(x.credentialFile).mode&0o777,0o600);
  const s=openSessionStore(x.sessionFile,{clock});try{assert.equal(s.lookupSession(createHash('sha256').update(secret.token).digest('hex')).actorId,'fixture-reviewer');}finally{s.close();}
});
test('existing credential file is never overwritten',t=>{const x=setup(t);writeFileSync(x.credentialFile,'existing',{mode:0o600});assert.throws(()=>provisionSession(x),/EEXIST/);assert.equal(readFileSync(x.credentialFile,'utf8'),'existing');});
test('invalid grants leave no credential file',t=>{const x=setup(t);assert.throws(()=>provisionSession({...x,grants:{actorId:'a',roles:['unknown']}}),/invalid-session-grants/);assert.equal(existsSync(x.credentialFile),false);});
test('revocation blocks subsequent lookup',t=>{const x=setup(t),r=provisionSession(x),secret=JSON.parse(readFileSync(x.credentialFile,'utf8'));assert.deepEqual(revokeSession({...x,sessionId:r.sessionId}),{revoked:true});const s=openSessionStore(x.sessionFile,{clock});try{assert.equal(s.lookupSession(createHash('sha256').update(secret.token).digest('hex')),null);}finally{s.close();}});
