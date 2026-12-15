import {lstatSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,normalize} from 'node:path';
import {openPrivateStore} from '../storage/private-store.mjs';

// Local, POSIX-only operator tool. Never expose this entry point through HTTP.
// The OS account is the trust boundary; commands do not accept a claimed actor.
export function requirePrivatePath(file,uid){
  if(!Number.isInteger(uid)||!isAbsolute(file)||normalize(file)!==file||file==='/' )throw new Error('private-path-required');
  const parent=dirname(file),dir=lstatSync(parent);
  if(!dir.isDirectory()||dir.uid!==uid||(dir.mode&0o077)!==0||realpathSync(parent)!==parent)throw new Error('private-directory-required');
  let stat;
  try{stat=lstatSync(file);}catch(e){if(e.code==='ENOENT')return;throw e;}
  if(!stat.isFile()||stat.uid!==uid||stat.nlink!==1||(stat.mode&0o077)!==0)throw new Error('private-file-required');
}
const commands=Object.freeze({
  merchant:['admin','putMerchant'],source:['admin','putSource'],ingest:['collector','ingest'],
  evidence:['reviewer','recordEvidence'],review:['reviewer','review'],authorize:['admin','authorize'],
  feed:['collector','importFeed'],queue:['reviewer','queue'],audit:['admin','audit'],stage:['publisher','prepare']
});
export function runOperator({file,command,input=null,clock=()=>new Date().toISOString()}){
  if(!Object.hasOwn(commands,command))throw new Error('unknown-command');
  const uid=process.getuid?.();requirePrivatePath(file,uid);
  if(['queue','audit'].includes(command)&&input!==null)throw new Error('unexpected-input');
  if(!['queue','audit','stage'].includes(command)&&(!input||typeof input!=='object'||Array.isArray(input)))throw new Error('object-input-required');
  const [role,method]=commands[command];
  const oldMask=process.umask(0o077);let store;
  try{
    store=openPrivateStore(file,{actor:()=>({id:'local-uid:'+uid,roles:[role],sourceIds:['feed','ingest'].includes(command)?[input.sourceId]:[]}),clock});
    requirePrivatePath(file,uid);
    const result=store[method](input);
    if(command==='stage')return {changed:result.release.changed,body:result.release.body};
    return result??{ok:true};
  }finally{try{store?.close();}finally{process.umask(oldMask);}}
}
