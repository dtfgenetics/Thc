import {createHash} from 'node:crypto';
import {id,timestamp} from '../domain/contracts.mjs';

// Server-side composition boundary only. A trusted session repository must
// resolve the digest to a current, revoked/expired-aware session record.
// Never wire this to a browser-supplied actor or the local operator CLI.
const commands=Object.freeze({
  merchant:{method:'putMerchant',roles:['admin'],keys:['id','enabled','hosts','evidenceHosts']},
  source:{method:'putSource',roles:['admin'],keys:['schemaVersion','id','merchantId','enabled','redistributionAllowed','kind']},
  ingest:{method:'ingest',roles:['collector'],keys:['schemaVersion','id','merchantId','sourceId','title','terms','kind','code','destination','startsAt','endsAt'],optional:['category']},
  feed:{method:'importFeed',roles:['collector'],keys:['schemaVersion','sourceId','rows']},
  evidence:{method:'recordEvidence',roles:['reviewer'],keys:['schemaVersion','id','revision','sourceId','verifiedAt','url']},
  review:{method:'review',roles:['reviewer'],keys:['candidateId','revision','evidenceId','decision','affiliate'],optional:['scopeConfirmed']},
  authorize:{method:'authorize',roles:['admin'],keys:['revision','merchantId','active','validUntil']},
  partner:{method:'putPartner',roles:['admin'],keys:['schemaVersion','id','name','domain','contactEmail','status','nextFollowUpAt']},
  'partner-event':{method:'recordPartnerEvent',roles:['admin'],keys:['schemaVersion','id','partnerId','occurredAt','channel','outcome','externalRef','note']},
  'partner-import-preview':{method:'previewPartnerImport',roles:['admin'],keys:['schemaVersion','batchId','partners','events']},
  'partner-import-commit':{method:'commitPartnerImport',roles:['admin'],keys:['batch','digest']},
  'email-intake-preview':{method:'previewEmailIntake',roles:['admin'],keys:['schemaVersion','provider','mailboxAlias','messageId','partner','occurredAt','outcome','note']},
  'email-intake-commit':{method:'commitEmailIntake',roles:['admin'],keys:['email','digest']},
  'email-candidate':{method:'ingestEmailCandidate',roles:['collector'],keys:['schemaVersion','sourceId','eventId','offerSlot','offer']},
  partners:{method:'partners',roles:['admin'],keys:null},
  revalidation:{method:'revalidation',roles:['admin','reviewer'],keys:null},
  queue:{method:'queue',roles:['reviewer','admin'],keys:null},
  audit:{method:'audit',roles:['admin'],keys:null}
});
const knownRoles=new Set(['admin','collector','reviewer','publisher']);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const fail=reason=>{throw new Error(reason);};
function validateInput(input,command){
  if(command.keys===null){if(input!==null)fail('unexpected-input');return;}
  if(!record(input)||!command.keys.every(k=>Object.hasOwn(input,k))||Object.keys(input).some(k=>!command.keys.includes(k)&&!command.optional?.includes(k)))fail('invalid-command-input');
}

// Use at least 256 random bits for opaque session tokens. Only their digest
// reaches the lookup adapter. This validates sessions; it does not issue them.
export function createSessionService({lookupSession,openStore,clock=()=>new Date().toISOString()}){
  if(![lookupSession,openStore,clock].every(x=>typeof x==='function'))throw new TypeError('trusted-service-context-required');
  return Object.freeze({
    async execute({token,command,input=null}={}){
      if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43,128}$/.test(token))fail('unauthenticated');
      const session=await lookupSession(createHash('sha256').update(token).digest('hex'));
      const at=clock(),now=timestamp(at);
      if(!Number.isFinite(now))fail('invalid-clock');
      if(!record(session)||session.revoked!==false||!id(session.actorId)||!Number.isFinite(timestamp(session.expiresAt))||timestamp(session.expiresAt)<=now||
        !Array.isArray(session.roles)||session.roles.length===0||session.roles.some(r=>!knownRoles.has(r))||
        !Array.isArray(session.sourceIds)||!session.sourceIds.every(id))fail('unauthenticated');
      if(!Object.hasOwn(commands,command))fail('unknown-command');
      const spec=commands[command];
      if(!spec.roles.some(r=>session.roles.includes(r)))fail('forbidden');
      validateInput(input,spec);
      // Copy and freeze grants; neither client data nor a later mutation of the
      // session record may change the actor during this synchronous operation.
      const actor=Object.freeze({id:session.actorId,roles:Object.freeze([...session.roles]),sourceIds:Object.freeze([...session.sourceIds])});
      if(spec.roles.includes('collector')&&!actor.sourceIds.includes(input.sourceId))fail('source-scope-forbidden');
      const store=openStore({actor:()=>actor,clock:()=>at});
      try{return store[spec.method](input)??{ok:true};}
      finally{store.close();}
    }
  });
}
