/** Internal provenance registry: no message parsing, no mutation of errors or
 * public results, and no serialized raw exception context. */
export type FailureCode='INVALID_INPUT'|'LOCK_UNAVAILABLE'|'OWNERSHIP_LOST'|'QUIESCENCE_UNVERIFIED'|'FENCE_REJECTED'|'JOURNAL_UNRESOLVED'|'JOURNAL_FAILURE'|'MANIFEST_FAILURE'|'STALE_PLAN'|'REMOTE_DRIFT'|'REMOTE_READ_UNVERIFIED'|'BACKUP_FAILURE'|'ROLLBACK_BLOCKED'|'REMOTE_WRITE_UNCERTAIN'|'REMOTE_WRITE_REFUSED'|'REMOTE_VERIFICATION_FAILED'|'CANCELLED'|'LOCK_RELEASE_FAILED'|'INCOMPLETE_PUBLICATION'|'RECOVERY_BLOCKED'|'UNEXPECTED_FAILURE';
export type FailureStage='input'|'lock'|'journal'|'ownership'|'fencing'|'manifest'|'planning'|'remote-read'|'backup'|'write'|'verify'|'commit'|'settle'|'release'|'recovery'|'unknown';
export interface FailureContext {readonly code:FailureCode;readonly stage:FailureStage;readonly remoteMutationPossible:boolean;readonly route?:string;readonly transactionId?:string}
const contexts=new WeakMap<object,FailureContext>();
export function tagFailure<T extends object>(value:T,context:FailureContext):T{contexts.set(value,Object.freeze({...context}));return value;}
export function failureContext(value:unknown):FailureContext|undefined{return value!==null&&(typeof value==='object'||typeof value==='function')?contexts.get(value as object):undefined;}
export function tagThrown(error:unknown,context:FailureContext):object{
 const value=error!==null&&(typeof error==='object'||typeof error==='function')?error as object:new Error('publishing operation failed');
 const previous=failureContext(value);
 return tagFailure(value,previous?{...context,...previous,remoteMutationPossible:context.remoteMutationPossible||previous.remoteMutationPossible}:context);
}
