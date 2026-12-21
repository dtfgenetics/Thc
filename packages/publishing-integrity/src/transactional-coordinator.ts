import { tagFailure, tagThrown, failureContext, type FailureContext, type FailureCode, type FailureStage } from './failure-context.js';
import { randomUUID } from 'node:crypto';
import { PublishingGuard, type PublishCandidate, type PublicationReceipt, type PublishManifest } from './content-hash.js';
import type { PublishingLeaseProvider, PublishingLease } from './publishing-lock.js';
import { supportsFencing } from './fenced-transport.js';
import { AtomicManifestStore } from './atomic-manifest-store.js';
import { JournalStore, unresolved, type Journal } from './journal-store.js';
import { classifyPutOutcome, type RemoteTransport } from './remote-types.js';
import { RetryExecutor, UncertainOutcomeError } from './retry-executor.js';
import { ArtifactStore, type ArtifactRef } from './artifact-store.js';
import { RollbackSnapshots } from './rollback.js';
import { SnapshotCatalog } from './snapshot-catalog.js';
import { VerifiedRemoteReader } from './verified-remote.js';

export interface PublishingSafety {
 readonly artifacts:ArtifactStore; readonly catalog:SnapshotCatalog;
 /** External assertion that no prior in-flight/non-cooperating writers remain.
  * Not a fencing mechanism. Must be established by the deployment operator. */
 readonly assertQuiescent:()=>Promise<boolean>;
 readonly requireRemoteFencing?:boolean;
}
export interface PublishResult {
 readonly published:number;readonly skipped:number;readonly blocked:boolean;readonly complete:boolean;
 readonly transactionId?:string;readonly backupSnapshot?:ArtifactRef|null;
}
/** All writes require verified backups and the same single-host lock.
 * No deletion, no retry of uncertain writes, no claim of distributed atomicity. */
export class TransactionalCoordinator {
 private readonly safety:PublishingSafety;
 constructor(private readonly lock:PublishingLeaseProvider,private readonly manifests:AtomicManifestStore,private readonly journals:JournalStore,private readonly transport:RemoteTransport,safety:PublishingSafety,private readonly timeoutMs=15000) {
  if(!safety?.artifacts||!safety.catalog||typeof safety.assertQuiescent!=='function')throw new Error('mandatory publishing safety configuration missing');
  if(safety.requireRemoteFencing&&!supportsFencing(transport))throw Error('remote fencing required but unsupported');
  this.safety=Object.freeze({...safety});
 }
 private async requireSafe(owner:PublishingLease,signal?:AbortSignal){
  signal?.throwIfAborted();
  if(!await owner.verify())throw tagFailure(new Error('ownership not established'),{code:'OWNERSHIP_LOST',stage:'ownership',remoteMutationPossible:false});
  const check=new RetryExecutor({policy:{operationSafety:'read-only',maxAttempts:1,baseDelayMs:0,maxDelayMs:0,maxElapsedMs:this.timeoutMs,attemptTimeoutMs:this.timeoutMs}});
  const result=await check.execute(async()=>this.safety.assertQuiescent(),signal);
  if(!result.ok||result.value!==true||!await owner.verify())throw tagFailure(new Error('ownership or write quiescence not established'),{code:'QUIESCENCE_UNVERIFIED',stage:'ownership',remoteMutationPossible:false});
  signal?.throwIfAborted();
 }
 async publish(candidates:readonly PublishCandidate[],signal?:AbortSignal):Promise<PublishResult>{
  if(signal?.aborted)throw tagFailure(new Error('publication cancelled'),{code:'CANCELLED',stage:'input',remoteMutationPossible:false});
  const frozen=candidates.map(c=>{if(typeof c.content!=='string'&&(!(c.content instanceof Uint8Array)||c.content.buffer instanceof SharedArrayBuffer))throw tagFailure(new Error('invalid bytes'),{code:'INVALID_INPUT',stage:'input',remoteMutationPossible:false});return {...c,content:typeof c.content==='string'?c.content:new Uint8Array(c.content)};});
  return this.run(async()=>frozen,signal);
 }
 /** Restore a catalogued prior manifest by publishing verified historical bytes.
  * Caller must supply the exact fingerprint of the currently approved manifest.
  * A first-publish snapshot cannot be restored by this put-only transport. */
 async rollback(transactionId:string,expectedCurrentFingerprint:string,signal?:AbortSignal):Promise<PublishResult>{
  return this.run(async(current)=>{
   try{
   if(!current||await new PublishingGuard().computeManifestFingerprint(current)!==expectedCurrentFingerprint)throw tagFailure(new Error('stale rollback request'),{code:'STALE_PLAN',stage:'planning',remoteMutationPossible:false});
   const saved=await this.safety.catalog.load(transactionId);
   if(!saved.snapshot)throw tagFailure(new Error('rollback requires unsupported deletion or missing baseline'),{code:'ROLLBACK_BLOCKED',stage:'planning',remoteMutationPossible:false});
   const snapshots=new RollbackSnapshots(this.safety.artifacts);
   if(await new PublishingGuard().computeManifestFingerprint(await snapshots.load(saved.snapshot))!==saved.baseFingerprint)throw new Error('snapshot fingerprint mismatch');
   return (await snapshots.plan(saved.snapshot,current)).candidates;
   }catch(e){throw tagThrown(e,{code:'ROLLBACK_BLOCKED',stage:'planning',remoteMutationPossible:false});}
  },signal);
 }
 private async run(select:(current:PublishManifest|null)=>Promise<readonly PublishCandidate[]>,signal?:AbortSignal):Promise<PublishResult>{
  const guard=new PublishingGuard(),reader=new VerifiedRemoteReader(this.transport,this.timeoutMs);
  const executor=new RetryExecutor({policy:{maxAttempts:1,baseDelayMs:0,maxDelayMs:0,maxElapsedMs:this.timeoutMs,attemptTimeoutMs:this.timeoutMs,operationSafety:'remote-write'}});
  let stage:FailureStage='lock',code:FailureCode='LOCK_UNAVAILABLE',route:string|undefined,transactionId:string|undefined,remoteMutationPossible=false;
  const context=():FailureContext=>({stage,code,remoteMutationPossible,...(route===undefined?{}:{route}),...(transactionId===undefined?{}:{transactionId})});
  const progress=(next:FailureStage,reason:FailureCode,r?:string)=>{stage=next;code=reason;route=r;};
  try {
  const owner=await this.lock.acquire();
  let primary:object|undefined;
  try {
   progress('journal','JOURNAL_FAILURE');
   const previous=await this.journals.load();
   if(previous.journal?.entries.some(unresolved)){transactionId=previous.journal.id;progress('journal','JOURNAL_UNRESOLVED');remoteMutationPossible=true;throw new Error('existing transaction requires reconciliation');}
   progress('ownership','QUIESCENCE_UNVERIFIED');await this.requireSafe(owner,signal);
   progress('manifest','MANIFEST_FAILURE');const current=await this.manifests.load();
   progress('planning','INVALID_INPUT');const selected=await select(current.manifest);
   const plan=await guard.plan(selected,current.manifest);
   const changes=plan.decisions.filter(d=>d.action==='publish');
   const oldRecords=current.manifest?.entries??{};
   // Validate all recorded routes; archive the exact remote baseline before any mutation.
   for(const record of Object.values(oldRecords)){
    progress('remote-read','REMOTE_READ_UNVERIFIED',record.route);const state=await reader.expect(record.route,record,signal);
    if(!state.exists)throw new Error('missing historical content');
    if(changes.length){progress('backup','BACKUP_FAILURE',record.route);await this.safety.artifacts.put(state.bytes,record);}
   }
   // A route not present in the manifest must truly be absent, not untracked.
   for(const d of changes){
    if(!Object.hasOwn(oldRecords,d.route)){progress('remote-read','REMOTE_READ_UNVERIFIED',d.route);await reader.expect(d.route,null,signal);}
    progress('backup','BACKUP_FAILURE',d.route);await this.safety.artifacts.put(d.bytes(),d);
   }
   progress('ownership','QUIESCENCE_UNVERIFIED');await this.requireSafe(owner,signal);
   progress('manifest','STALE_PLAN');if((await this.manifests.load()).revision!==current.revision)throw new Error('stale manifest before publish');
   if(!changes.length)return {published:0,skipped:plan.decisions.length,blocked:false,complete:true};
   progress('fencing','FENCE_REJECTED');
   const fenced=this.safety.requireRemoteFencing?supportsFencing(this.transport)?this.transport:undefined:undefined;
   if(this.safety.requireRemoteFencing&&!fenced)throw Error('remote fencing required but unsupported');
   if(fenced){
    if(!Number.isSafeInteger(owner.fence)||owner.fence<1)throw Error('invalid fence');
    const activation=await executor.execute(async(_,s)=>fenced.activateFence(owner.fence,s),signal);
    if(!activation.ok||activation.value!==true)throw Error('remote fence activation failed');
    await this.requireSafe(owner,signal);
   }
   const id=randomUUID();transactionId=id;progress('backup','BACKUP_FAILURE');
   const snapshot=current.manifest?await new RollbackSnapshots(this.safety.artifacts).save(current.manifest):null;
   await this.safety.catalog.save({version:1,transactionId:id,createdAt:new Date().toISOString(),baseFingerprint:plan.manifestFingerprint,snapshot},owner);
   const journal:Journal={id,version:2,fence:owner.fence,entries:changes.map(d=>({route:d.route,hash:d.hash,size:d.size,state:'planned',metadataRecorded:true,prior:Object.hasOwn(oldRecords,d.route)?{hash:oldRecords[d.route]!.hash,size:oldRecords[d.route]!.size,...(oldRecords[d.route]!.contentType===undefined?{}:{contentType:oldRecords[d.route]!.contentType})}:null,...(d.contentType===undefined?{}:{contentType:d.contentType})}))};
   let rev=previous.revision;
   const persist=async()=>{await this.journals.write(journal,rev,owner);rev=(await this.journals.load()).revision;};
   const receipts:PublicationReceipt[]=[];let failure:FailureContext|undefined;
   progress('journal','JOURNAL_FAILURE');await persist();
   for(const [i,d] of changes.entries()){
    if(signal?.aborted){progress('write','CANCELLED',d.route);failure=context();break;}
    progress('ownership','QUIESCENCE_UNVERIFIED',d.route);await this.requireSafe(owner,signal);
    progress('manifest','STALE_PLAN',d.route);
    if((await this.manifests.load()).revision!==current.revision)throw new Error('stale manifest before write');
    // Verify immediately before each write so a known drift cannot be overwritten.
    const prior=Object.hasOwn(oldRecords,d.route)?oldRecords[d.route]!:null;
    progress('remote-read','REMOTE_READ_UNVERIFIED',d.route);await reader.expect(d.route,prior,signal);
    const entry=journal.entries[i]!;
    progress('journal','JOURNAL_FAILURE',d.route);entry.state='pending';await persist();
    progress('write','REMOTE_WRITE_UNCERTAIN',d.route);remoteMutationPossible=true;
    const outcome=await executor.execute(async(_,s)=>{
     await this.requireSafe(owner,s);
     try{const meta={hash:d.hash,size:d.size,...(d.contentType===undefined?{}:{contentType:d.contentType})};const r=await (fenced?fenced.putFenced(owner.fence,d.route,d.bytes(),meta,s):this.transport.put(d.route,d.bytes(),meta,s));const classification=classifyPutOutcome(r);if(classification==='transport-confirmed')return true;if(classification==='definitive-failure')return false;throw new UncertainOutcomeError('unconfirmed write');}catch{throw new UncertainOutcomeError('unconfirmed write');}
    },signal);
    if(!outcome.ok){failure=context();progress('journal','JOURNAL_FAILURE',d.route);entry.state='uncertain';await persist();break;}
    if(!outcome.value){remoteMutationPossible=receipts.length>0;progress('write','REMOTE_WRITE_REFUSED',d.route);failure=context();progress('journal','JOURNAL_FAILURE',d.route);entry.state='failed';await persist();break;}
    progress('verify','REMOTE_VERIFICATION_FAILED',d.route);try{await reader.expect(d.route,d,signal);await this.requireSafe(owner,signal);}catch{failure=context();progress('journal','JOURNAL_FAILURE',d.route);entry.state='uncertain';await persist();break;}
    receipts.push({route:d.route,hash:d.hash,size:d.size,confirmedAt:new Date().toISOString(),verificationMethod:'authoritative-byte-and-metadata-readback',...(d.contentType===undefined?{}:{contentType:d.contentType})});
    progress('journal','JOURNAL_FAILURE',d.route);entry.state='confirmed';await persist();
   }
   if(receipts.length){
    progress('commit','MANIFEST_FAILURE');await this.requireSafe(owner); // keep confirmed journal if ownership/quiescence lost
    const next=await guard.apply(plan,receipts,current.manifest);if(next)await this.manifests.write(next,current.revision,owner);
   }
   const blocked=journal.entries.some(e=>e.state==='pending'||e.state==='uncertain');
   progress('settle','JOURNAL_FAILURE');if(!blocked)await this.journals.settle(id,[],(await this.manifests.load()).manifest,rev,owner);
   const result:PublishResult={published:receipts.length,skipped:plan.decisions.length-changes.length,blocked,complete:!blocked&&receipts.length===changes.length,transactionId:id,backupSnapshot:snapshot};
   if(failure)primary=tagFailure(new Error('publication incomplete'),failure);
   return failure?tagFailure(result,failure):result;
  }catch(e){primary=tagThrown(e,context());throw primary;}finally{try{await owner.release();}catch(e){if(primary)throw tagFailure(new AggregateError([primary,e],'publication and lock release failed'),failureContext(primary)!);progress('release','LOCK_RELEASE_FAILED');throw tagThrown(e,context());}}
  }catch(e){throw tagThrown(e,context());}
 }
}

