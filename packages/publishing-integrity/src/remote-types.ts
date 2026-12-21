import { PublishingGuard, routeValid } from './content-hash.js';
export type PutResult = {readonly ok:true;readonly etag?:string}|{readonly ok:false;readonly error:unknown;readonly uncertain:boolean};
/** Only explicit, structurally valid refusal is definitive. No retry is authorized here. */
export function classifyPutOutcome(result:unknown):'transport-confirmed'|'definitive-failure'|'uncertain' {
 if(!result||typeof result!=='object')return 'uncertain';
 const r=result as Record<string,unknown>;
 if(r.ok===true)return 'transport-confirmed';
 if(r.ok===false&&r.uncertain===false&&Object.hasOwn(r,'error'))return 'definitive-failure';
 return 'uncertain';
}
export function isAuthoritativeNotFound(result:unknown):boolean {
 if(!result||typeof result!=='object')return false;
 const r=result as Record<string,unknown>;
 return r.ok===false&&r.notFound===true&&Object.hasOwn(r,'error');
}
export type GetResult = {readonly ok:true;readonly content:Uint8Array;readonly hash?:string;readonly metadata?:{readonly contentType?:string}}|{readonly ok:false;readonly error:unknown;readonly notFound?:boolean};
export interface PutMeta {readonly hash:string;readonly size:number;readonly contentType?:string}
export interface RemoteEntry {readonly route:string;readonly hash:string;readonly size:number;readonly lastModified?:string}
/** get must read authoritative stored bytes, bypassing caches and transformations. */
export interface RemoteTransport {put(route:string,content:Uint8Array,meta:PutMeta,signal?:AbortSignal):Promise<PutResult>;get(route:string,signal?:AbortSignal):Promise<GetResult>;list(prefix?:string,signal?:AbortSignal):Promise<readonly RemoteEntry[]>}
export type VerifyResult = {ok:true;actualHash:string;actualSize:number}|{ok:false;reason:'not-found'|'hash-mismatch'|'size-mismatch'|'get-error'|'no-content'|'invalid-input'|'response-too-large';uncertain?:boolean;actualHash?:string;actualSize?:number};
export interface ContentVerifier {verify(route:string,expectedHash:string,expectedSize:number,signal?:AbortSignal):Promise<VerifyResult>}
export class DefaultContentVerifier implements ContentVerifier {
 constructor(private readonly transport:RemoteTransport,private readonly guard:PublishingGuard,private readonly timeoutMs=15000,private readonly maxResponseBytes=64*1024*1024){if(!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<0)throw new RangeError('invalid response size limit');if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>2147483647)throw new RangeError('invalid timeout');}
 async verify(route:string,expectedHash:string,expectedSize:number,signal?:AbortSignal):Promise<VerifyResult>{
  if(!routeValid(route)||typeof expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(expectedHash)||!Number.isSafeInteger(expectedSize)||expectedSize<0)return {ok:false,reason:'invalid-input'};
  const controller=new AbortController();const abort=()=>controller.abort(signal?.reason);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  let timer:ReturnType<typeof setTimeout>|undefined;
  const failure:VerifyResult={ok:false,reason:'get-error',uncertain:true};
  try{
   if(controller.signal.aborted)return failure;
   const stop=new Promise<VerifyResult>(resolve=>{controller.signal.addEventListener('abort',()=>resolve(failure),{once:true});timer=setTimeout(()=>controller.abort(),this.timeoutMs);});
   const work=async():Promise<VerifyResult>=>{const r=await this.transport.get(route,controller.signal);if(!r||typeof r.ok!=='boolean')return failure;if(!r.ok)return isAuthoritativeNotFound(r)?{ok:false,reason:'not-found'}:failure;if(!(r.content instanceof Uint8Array)||r.content.buffer instanceof SharedArrayBuffer)return {ok:false,reason:'no-content',uncertain:true};if(r.content.byteLength>this.maxResponseBytes)return {ok:false,reason:'response-too-large',uncertain:true};const bytes=new Uint8Array(r.content);const actualHash=await this.guard.hash(bytes);const actualSize=bytes.length;if(actualHash!==expectedHash)return {ok:false,reason:'hash-mismatch',actualHash,actualSize};if(actualSize!==expectedSize)return {ok:false,reason:'size-mismatch',actualHash,actualSize};return {ok:true,actualHash,actualSize};};
   const result=await Promise.race([stop,work()]);return controller.signal.aborted?failure:result;
  }catch{return failure;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
 }
}

