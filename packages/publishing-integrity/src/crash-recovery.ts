import { tagThrown, tagFailure, failureContext } from './failure-context.js';
import type { PublishingLeaseProvider } from './publishing-lock.js';
import { RetryExecutor } from './retry-executor.js';
import { AtomicManifestStore } from './atomic-manifest-store.js';
import { JournalStore, unresolved, sameIdentity } from './journal-store.js';
import type { RemoteTransport } from './remote-types.js';
import { VerifiedRemoteReader } from './verified-remote.js';
/** Read-only remote reconciliation. Requires externally established write quiescence.
 * Never clears unresolved entries on a mismatch or unavailable read. */
export class CrashRecovery {
 constructor(private readonly lock:PublishingLeaseProvider,private readonly manifests:AtomicManifestStore,private readonly journals:JournalStore,private readonly transport:RemoteTransport,private readonly timeoutMs=15000){}
 async recover(options:{assertQuiescent:()=>Promise<boolean>;signal?:AbortSignal}) {
  const owner=await this.lock.acquire();
  const check=new RetryExecutor({policy:{operationSafety:'read-only',maxAttempts:1,baseDelayMs:0,maxDelayMs:0,maxElapsedMs:this.timeoutMs,attemptTimeoutMs:this.timeoutMs}});
  const quiet=async()=>{if(!await owner.verify())return false;const r=await check.execute(async()=>options.assertQuiescent(),options.signal);return r.ok&&r.value===true&&await owner.verify();};
  let primary:object|undefined;
  try {
   const {journal,revision}=await this.journals.load();
   if(!journal||!journal.entries.some(unresolved))return {recovered:0,blocked:false};
   if(!await quiet())return {recovered:0,blocked:true};
   const current=await this.manifests.load();
   const verifier=new VerifiedRemoteReader(this.transport,this.timeoutMs);
   const entries=Object.assign(Object.create(null),current.manifest?.entries??{});
   const remaining=[];let recovered=0;
   for(const e of journal.entries){
    if(!unresolved(e))continue;
    if(options.signal?.aborted){remaining.push(e);continue;}
    // Legacy journal entries lack metadata: do not guess it.
    if(e.metadataRecorded!==true){remaining.push(e);continue;}
    const existing=Object.hasOwn(entries,e.route)?entries[e.route]:null;
    if(journal.version===2&&!sameIdentity(existing,e.prior)&&!sameIdentity(existing,e)){remaining.push(e);continue;}
    try{await verifier.expect(e.route,e,options.signal);}catch{remaining.push(e);continue;}
    entries[e.route]={route:e.route,hash:e.hash,size:e.size,publishedAt:new Date().toISOString(),...(e.contentType===undefined?{}:{contentType:e.contentType})};recovered++;
   }
   if(!await quiet())return {recovered:0,blocked:true};
   if(recovered)await this.manifests.write({version:1,updatedAt:new Date().toISOString(),entries},current.revision,owner);
   await this.journals.settle(journal.id,remaining.map(e=>e.route),(await this.manifests.load()).manifest,revision,owner);
   return {recovered,blocked:remaining.length>0};
  }catch(e){primary=tagThrown(e,{code:'RECOVERY_BLOCKED',stage:'recovery',remoteMutationPossible:true});throw primary;}
  finally{try{await owner.release();}catch(e){if(primary)throw tagFailure(new AggregateError([primary,e],'recovery and lock release failed'),failureContext(primary)!);throw tagThrown(e,{code:'LOCK_RELEASE_FAILED',stage:'release',remoteMutationPossible:true});}}
 }
}

