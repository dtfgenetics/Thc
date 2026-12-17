import {requirePrivatePath} from '../storage/private-path.mjs';
export {requirePrivatePath} from '../storage/private-path.mjs';
import {openPrivateStore} from '../storage/private-store.mjs';

// Local, POSIX-only operator tool. Never expose this entry point through HTTP.
// The OS account is the trust boundary; commands do not accept a claimed actor.
const commands=Object.freeze({
  merchant:['admin','putMerchant'],source:['admin','putSource'],ingest:['collector','ingest'],
  evidence:['reviewer','recordEvidence'],review:['reviewer','review'],authorize:['admin','authorize'],
  partner:['admin','putPartner'],'partner-event':['admin','recordPartnerEvent'],partners:['admin','partners'],'partner-import-preview':['admin','previewPartnerImport'],'partner-import-commit':['admin','commitPartnerImport'],revalidation:['reviewer','revalidation'],
  'email-intake-preview':['admin','previewEmailIntake'],'email-intake-commit':['admin','commitEmailIntake'],'email-candidate':['collector','ingestEmailCandidate'],
  feed:['collector','importFeed'],queue:['reviewer','queue'],audit:['admin','audit'],stage:['publisher','prepare']
});
export function runOperator({file,command,input=null,clock=()=>new Date().toISOString()}){
  if(!Object.hasOwn(commands,command))throw new Error('unknown-command');
  const uid=process.getuid?.();requirePrivatePath(file,uid);
  if(['queue','audit','partners','revalidation'].includes(command)&&input!==null)throw new Error('unexpected-input');
  if(!['queue','audit','partners','revalidation','stage'].includes(command)&&(!input||typeof input!=='object'||Array.isArray(input)))throw new Error('object-input-required');
  const [role,method]=commands[command];
  const oldMask=process.umask(0o077);let store;
  try{
    store=openPrivateStore(file,{actor:()=>({id:'local-uid:'+uid,roles:[role],sourceIds:['feed','ingest','email-candidate'].includes(command)?[input.sourceId]:[]}),clock});
    requirePrivatePath(file,uid);
    const result=store[method](input);
    if(command==='stage')return {changed:result.release.changed,body:result.release.body};
    return result??{ok:true};
  }finally{try{store?.close();}finally{process.umask(oldMask);}}
}
