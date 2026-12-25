import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { failureContext, type FailureCode, type FailureContext, type FailureStage } from './failure-context.js';
import type { ReconciliationReport, FindingCode } from './remote-state-reconciliation.js';
import type { TransactionalCoordinator, PublishResult } from './transactional-coordinator.js';
import type { CrashRecovery } from './crash-recovery.js';
import type { PublishCandidate } from './content-hash.js';
import type { RetryOutcome } from './retry-executor.js';

export type IncidentSeverity='info'|'warning'|'error'|'critical';
export type IncidentAction='none'|'review-input'|'establish-exclusive-ownership'|'repair-backup-storage'|'inspect-local-state'|'reconcile-before-write'|'verify-remote-state'|'review-duplicate-content'|'complete-audit'|'review-manually';
type AuditCode=`AUDIT_${FindingCode}`;
type RetryCode='READ_TIMEOUT'|'READ_RETRIES_EXHAUSTED'|'READ_FAILED';
export type IncidentCode=FailureCode|AuditCode|RetryCode|'UNKNOWN_AUDIT_FINDING';
export interface Incident {
 readonly code:IncidentCode;readonly severity:IncidentSeverity;readonly action:IncidentAction;
 readonly stage:FailureStage|'audit'|'retry';
 readonly routeRef?:string;readonly routeRefs?:readonly string[];readonly transactionRef?:string;
 readonly remoteMutationPossible:boolean;
}
export interface IncidentReport {
 readonly schemaVersion:1;readonly reportId:string;readonly createdAt:string;
 readonly operation:'publish'|'rollback'|'recovery'|'reconciliation'|'retry';
 readonly status:'success'|'partial'|'blocked'|'failed'|'inconclusive';
 readonly severity:IncidentSeverity;readonly requiresHumanReview:boolean;
 readonly incidents:readonly Incident[];readonly totalIncidents:number;readonly omittedIncidents:number;
 readonly counts?:Readonly<Record<string,number>>;
}
const definitions:Record<FailureCode,readonly [IncidentSeverity,IncidentAction]>={
 INVALID_INPUT:['error','review-input'],LOCK_UNAVAILABLE:['error','establish-exclusive-ownership'],OWNERSHIP_LOST:['critical','establish-exclusive-ownership'],QUIESCENCE_UNVERIFIED:['critical','establish-exclusive-ownership'],FENCE_REJECTED:['critical','establish-exclusive-ownership'],JOURNAL_UNRESOLVED:['critical','reconcile-before-write'],JOURNAL_FAILURE:['error','inspect-local-state'],MANIFEST_FAILURE:['error','inspect-local-state'],STALE_PLAN:['error','reconcile-before-write'],REMOTE_DRIFT:['error','verify-remote-state'],REMOTE_READ_UNVERIFIED:['error','verify-remote-state'],BACKUP_FAILURE:['error','repair-backup-storage'],ROLLBACK_BLOCKED:['error','review-manually'],REMOTE_WRITE_UNCERTAIN:['critical','reconcile-before-write'],REMOTE_WRITE_REFUSED:['error','review-manually'],REMOTE_VERIFICATION_FAILED:['critical','reconcile-before-write'],CANCELLED:['warning','review-manually'],LOCK_RELEASE_FAILED:['critical','establish-exclusive-ownership'],INCOMPLETE_PUBLICATION:['error','review-manually'],RECOVERY_BLOCKED:['critical','reconcile-before-write'],UNEXPECTED_FAILURE:['error','review-manually']
};
const auditDefs:Record<FindingCode,readonly [IncidentSeverity,IncidentAction]>={
 'manifest-invalid':['error','inspect-local-state'],'journal-invalid':['critical','inspect-local-state'],'inventory-unavailable':['error','complete-audit'],'inventory-incomplete':['warning','complete-audit'],'inventory-invalid-route':['error','review-input'],'inventory-duplicate-route':['error','complete-audit'],'inventory-omission':['error','complete-audit'],'inventory-stale-entry':['error','complete-audit'],'manifest-uninitialized':['warning','inspect-local-state'],'missing-remote':['error','verify-remote-state'],'untracked-remote':['error','verify-remote-state'],'content-hash-mismatch':['error','verify-remote-state'],'size-mismatch':['error','verify-remote-state'],'metadata-mismatch':['error','verify-remote-state'],'read-unverified':['error','verify-remote-state'],'route-unsupported':['error','review-input'],'duplicate-content':['info','review-duplicate-content'],'unresolved-publication':['critical','reconcile-before-write'],'manifest-conflict':['critical','reconcile-before-write'],'scan-limit':['warning','complete-audit'],'cancelled':['warning','complete-audit'],'local-state-changed':['error','complete-audit'],'quiescence-unverified':['warning','establish-exclusive-ownership']
};
const rank:Record<IncidentSeverity,number>={info:0,warning:1,error:2,critical:3};
const safeCount=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:0;
const stages=new Set<FailureStage>(['input','lock','journal','ownership','fencing','manifest','planning','remote-read','backup','write','verify','commit','settle','release','recovery','unknown']);
export interface FailureReporterOptions {readonly correlationKey?:Uint8Array;readonly maxIncidents?:number}
/**
 * Privacy by construction: only controlled enums, generated IDs/timestamps,
 * bounded numeric counters and keyed pseudonyms leave this module. Raw error
 * messages, names, stacks, causes, URL strings, bodies and metadata are omitted.
 * Keep a supplied key private; default random key correlates within one instance.
 */
export class FailureReporter {
 private readonly key:Uint8Array;private readonly maxIncidents:number;
 constructor(options:FailureReporterOptions={}){
  if(options.correlationKey!==undefined&&(!(options.correlationKey instanceof Uint8Array)||options.correlationKey.length<32))throw Error('correlation key must contain at least 32 bytes');
  this.key=options.correlationKey===undefined?randomBytes(32):new Uint8Array(options.correlationKey);
  this.maxIncidents=options.maxIncidents??200;if(!Number.isSafeInteger(this.maxIncidents)||this.maxIncidents<1||this.maxIncidents>10000)throw Error('invalid incident limit');
 }
 private ref(domain:'route'|'transaction',value:unknown):string|undefined{return typeof value==='string'&&value.length>0&&value.length<=4096?createHmac('sha256',this.key).update(domain+'\0').update(value).digest('hex'):undefined;}
 private refs(route?:string,transaction?:string){const routeRef=this.ref('route',route),transactionRef=this.ref('transaction',transaction);return {...(routeRef?{routeRef}:{}),...(transactionRef?{transactionRef}:{})};}
 private incident(context:FailureContext):Incident{
  const code=Object.hasOwn(definitions,context.code)?context.code:'UNEXPECTED_FAILURE';const [severity,action]=definitions[code];
  // Any potential mutation takes priority over more specific diagnostic advice.
  return {code,severity:context.remoteMutationPossible?'critical':severity,action:context.remoteMutationPossible?'reconcile-before-write':action,stage:stages.has(context.stage)?context.stage:'unknown',remoteMutationPossible:context.remoteMutationPossible===true,...this.refs(context.route,context.transactionId)};
 }
 private report(operation:IncidentReport['operation'],status:IncidentReport['status'],all:readonly Incident[],counts?:Readonly<Record<string,number>>):IncidentReport{
  const level=all.reduce<IncidentSeverity>((a,b)=>rank[b.severity]>rank[a]?b.severity:a,'info');
  return {schemaVersion:1,reportId:randomUUID(),createdAt:new Date().toISOString(),operation,status,severity:level,requiresHumanReview:status!=='success'||all.length>0,incidents:all.slice(0,this.maxIncidents),totalIncidents:all.length,omittedIncidents:Math.max(0,all.length-this.maxIncidents),...(counts?{counts}:{})};
 }
 fromPublication(result:PublishResult,operation:'publish'|'rollback'='publish'):IncidentReport{
  const status=result.blocked?'blocked':result.complete?'success':result.published>0?'partial':'failed';
  const context=failureContext(result)??{code:result.blocked?'REMOTE_WRITE_UNCERTAIN':'INCOMPLETE_PUBLICATION',stage:'unknown',remoteMutationPossible:result.blocked||result.published>0,...(result.transactionId===undefined?{}:{transactionId:result.transactionId})};
  return this.report(operation,status,status==='success'?[]:[this.incident(context)],{published:safeCount(result.published),skipped:safeCount(result.skipped)});
 }
 fromError(error:unknown,operation:'publish'|'rollback'|'recovery'):IncidentReport{
  // Unknown origin means we cannot prove no remote mutation took place.
  const context=failureContext(error)??{code:'UNEXPECTED_FAILURE',stage:'unknown',remoteMutationPossible:true};
  return this.report(operation,context.remoteMutationPossible?'blocked':'failed',[this.incident(context)]);
 }
 fromRecovery(result:{recovered:number;blocked:boolean}):IncidentReport{
  return this.report('recovery',result.blocked?'blocked':'success',result.blocked?[this.incident({code:'RECOVERY_BLOCKED',stage:'recovery',remoteMutationPossible:true})]:[],{recovered:safeCount(result.recovered)});
 }
 fromReconciliation(result:ReconciliationReport):IncidentReport{
  const incidents:Incident[]=result.findings.map(f=>{
   if(!Object.hasOwn(auditDefs,f.code))return {code:'UNKNOWN_AUDIT_FINDING',severity:'error',action:'complete-audit',stage:'audit',remoteMutationPossible:false};
   const [severity,action]=auditDefs[f.code];
   const routeRefs=Array.isArray(f.routes)?f.routes.slice(0,100).map(r=>this.ref('route',r)).filter((r):r is string=>r!==undefined):undefined;
   return {code:`AUDIT_${f.code}`,severity,action,stage:'audit',remoteMutationPossible:f.code==='unresolved-publication'||f.code==='manifest-conflict',...this.refs(f.route,f.transactionId),...(routeRefs?{routeRefs}:{})};
  });
  const status=result.status==='clean'&&result.complete===true&&(result.manifestFingerprint!==null)&&!incidents.some(i=>rank[i.severity]>=rank.error)?'success':result.status==='drift'&&result.complete===true?'blocked':'inconclusive';
  const c=result.counts;
  return this.report('reconciliation',status,incidents,{manifestRoutes:safeCount(c.manifestRoutes),inventoryRoutes:safeCount(c.inventoryRoutes),attemptedRoutes:safeCount(c.attemptedRoutes),verifiedRoutes:safeCount(c.verifiedRoutes),matchedRoutes:safeCount(c.matchedRoutes),missingRoutes:safeCount(c.missingRoutes),untrackedRoutes:safeCount(c.untrackedRoutes),duplicateGroups:safeCount(c.duplicateGroups),unresolvedPublications:safeCount(c.unresolvedPublications)});
 }
 fromRetry<T>(outcome:RetryOutcome<T>,safety:'read-only'|'remote-write'):IncidentReport{
  if(outcome.ok)return this.report('retry','success',[],{attempts:safeCount(outcome.attempts)});
  const possible=outcome.reason==='uncertain-outcome'||safety==='remote-write'&&outcome.attempts!==0;
  if(possible)return this.report('retry','blocked',[this.incident({code:'REMOTE_WRITE_UNCERTAIN',stage:'write',remoteMutationPossible:true})],{attempts:safeCount(outcome.attempts)});
  const code=outcome.reason==='cancelled'?'CANCELLED':outcome.reason==='timeout'||outcome.reason==='max-elapsed'?'READ_TIMEOUT':outcome.reason==='max-attempts'?'READ_RETRIES_EXHAUSTED':'READ_FAILED';
  return this.report('retry','failed',[{code,severity:code==='CANCELLED'?'warning':'error',action:'review-manually',stage:'retry',remoteMutationPossible:false}],{attempts:safeCount(outcome.attempts)});
 }
 /** Opt-in boundary: callers receive safe reports, and no raw thrown errors.
  * This wrapper never automatically retries or performs recovery. */
 async publish(coordinator:TransactionalCoordinator,candidates:readonly PublishCandidate[],signal?:AbortSignal):Promise<IncidentReport>{try{return this.fromPublication(await coordinator.publish(candidates,signal));}catch(e){return this.fromError(e,'publish');}}
 async rollback(coordinator:TransactionalCoordinator,id:string,fingerprint:string,signal?:AbortSignal):Promise<IncidentReport>{try{return this.fromPublication(await coordinator.rollback(id,fingerprint,signal),'rollback');}catch(e){return this.fromError(e,'rollback');}}
 async recover(recovery:CrashRecovery,options:Parameters<CrashRecovery['recover']>[0]):Promise<IncidentReport>{try{return this.fromRecovery(await recovery.recover(options));}catch(e){return this.fromError(e,'recovery');}}
}
