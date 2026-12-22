import type { WordPressApiErrorBody } from './wordpress-types.js';
export type WordPressErrorKind='configuration'|'origin'|'redirect'|'timeout'|'cancelled'|'transport'|'http'|'response-size'|'schema'|'capability'|'lease'|'idempotency-conflict'|'precondition'|'mutation-uncertain'|'authoritative-read'|'inventory'|'safety';
/** No raw remote body or transport cause is retained (may contain credentials). */
export class WordPressError extends Error {
 constructor(message:string,readonly kind:WordPressErrorKind,readonly code:string,readonly definitive=false,readonly mutationApplied:boolean|null=null){super(message);this.name=new.target.name;}
}
export class WordPressConfigurationError extends WordPressError {constructor(message='invalid WordPress configuration'){super(message,'configuration','CONFIGURATION_INVALID',true,false)}}
export class WordPressOriginError extends WordPressError {constructor(){super('unexpected WordPress origin','origin','ORIGIN_MISMATCH')}}
export class WordPressRedirectError extends WordPressError {constructor(){super('WordPress redirect refused','redirect','REDIRECT_REJECTED')}}
export class WordPressTimeoutError extends WordPressError {constructor(){super('WordPress request timed out','timeout','REQUEST_TIMEOUT')}}
export class WordPressCancelledError extends WordPressError {constructor(){super('WordPress request cancelled','cancelled','REQUEST_CANCELLED')}}
export class WordPressRequestError extends WordPressError {constructor(){super('WordPress request failed','transport','REQUEST_FAILED')}}
export class WordPressResponseSizeError extends WordPressError {constructor(){super('WordPress response exceeds byte limit','response-size','RESPONSE_TOO_LARGE')}}
export class WordPressSchemaError extends WordPressError {constructor(message='invalid WordPress response'){super(message,'schema','RESPONSE_SCHEMA_INVALID')}}
export class WordPressCapabilityError extends WordPressError {constructor(message='required WordPress capability missing'){super(message,'capability','CAPABILITY_UNAVAILABLE',true,false)}}
export class WordPressLeaseError extends WordPressError {constructor(code='LEASE_INVALID'){super('WordPress lease refused','lease',code,true,false)}}
export class WordPressIdempotencyConflictError extends WordPressError {constructor(){super('WordPress idempotency conflict','idempotency-conflict','IDEMPOTENCY_CONFLICT',true,false)}}
export class WordPressPreconditionError extends WordPressError {constructor(code='PRECONDITION_FAILED'){super('WordPress precondition refused','precondition',code,true,false)}}
export class WordPressDefinitiveRefusalError extends WordPressError {constructor(code:string){super('WordPress commit definitively refused','http',code,true,false)}}
export class WordPressMutationUncertainError extends WordPressError {constructor(readonly transactionId:string,readonly idempotencyKey:string,readonly route:string){super('commit outcome uncertain; reconcile before any further mutation','mutation-uncertain','REMOTE_WRITE_UNCERTAIN')}}
export class WordPressAuthoritativeReadError extends WordPressError {constructor(){super('authoritative WordPress read could not be verified','authoritative-read','AUTHORITATIVE_READ_FAILED')}}
export class WordPressInventoryIncompleteError extends WordPressError {constructor(readonly reason:string){super('authoritative WordPress inventory incomplete','inventory','INVENTORY_INCOMPLETE')}}
export class WordPressSafetyError extends WordPressError {constructor(){super('unfenced WordPress put disabled','safety','UNSAFE_OPERATION_REFUSED',true,false)}}
/** Evidence contains only validated protocol fields, not diagnostic text or raw bodies. */
export class WordPressHttpError extends WordPressError {
 #evidence:WordPressApiErrorBody|null;
 constructor(readonly status:number,evidence:WordPressApiErrorBody|null){super(`WordPress HTTP ${status}`,'http',evidence?.code??`HTTP_${status}`);this.#evidence=evidence;}
 get evidence(){return this.#evidence;}
}
/** Kept as a helper for callers; client errors themselves never incorporate remote text. */
export function redactSecrets(text:string,secrets:readonly string[]=[]):string {let out=text.replace(/(?:Basic|Bearer)\s+[^\s,;]+/gi,'[REDACTED]').replace(/(?:authorization|password)\s*[:=]\s*[^\s,;]+/gi,'[REDACTED]');for(const s of secrets)if(s)out=out.split(s).join('[REDACTED]');return out;}
