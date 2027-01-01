import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {openSync,closeSync} from 'node:fs';
import {requirePrivatePath} from '../storage/private-path.mjs';
import {id,timestamp} from '../domain/contracts.mjs';

const APPLICATION_ID=0x54484353;
export const MAX_SESSION_MS=8*60*60*1000;
const rolesAllowed=new Set(['admin','collector','reviewer','publisher']);
const digest=token=>createHash('sha256').update(token).digest('hex');
const check=(ok,reason)=>{if(!ok)throw new TypeError(reason);};
const uniqueIds=(values,predicate)=>Array.isArray(values)&&values.length<=256&&values.every(predicate)&&new Set(values).size===values.length;
const schema=`
CREATE TABLE sessions(
  session_id TEXT PRIMARY KEY, token_digest TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL, roles TEXT NOT NULL, source_ids TEXT NOT NULL,
  issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT
);
CREATE INDEX sessions_actor ON sessions(actor_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
PRAGMA application_id=1414021971;
PRAGMA user_version=1;`;

// Trusted server/local provisioning boundary. Never expose issue/revoke
// directly to HTTP. No browser-supplied identity, role or scope is trusted.
// Use a separate private database in a service-owned POSIX directory.
export function openSessionStore(file,{clock=()=>new Date().toISOString()}={}){
  const uid=process.getuid?.();
  requirePrivatePath(file,uid);
  try{const fd=openSync(file,'wx',0o600);closeSync(fd);}catch(e){if(e.code!=='EEXIST')throw e;}
  requirePrivatePath(file,uid);
  const db=new DatabaseSync(file);
  try{
    db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE;');
    const version=db.prepare('PRAGMA user_version').get().user_version;
    const application=db.prepare('PRAGMA application_id').get().application_id;
    if(version===0&&application===0){
      check(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").get().n===0,'wrong-session-database');
      db.exec(schema);
    }else check(version===1&&application===APPLICATION_ID,'wrong-session-database');
    db.exec('COMMIT');
  }catch(e){try{if(db.isTransaction)db.exec('ROLLBACK');}finally{db.close();}throw e;}
  const at=()=>{const value=clock();check(Number.isFinite(timestamp(value)),'invalid-clock');return value;};
  const issue=db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?,NULL)');
  const lookup=db.prepare('SELECT actor_id,roles,source_ids,expires_at,revoked_at FROM sessions WHERE token_digest=?');
  const revoke=db.prepare('UPDATE sessions SET revoked_at=? WHERE session_id=? AND revoked_at IS NULL');
  const revokeAll=db.prepare('UPDATE sessions SET revoked_at=? WHERE actor_id=? AND revoked_at IS NULL');
  const prune=db.prepare('DELETE FROM sessions WHERE expires_at<=?');
  return Object.freeze({
    issue({actorId,roles,sourceIds=[],ttlMs=MAX_SESSION_MS}={}){
      check(id(actorId)&&uniqueIds(roles,r=>rolesAllowed.has(r))&&roles.length>0&&uniqueIds(sourceIds,id),'invalid-session-grants');
      check(roles.includes('collector')||sourceIds.length===0,'unexpected-source-grants');
      check(Number.isSafeInteger(ttlMs)&&ttlMs>0&&ttlMs<=MAX_SESSION_MS,'invalid-session-ttl');
      const issuedAt=at(),expiresAt=new Date(timestamp(issuedAt)+ttlMs).toISOString();
      const token=randomBytes(32).toString('base64url'),sessionId=randomUUID();
      issue.run(sessionId,digest(token),actorId,JSON.stringify(roles),JSON.stringify(sourceIds),issuedAt,expiresAt);
      return {sessionId,token,expiresAt};
    },
    lookupSession(tokenDigest){
      if(typeof tokenDigest!=='string'||! /^[a-f0-9]{64}$/.test(tokenDigest))return null;
      const row=lookup.get(tokenDigest);
      if(!row||row.revoked_at!==null||timestamp(row.expires_at)<=timestamp(at()))return null;
      return {actorId:row.actor_id,roles:JSON.parse(row.roles),sourceIds:JSON.parse(row.source_ids),expiresAt:row.expires_at,revoked:false};
    },
    revoke(sessionId){check(id(sessionId),'invalid-session-id');return revoke.run(at(),sessionId).changes===1;},
    revokeActor(actorId){check(id(actorId),'invalid-actor-id');return revokeAll.run(at(),actorId).changes;},
    pruneExpired(){return prune.run(at()).changes;},
    close(){db.close();}
  });
}
