import {openSync,closeSync} from 'node:fs';
import {requirePrivatePath} from '../storage/private-path.mjs';
import {openPrivateStore} from '../storage/private-store.mjs';
import {openSessionStore} from './session-store.mjs';
import {createSessionService} from './session-service.mjs';

// Compose the private administrative API. Provisioning stays outside this
// service: the returned object deliberately exposes only execute and close.
// Deployment must provide a trusted authentication and transport boundary.
export function openAdministrativeService({sessionFile,offerFile,clock=()=>new Date().toISOString()}){
  const uid=process.getuid?.();
  requirePrivatePath(sessionFile,uid);
  requirePrivatePath(offerFile,uid);
  if(sessionFile===offerFile)throw new Error('separate-databases-required');
  const sessions=openSessionStore(sessionFile,{clock});
  const service=createSessionService({
    clock,
    lookupSession:digest=>sessions.lookupSession(digest),
    openStore:context=>{
      requirePrivatePath(offerFile,uid);
      try{const fd=openSync(offerFile,'wx',0o600);closeSync(fd);}catch(e){if(e.code!=='EEXIST')throw e;}
      requirePrivatePath(offerFile,uid);
      return openPrivateStore(offerFile,context);
    }
  });
  return Object.freeze({execute:service.execute,close:()=>sessions.close()});
}
