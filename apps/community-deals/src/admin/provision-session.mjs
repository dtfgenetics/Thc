import {openSync,closeSync,writeFileSync,unlinkSync,lstatSync} from 'node:fs';
import {requirePrivatePath} from '../storage/private-path.mjs';
import {openSessionStore} from './session-store.mjs';

// Trusted POSIX operator only. This is not an identity provider or HTTP endpoint.
// Raw credentials go exclusively to a new private file, never stdout or logs.
export function provisionSession({sessionFile,credentialFile,grants,clock=()=>new Date().toISOString()}){
  const uid=process.getuid?.();
  requirePrivatePath(sessionFile,uid);
  requirePrivatePath(credentialFile,uid);
  if(sessionFile===credentialFile)throw new Error('separate-files-required');
  // Reserve output before issuing credentials. Never replace an existing file.
  const fd=openSync(credentialFile,'wx',0o600);
  let store,issued;
  try{
    store=openSessionStore(sessionFile,{clock});
    issued=store.issue(grants);
    writeFileSync(fd,JSON.stringify(issued,null,2)+'\n');
    return {sessionId:issued.sessionId,expiresAt:issued.expiresAt};
  }catch(error){
    try{if(issued)store.revoke(issued.sessionId);}finally{unlinkSync(credentialFile);}
    throw error;
  }finally{try{closeSync(fd);}finally{store?.close();}}
}
export function revokeSession({sessionFile,sessionId,clock=()=>new Date().toISOString()}){
  requirePrivatePath(sessionFile,process.getuid?.());
  if(!lstatSync(sessionFile).isFile())throw new Error('session-database-required');
  const store=openSessionStore(sessionFile,{clock});
  try{return {revoked:store.revoke(sessionId)};}finally{store.close();}
}
