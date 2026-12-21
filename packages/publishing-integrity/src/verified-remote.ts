import { tagFailure } from './failure-context.js';
import { PublishingGuard, routeValid } from './content-hash.js';
import { RetryExecutor } from './retry-executor.js';
import { isAuthoritativeNotFound, type RemoteTransport } from './remote-types.js';
import type { ArtifactRef } from './artifact-store.js';

export type RemoteState = {readonly exists:false}|{readonly exists:true;readonly bytes:Uint8Array;readonly hash:string;readonly size:number;readonly contentType?:string};
/** A successful read must explicitly report authoritative metadata, including absence
 * of a content type. The adapter must not infer metadata from the request. */
export class VerifiedRemoteReader {
 constructor(private readonly transport:RemoteTransport,private readonly timeoutMs=15000,private readonly maxResponseBytes=64*1024*1024){if(!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<0)throw new RangeError('invalid response size limit');}
 async read(route:string,signal?:AbortSignal):Promise<RemoteState>{
  if(!routeValid(route))throw new Error('invalid remote route');
  const executor=new RetryExecutor({policy:{operationSafety:'read-only',maxAttempts:1,baseDelayMs:0,maxDelayMs:0,attemptTimeoutMs:this.timeoutMs,maxElapsedMs:this.timeoutMs}});
  const result=await executor.execute(async(_,s):Promise<RemoteState>=>{
   const r=await this.transport.get(route,s);
   if(isAuthoritativeNotFound(r))return {exists:false};
   if(r?.ok!==true||!(r.content instanceof Uint8Array)||r.content.buffer instanceof SharedArrayBuffer||!r.metadata||typeof r.metadata!=='object'||Array.isArray(r.metadata)||(r.metadata.contentType!==undefined&&typeof r.metadata.contentType!=='string'))throw new Error('authoritative bytes or metadata unavailable');
   if(r.content.byteLength>this.maxResponseBytes)throw new RangeError('authoritative response exceeds size limit');
   const bytes=new Uint8Array(r.content);
   const contentType=r.metadata.contentType;
   return {exists:true,bytes,hash:await new PublishingGuard().hash(bytes),size:bytes.length,...(contentType===undefined?{}:{contentType})};
  },signal);
  if(!result.ok)throw new Error('remote read not verified: '+route,{cause:result.error});
  return result.value;
 }
 async expect(route:string,record:(ArtifactRef&{readonly contentType?:string})|null,signal?:AbortSignal):Promise<RemoteState>{
  const state=await this.read(route,signal);
  if(record===null?!state.exists:state.exists&&state.hash===record.hash&&state.size===record.size&&state.contentType===record.contentType)return state;
  throw tagFailure(new Error('remote drift: '+route),{code:'REMOTE_DRIFT',stage:'remote-read',route,remoteMutationPossible:false});
 }
}

