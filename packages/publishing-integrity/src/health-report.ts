import { randomUUID } from 'node:crypto';
import { AtomicManifestStore } from './atomic-manifest-store.js';
import { JournalStore, unresolved, sameIdentity } from './journal-store.js';
import type { LockInspection } from './publishing-lock.js';
import { ArtifactStore, type ArtifactRef } from './artifact-store.js';
import { SnapshotCatalog } from './snapshot-catalog.js';
import { RollbackSnapshots } from './rollback.js';
import { PublishingGuard } from './content-hash.js';
import { RemoteStateReconciler, type ReconciliationReport } from './remote-state-reconciliation.js';
import { FailureReporter, type IncidentReport } from './structured-failure.js';
import { RetryExecutor } from './retry-executor.js';

export type HealthState='pass'|'fail'|'warning'|'unknown';
export type HealthCheckId='manifest'|'journal'|'ownership'|'current-backups'|'snapshot-catalog'|'rollback-readiness'|'remote-reconciliation'|'observation-stability'|'release-evidence';
export type HealthCode='OK'|'MANIFEST_MISSING'|'MANIFEST_INVALID'|'JOURNAL_INVALID'|'JOURNAL_UNRESOLVED'|'LOCK_UNINITIALIZED'|'LOCK_ACTIVE'|'LOCK_DEAD_OWNER'|'LOCK_FOREIGN_OWNER'|'LOCK_RECOVERY_ACTIVE'|'LOCK_INVALID'|'LOCK_UNKNOWN'|'BACKUP_INVALID'|'BACKUP_LIMIT'|'CATALOG_INVALID'|'CATALOG_LIMIT'|'ROLLBACK_UNAVAILABLE'|'REMOTE_DRIFT'|'REMOTE_INCONCLUSIVE'|'STATE_CHANGED'|'EVIDENCE_MISSING'|'EVIDENCE_INVALID'|'EVIDENCE_STALE'|'EVIDENCE_HEAD_MISMATCH'|'EVIDENCE_CHECK_FAILED'|'BUDGET_OR_CANCELLED';
export interface HealthCheck {readonly id:HealthCheckId;readonly state:HealthState;readonly code:HealthCode}
export interface ReleaseEvidence {
 readonly head:string;readonly verifiedAt:string;
 readonly requiredChecksPassed:boolean;readonly stagingVerified:boolean;
 readonly transportVerified:boolean;readonly writerIsolationVerified:boolean;readonly backupDurabilityVerified:boolean;
}
export interface HealthOptions {
 readonly maxElapsedMs?:number;readonly timeoutMs?:number;readonly maxArtifacts?:number;readonly maxSnapshots?:number;
 readonly release?:{readonly expectedHead:string;readonly maxEvidenceAgeMs?:number;readonly loadEvidence:(signal:AbortSignal)=>Promise<ReleaseEvidence>};
}
export interface HealthReport {
 readonly schemaVersion:1;readonly reportId:string;readonly startedAt:string;readonly finishedAt:string;
 readonly status:'healthy'|'degraded'|'unhealthy'|'unknown';
 /** Not deploy authorization. The caller must still acquire real ownership and
  * rerun required checks for the exact deployment head and intended changes. */
 readonly releaseReadiness:'not-requested'|'blocked'|'eligible-for-review';
 readonly releaseHead:string|null;
 readonly checks:readonly HealthCheck[];
 readonly counts:{readonly manifestRoutes:number;readonly unresolvedEntries:number;readonly verifiedArtifacts:number;readonly inspectedSnapshots:number;readonly compatibleSnapshots:number};
 readonly remoteIncidentReport:IncidentReport|null;
}
export interface HealthDependencies {
 readonly manifests:AtomicManifestStore;readonly journals:JournalStore;
 readonly lock:{inspect():Promise<LockInspection>};readonly artifacts:ArtifactStore;readonly catalog:SnapshotCatalog;
 readonly reconciler:RemoteStateReconciler;readonly reporter?:FailureReporter;
}
class ProbeUnavailable extends Error {}
function limit(n:number){if(!Number.isSafeInteger(n)||n<1||n>2147483647)throw Error('invalid health limit');return n;}
const head=/^[a-f0-9]{40}$|^[a-f0-9]{64}$/;
const lockCodes:Record<LockInspection['state'],HealthCode>={idle:'OK',uninitialized:'LOCK_UNINITIALIZED',active:'LOCK_ACTIVE','dead-owner':'LOCK_DEAD_OWNER','foreign-owner':'LOCK_FOREIGN_OWNER','recovery-active':'LOCK_RECOVERY_ACTIVE',invalid:'LOCK_INVALID',unknown:'LOCK_UNKNOWN'};
/** Observational, read-only health aggregation. No locks acquired, repairs,
 * remote writes, deployment or filesystem changes. Inputs are trusted adapters;
 * evidence and report are not signatures or security credentials. */
export class ProductionHealth {
 private readonly deps:HealthDependencies;private readonly opts:HealthOptions;
 private readonly timeout:number;private readonly maxElapsed:number;private readonly maxArtifacts:number;private readonly maxSnapshots:number;
 private readonly reporter:FailureReporter;
 constructor(deps:HealthDependencies,options:HealthOptions={}){
  this.deps=Object.freeze({...deps});this.opts=Object.freeze({...options,...(options.release?{release:Object.freeze({...options.release})}:{})});
  this.timeout=limit(options.timeoutMs??5000);this.maxElapsed=limit(options.maxElapsedMs??90000);this.maxArtifacts=limit(options.maxArtifacts??2000);this.maxSnapshots=limit(options.maxSnapshots??100);
  if(options.release){if(!head.test(options.release.expectedHead))throw Error('invalid expected head');limit(options.release.maxEvidenceAgeMs??3600000);}
  this.reporter=deps.reporter??new FailureReporter();
 }
 async inspect(signal?:AbortSignal):Promise<HealthReport>{
  const startedAt=new Date().toISOString(),start=performance.now(),remaining=()=>Math.floor(this.maxElapsed-(performance.now()-start));
  const checks:HealthCheck[]=[];const set=(id:HealthCheckId,state:HealthState,code:HealthCode)=>checks.push({id,state,code});
  const bounded=async<T>(fn:(s:AbortSignal)=>Promise<T>,wholeBudget=false):Promise<T>=>{
   const ms=Math.min(wholeBudget?this.maxElapsed:this.timeout,remaining());if(ms<1||signal?.aborted)throw new ProbeUnavailable('health budget exhausted');
   const ex=new RetryExecutor({policy:{operationSafety:'read-only',maxAttempts:1,baseDelayMs:0,maxDelayMs:0,maxElapsedMs:ms,attemptTimeoutMs:ms}});
   const result=await ex.execute(async(_,s)=>fn(s),signal);if(!result.ok){if(result.reason==='non-retriable-error')throw result.error;throw new ProbeUnavailable('health probe unavailable');}return result.value;
  };
  const exhausted=()=>signal?.aborted||remaining()<1;
  let baseline:Awaited<ReturnType<AtomicManifestStore['load']>>|undefined,journal:Awaited<ReturnType<JournalStore['load']>>|undefined,lock:LockInspection|undefined,audit:ReconciliationReport|undefined,remoteIncidentReport:IncidentReport|null=null;
  let inspectedSnapshots=0,compatibleSnapshots=0,unresolvedEntries=0,artifactAttempts=0,evidenceValidUntil=0;
  const checked=new Set<string>();
  const verifyArtifact=async(ref:ArtifactRef)=>{
   const key=ref.hash+':'+ref.size;if(checked.has(key))return true;
   if(artifactAttempts>=this.maxArtifacts||exhausted())return false;
   artifactAttempts++;await bounded(()=>this.deps.artifacts.get(ref));checked.add(key);return true;
  };
  try{baseline=await bounded(()=>this.deps.manifests.load());set('manifest',baseline.manifest?'pass':'unknown',baseline.manifest?'OK':'MANIFEST_MISSING');}catch(e){set('manifest',e instanceof ProbeUnavailable?'unknown':'fail',e instanceof ProbeUnavailable?'BUDGET_OR_CANCELLED':'MANIFEST_INVALID');}
  try{journal=await bounded(()=>this.deps.journals.load());unresolvedEntries=journal.journal?.entries.filter(unresolved).length??0;set('journal',unresolvedEntries?'fail':'pass',unresolvedEntries?'JOURNAL_UNRESOLVED':'OK');}catch(e){set('journal',e instanceof ProbeUnavailable?'unknown':'fail',e instanceof ProbeUnavailable?'BUDGET_OR_CANCELLED':'JOURNAL_INVALID');}
  try{
   lock=await bounded(()=>this.deps.lock.inspect());
   const state=lock.state==='idle'?'pass':lock.state==='active'||lock.state==='uninitialized'||lock.state==='unknown'?'unknown':'fail';
   set('ownership',state,lockCodes[lock.state]??'LOCK_UNKNOWN');
  }catch{set('ownership','unknown','LOCK_UNKNOWN');}
  if(!baseline?.manifest)set('current-backups','unknown','MANIFEST_MISSING');
  else{
   try{let complete=true;for(const record of Object.values(baseline.manifest.entries))if(!await verifyArtifact(record)){complete=false;break;}
    set('current-backups',complete?'pass':'unknown',complete?'OK':'BACKUP_LIMIT');
   }catch(e){set('current-backups',e instanceof ProbeUnavailable?'unknown':'fail',e instanceof ProbeUnavailable?'BUDGET_OR_CANCELLED':'BACKUP_INVALID');}
  }
  try{
   const inventory=await bounded(s=>this.deps.catalog.listBounded(this.maxSnapshots,this.maxSnapshots+Math.min(this.maxSnapshots,1000)+1,s));let complete=inventory.complete;
   const entries=inventory.entries;
   const snapshots=new RollbackSnapshots(this.deps.artifacts);const guard=new PublishingGuard();
   const nullFingerprint=await guard.computeManifestFingerprint(null);
   for(const entry of entries){
    if(inspectedSnapshots>=this.maxSnapshots||exhausted()){complete=false;break;}
    inspectedSnapshots++;
    if(!entry.snapshot){if(entry.baseFingerprint!==nullFingerprint)throw Error('bad null snapshot fingerprint');continue;}
    if(!await verifyArtifact(entry.snapshot)){complete=false;break;}
    const target=await bounded(()=>snapshots.load(entry.snapshot!));
    if(await guard.computeManifestFingerprint(target)!==entry.baseFingerprint)throw Error('snapshot fingerprint mismatch');
    let valid=true;for(const record of Object.values(target.entries))if(!await verifyArtifact(record)){valid=false;break;}
    if(!valid){complete=false;break;}
    if(baseline?.manifest){const live=baseline.manifest.entries;if(Object.keys(live).every(r=>Object.hasOwn(target.entries,r))&&Object.keys(target.entries).some(r=>!Object.hasOwn(live,r)||!sameIdentity(live[r],target.entries[r])))compatibleSnapshots++;}
   }
   set('snapshot-catalog',complete?'pass':'unknown',complete?'OK':'CATALOG_LIMIT');
  }catch(e){set('snapshot-catalog',e instanceof ProbeUnavailable?'unknown':'fail',e instanceof ProbeUnavailable?'BUDGET_OR_CANCELLED':'CATALOG_INVALID');}
  set('rollback-readiness',compatibleSnapshots?'pass':'warning',compatibleSnapshots?'OK':'ROLLBACK_UNAVAILABLE');
  try{
   audit=await bounded(s=>this.deps.reconciler.audit(s),true);remoteIncidentReport=this.reporter.fromReconciliation(audit);
   const clean=audit.status==='clean'&&audit.complete&&remoteIncidentReport.status==='success';
   set('remote-reconciliation',clean?'pass':audit.status==='drift'&&audit.complete?'fail':'unknown',clean?'OK':audit.status==='drift'&&audit.complete?'REMOTE_DRIFT':'REMOTE_INCONCLUSIVE');
  }catch{set('remote-reconciliation','unknown','REMOTE_INCONCLUSIVE');}
  if(this.opts.release){
   const r=this.opts.release;
   try{
    const e=await bounded(r.loadEvidence);
    let code:HealthCode='OK';
    const timestamp=typeof e?.verifiedAt==='string'?Date.parse(e.verifiedAt):NaN;
    if(!e||typeof e.head!=='string'||!head.test(e.head)||!Number.isFinite(timestamp)||new Date(timestamp).toISOString()!==e.verifiedAt)code='EVIDENCE_INVALID';
    else if(e.head!==r.expectedHead)code='EVIDENCE_HEAD_MISMATCH';
    else if(timestamp>Date.now()||Date.now()-timestamp>(r.maxEvidenceAgeMs??3600000))code='EVIDENCE_STALE';
    else if([e.requiredChecksPassed,e.stagingVerified,e.transportVerified,e.writerIsolationVerified,e.backupDurabilityVerified].some(x=>x!==true))code='EVIDENCE_CHECK_FAILED';
    if(code==='OK')evidenceValidUntil=timestamp+(r.maxEvidenceAgeMs??3600000);
    set('release-evidence',code==='OK'?'pass':'fail',code);
   }catch{set('release-evidence','unknown','EVIDENCE_MISSING');}
  }
  try{
   const m=await bounded(()=>this.deps.manifests.load()),j=await bounded(()=>this.deps.journals.load()),l=await bounded(()=>this.deps.lock.inspect());
   const stable=!!baseline&&!!journal&&!!lock&&lock.revision!==null&&l.revision===lock.revision&&l.state===lock.state&&m.revision===baseline.revision&&j.revision===journal.revision&&!!audit&&audit.localStateStable&&audit.manifestRevision===baseline.revision&&audit.journalRevision===journal.revision&&!exhausted();
   set('observation-stability',stable?'pass':'unknown',stable?'OK':'STATE_CHANGED');
  }catch{set('observation-stability','unknown','STATE_CHANGED');}
  if(evidenceValidUntil&&Date.now()>evidenceValidUntil){const i=checks.findIndex(c=>c.id==='release-evidence');if(i>=0)checks[i]={id:'release-evidence',state:'fail',code:'EVIDENCE_STALE'};}
  const operational=checks.filter(c=>c.id!=='release-evidence');
  const status=operational.some(c=>c.state==='fail')?'unhealthy':operational.some(c=>c.state==='unknown')?'unknown':operational.some(c=>c.state==='warning')?'degraded':'healthy';
  const releaseReadiness=!this.opts.release?'not-requested':checks.every(c=>c.state==='pass')&&!exhausted()?'eligible-for-review':'blocked';
  return {schemaVersion:1,reportId:randomUUID(),startedAt,finishedAt:new Date().toISOString(),status,releaseReadiness,releaseHead:this.opts.release?.expectedHead??null,checks,counts:{manifestRoutes:Object.keys(baseline?.manifest?.entries??{}).length,unresolvedEntries,verifiedArtifacts:checked.size,inspectedSnapshots,compatibleSnapshots},remoteIncidentReport};
 }
}
