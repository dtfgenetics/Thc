import { AtomicManifestStore } from './atomic-manifest-store.js';
import { JournalStore, sameIdentity, unresolved, type RecordIdentity, type JournalEntry } from './journal-store.js';
import { PublishingGuard, routeValid, type PublishManifest } from './content-hash.js';
import type { RemoteTransport } from './remote-types.js';
import { VerifiedRemoteReader, type RemoteState } from './verified-remote.js';
import { RetryExecutor } from './retry-executor.js';

/** Complete=true is an explicit adapter attestation of exhaustive enumeration
 * of the same managed namespace as the manifest, including every page of results.
 * Listing hashes are never trusted; each listed route is independently read. */
export interface ManagedInventory {readonly routes:readonly string[];readonly complete:boolean}
export interface ReconciliationOptions {
 readonly inventory?:(signal:AbortSignal)=>Promise<ManagedInventory>;
 readonly assertQuiescent?:(signal:AbortSignal)=>Promise<boolean>;
 readonly maxRoutes?:number;readonly maxElapsedMs?:number;readonly timeoutMs?:number;
 /** Caps raw inventory entries, including duplicate and invalid entries. */
 readonly maxInventoryEntries?:number;
 /** Caps enumeration of each loaded manifest and journal (not file parsing). */
 readonly maxLocalEntries?:number;
 /** Bounded output; overflow forces an inconclusive report with scan-limit. */
 readonly maxFindings?:number;
}
export type FindingCode='manifest-invalid'|'journal-invalid'|'inventory-unavailable'|'inventory-incomplete'|'inventory-invalid-route'|'inventory-duplicate-route'|'inventory-omission'|'inventory-stale-entry'|'manifest-uninitialized'|'missing-remote'|'untracked-remote'|'content-hash-mismatch'|'size-mismatch'|'metadata-mismatch'|'read-unverified'|'route-unsupported'|'duplicate-content'|'unresolved-publication'|'manifest-conflict'|'scan-limit'|'cancelled'|'local-state-changed'|'quiescence-unverified';
export interface ReconciliationFinding {readonly code:FindingCode;readonly severity:'error'|'warning'|'info';readonly route?:string;readonly routes?:readonly string[];readonly expected?:RecordIdentity;readonly actual?:RecordIdentity;readonly transactionId?:string;readonly journalState?:string;readonly observation?:'matches-intent'|'matches-prior'|'other'|'unverified'}
export interface ReconciliationReport {
 readonly status:'clean'|'drift'|'inconclusive';
 readonly complete:boolean;readonly startedAt:string;readonly finishedAt:string;
 readonly manifestFingerprint:string|null;readonly manifestRevision:string|null;readonly journalRevision:string|null;
 readonly inventoryComplete:boolean;readonly quiescenceVerified:boolean;readonly localStateStable:boolean;
 readonly counts:{readonly manifestRoutes:number;readonly inventoryRoutes:number;readonly scheduledRoutes:number;readonly attemptedRoutes:number;readonly verifiedRoutes:number;readonly matchedRoutes:number;readonly missingRoutes:number;readonly untrackedRoutes:number;readonly duplicateGroups:number;readonly unresolvedPublications:number};
 readonly findings:readonly ReconciliationFinding[];
}
// Deliberately conservative: do not pass ambiguous URL forms to the adapter.
// Encoded routes must be normalized by a future domain-specific route policy.
const safeRoute=routeValid;
const identity=(x:RecordIdentity):RecordIdentity=>({hash:x.hash,size:x.size,...(x.contentType===undefined?{}:{contentType:x.contentType})});
const severity=(code:FindingCode):ReconciliationFinding['severity']=>['duplicate-content'].includes(code)?'info':['manifest-uninitialized','inventory-incomplete','quiescence-unverified'].includes(code)?'warning':'error';
function positive(n:number){if(!Number.isSafeInteger(n)||n<1||n>2147483647)throw Error('invalid reconciliation limit');return n;}

/** Read-only audit. Never acquires a lock, writes local state, or sends PUTs.
 * Clean requires complete inventory, stable local revisions and explicit
 * external quiescence; absent those, findings are observations only. */
export class RemoteStateReconciler {
 private readonly maxRoutes:number;private readonly maxElapsed:number;private readonly timeout:number;
 private readonly maxInventoryEntries:number;private readonly maxLocalEntries:number;private readonly maxFindings:number;
 private readonly options:ReconciliationOptions;
 constructor(private readonly manifests:AtomicManifestStore,private readonly journals:JournalStore,private readonly transport:RemoteTransport,options:ReconciliationOptions={}){
  this.options=Object.freeze({...options});this.maxRoutes=positive(options.maxRoutes??1000);this.maxElapsed=positive(options.maxElapsedMs??60000);this.timeout=positive(options.timeoutMs??5000);
  this.maxInventoryEntries=positive(options.maxInventoryEntries??10000);this.maxLocalEntries=positive(options.maxLocalEntries??10000);this.maxFindings=positive(options.maxFindings??2000);
 }
 async audit(signal?:AbortSignal):Promise<ReconciliationReport>{
  const startedAt=new Date().toISOString(),start=performance.now(),remaining=()=>Math.floor(this.maxElapsed-(performance.now()-start));
  const findings:ReconciliationFinding[]=[];
  let findingsLimited=false;
  const add=(code:FindingCode,details:Omit<ReconciliationFinding,'code'|'severity'>={})=>{if(findings.length<this.maxFindings)findings.push({code,severity:severity(code),...details});else findingsLimited=true;};
  let manifest:PublishManifest|null=null,manifestRevision:string|null=null,journalRevision:string|null=null,fingerprint:string|null=null;
  let manifestLoaded=false,journalLoaded=false,inventoryComplete=false,localStateStable=false,quiescenceVerified=false,scanLimited=false;
  const manifestRoutes:string[]=[];
  const journalEntries=new Map<string,JournalEntry>(),listed=new Set<string>(),observed=new Map<string,RecordIdentity|null>(),duplicates=new Map<string,string[]>();
  let transactionId:string|undefined,attempted=0,matched=0,missing=0,untracked=0,duplicateGroups=0;
  const budget=()=>Math.min(this.timeout,remaining());
  const bounded=async<T>(fn:(s:AbortSignal)=>Promise<T>):Promise<T>=>{
   const ms=budget();if(ms<1)throw Error('audit budget exhausted');
   const executor=new RetryExecutor({policy:{operationSafety:'read-only',maxAttempts:1,baseDelayMs:0,maxDelayMs:0,maxElapsedMs:ms,attemptTimeoutMs:ms}});
   const result=await executor.execute(async(_,s)=>fn(s),signal);if(!result.ok)throw Error('audit probe failed');return result.value;
  };
  const quiet=async()=>{try{return !!this.options.assertQuiescent&&await bounded(this.options.assertQuiescent)===true;}catch{return false;}};
  const stopped=()=>!!signal?.aborted||remaining()<1;
  const quietBefore=await quiet();
  try{const current=await this.manifests.load();manifest=current.manifest;manifestRevision=current.revision;manifestLoaded=true;if(!manifest)add('manifest-uninitialized');
   let truncated=false;
   for(const route in manifest?.entries??{}){if(!Object.hasOwn(manifest!.entries,route))continue;if(stopped()||manifestRoutes.length>=this.maxLocalEntries){truncated=true;scanLimited=true;break;}manifestRoutes.push(route);}
   if(!truncated&&!stopped())fingerprint=await new PublishingGuard().computeManifestFingerprint(manifest);else scanLimited=true;
  }catch{manifestLoaded=false;add('manifest-invalid');}
  try{const current=await this.journals.load();journalRevision=current.revision;journalLoaded=true;transactionId=current.journal?.id;
   const entries=current.journal?.entries??[];
   for(let i=0;i<entries.length;i++){if(stopped()||i>=this.maxLocalEntries){scanLimited=true;break;}const e=entries[i]!;if(unresolved(e))journalEntries.set(e.route,e);}
  }catch{journalLoaded=false;add('journal-invalid');}
  if(!signal?.aborted&&remaining()>0){
   try{
    // The fallback list is deliberately not mapped before checking its size.
    const explicit=this.options.inventory;
    const inv=await bounded(async s=>explicit?explicit(s):{routes:await this.transport.list(undefined,s),complete:false});
    if(!inv||!Array.isArray(inv.routes)||typeof inv.complete!=='boolean')throw Error('invalid inventory');
    inventoryComplete=!!explicit&&inv.complete;
    for(let i=0;i<inv.routes.length;i++){
     if(stopped()||i>=this.maxInventoryEntries){scanLimited=true;inventoryComplete=false;break;}
     const item:unknown=inv.routes[i];const route=explicit?item:item&&typeof item==='object'?(item as {route?:unknown}).route:undefined;
     if(!safeRoute(route)){inventoryComplete=false;add('inventory-invalid-route');continue;}
     if(listed.has(route)){inventoryComplete=false;add('inventory-duplicate-route',{route});continue;}
     listed.add(route);
    }
   }catch{inventoryComplete=false;add('inventory-unavailable');}
  }
  if(!inventoryComplete)add('inventory-incomplete');
  const tracked=manifest?.entries??{};
  const all=[...new Set([...manifestRoutes,...journalEntries.keys(),...listed])].sort();
  const inventoryClaimedComplete=inventoryComplete;
  let scanIncomplete=false;
  for(const route of all){
   if(signal?.aborted||remaining()<1||attempted>=this.maxRoutes){scanLimited=true;break;}
   if(!safeRoute(route)){add('route-unsupported',{route});scanIncomplete=true;continue;}
   const expected=Object.hasOwn(tracked,route)?tracked[route]!:null;
   attempted++;
   let actual:RemoteState;
   try{actual=await new VerifiedRemoteReader(this.transport,budget()).read(route,signal);observed.set(route,actual.exists?identity(actual):null);}catch{add('read-unverified',{route});scanIncomplete=true;continue;}
   if(!actual.exists){
    if(expected){missing++;add('missing-remote',{route,expected:identity(expected)});}
    if(listed.has(route)){inventoryComplete=false;add('inventory-stale-entry',{route});}
    continue;
   }
   const actualIdentity=identity(actual);
   const key=actual.hash+':'+actual.size;const group=duplicates.get(key)??[];group.push(route);duplicates.set(key,group);
   if(inventoryClaimedComplete&&!listed.has(route)){inventoryComplete=false;add('inventory-omission',{route});}
   if(manifestLoaded&&!expected){untracked++;add('untracked-remote',{route,actual:actualIdentity});}
   if(expected){
    const details={route,expected:identity(expected),actual:actualIdentity};
    if(actual.hash!==expected.hash)add('content-hash-mismatch',details);
    if(actual.size!==expected.size)add('size-mismatch',details);
    if(actual.contentType!==expected.contentType)add('metadata-mismatch',details);
    if(sameIdentity(expected,actual))matched++;
   }
  }
  if(signal?.aborted)add('cancelled');
  for(const [route,e] of journalEntries){
   // Preserve bounded journal evidence even if remote read time ran out.
   const actual=observed.get(route),record=Object.hasOwn(tracked,route)?tracked[route]:null;
   const observation=actual===undefined||e.metadataRecorded!==true?'unverified':sameIdentity(actual,e)?'matches-intent':e.prior!==undefined&&sameIdentity(actual,e.prior)?'matches-prior':'other';
   add('unresolved-publication',{route,...(transactionId===undefined?{}:{transactionId}),journalState:e.state,observation});
   if(manifestLoaded&&e.prior!==undefined&&!sameIdentity(record,e.prior)&&!sameIdentity(record,e))add('manifest-conflict',{route});
  }
  for(const routes of duplicates.values())if(routes.length>1){duplicateGroups++;add('duplicate-content',{routes});}
  const quietAfter=await quiet();
  quiescenceVerified=quietBefore&&quietAfter;
  if(!quiescenceVerified)add('quiescence-unverified');
  if(manifestLoaded&&journalLoaded){
   try{localStateStable=(await this.manifests.load()).revision===manifestRevision&&(await this.journals.load()).revision===journalRevision;}catch{/* changed or invalid */}
   if(!localStateStable)add('local-state-changed');
  }
  if(remaining()<=0||findingsLimited)scanLimited=true;
  if(scanLimited){
   // Reserve the last slot for the truncation marker, even when full.
   if(findings.length>=this.maxFindings)findings.pop();
   findings.push({code:'scan-limit',severity:severity('scan-limit')});
  }
  const complete=manifestLoaded&&journalLoaded&&inventoryComplete&&quiescenceVerified&&localStateStable&&!scanLimited&&!scanIncomplete&&!signal?.aborted&&remaining()>0;
  // A null manifest cannot establish a healthy published baseline.
  const status=!complete||manifest===null?'inconclusive':findings.some(f=>f.severity==='error')?'drift':'clean';
  return {status,complete,startedAt,finishedAt:new Date().toISOString(),manifestFingerprint:fingerprint,manifestRevision,journalRevision,inventoryComplete,quiescenceVerified,localStateStable,counts:{manifestRoutes:manifestRoutes.length,inventoryRoutes:listed.size,scheduledRoutes:all.length,attemptedRoutes:attempted,verifiedRoutes:observed.size,matchedRoutes:matched,missingRoutes:missing,untrackedRoutes:untracked,duplicateGroups,unresolvedPublications:journalEntries.size},findings};
 }
}

