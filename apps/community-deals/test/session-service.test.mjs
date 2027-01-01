import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSessionService} from '../src/admin/session-service.mjs';
const token='a'.repeat(43);
const now='2026-12-17T12:00:00.000Z';
const valid={actorId:'reviewer-1',roles:['reviewer'],sourceIds:[],revoked:false,expiresAt:'2026-12-17T13:00:00.000Z'};
const feed={schemaVersion:1,sourceId:'source-a',rows:[]};
function setup(session=valid,{throwStore=false}={}){
  const calls=[];
  const service=createSessionService({
    clock:()=>now,
    lookupSession:async digest=>{calls.push(['lookup',digest]);return session;},
    openStore:({actor,clock})=>{
      calls.push(['open',actor(),clock()]);
      return {queue:()=>{if(throwStore)throw Error('db-error');return ['private-row'];},importFeed:input=>({received:input.rows.length}),close:()=>calls.push(['close'])};
    }
  });
  return {calls,service};
}
test('trusted lookup receives only digest; authorized request closes storage',async()=>{
  const {service,calls}=setup();
  assert.deepEqual(await service.execute({token,command:'queue'}),['private-row']);
  assert.deepEqual(calls[0],['lookup',createHash('sha256').update(token).digest('hex')]);
  assert.deepEqual(calls[1],['open',{id:'reviewer-1',roles:['reviewer'],sourceIds:[]},now]);
  assert.deepEqual(calls.at(-1),['close']);
});
test('invalid token never reaches lookup or storage',async()=>{
  const {service,calls}=setup();await assert.rejects(service.execute({token:'short',command:'queue'}),/unauthenticated/);assert.equal(calls.length,0);
});
for(const [name,session] of [['missing',null],['revoked',{...valid,revoked:true}],['expired',{...valid,expiresAt:now}],['invalid time',{...valid,expiresAt:'tomorrow'}],['unknown role',{...valid,roles:['superuser']}],['invalid scope',{...valid,sourceIds:[null]}]]){
  test(name+' session never opens storage',async()=>{const {service,calls}=setup(session);await assert.rejects(service.execute({token,command:'queue'}),/unauthenticated/);assert.equal(calls.length,1);});
}
test('reviewer cannot perform admin actions or impersonate admin',async()=>{
  const {service,calls}=setup();await assert.rejects(service.execute({token,command:'audit',actor:{roles:['admin']}}),/forbidden/);assert.equal(calls.length,1);
});
test('publisher and arbitrary inherited command names are not exposed',async()=>{
  const {service,calls}=setup({...valid,roles:['publisher']});for(const command of ['stage','constructor','toString'])await assert.rejects(service.execute({token,command}),/unknown-command/);assert.equal(calls.filter(c=>c[0]==='open').length,0);
});
test('collector may import only trusted session source scopes',async()=>{
  const {service,calls}=setup({...valid,roles:['collector'],sourceIds:['source-a']});
  await assert.rejects(service.execute({token,command:'feed',input:{...feed,sourceId:'source-b'}}),/source-scope-forbidden/);
  assert.deepEqual(await service.execute({token,command:'feed',input:feed}),{received:0});
  assert.equal(calls.filter(c=>c[0]==='open').length,1);
});
test('command input cannot carry forged grants or extra fields',async()=>{
  const {service,calls}=setup({...valid,roles:['collector'],sourceIds:['source-a']});
  await assert.rejects(service.execute({token,command:'feed',input:{...feed,roles:['admin']}}),/invalid-command-input/);
  assert.equal(calls.filter(c=>c[0]==='open').length,0);
});
test('read commands reject unexpected input',async()=>{const {service,calls}=setup();await assert.rejects(service.execute({token,command:'queue',input:{}}),/unexpected-input/);assert.equal(calls.length,1);});
test('storage closes even if operation fails',async()=>{const {service,calls}=setup(valid,{throwStore:true});await assert.rejects(service.execute({token,command:'queue'}),/db-error/);assert.deepEqual(calls.at(-1),['close']);});
