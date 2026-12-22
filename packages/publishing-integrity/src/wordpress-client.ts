import {randomUUID} from 'node:crypto';
import * as E from './wordpress-errors.js';
import {parseJsonStrict,validateApiErrorBody} from './wordpress-validation.js';
export type FetchLike=(input:string|URL,init?:RequestInit)=>Promise<Response>;
export interface WordPressCredentials {readonly username:string;readonly applicationPassword:string}
export interface WordPressClientConfig {readonly origin:string;readonly credentials:WordPressCredentials;readonly fetchImpl?:FetchLike|undefined;readonly timeoutMs?:number|undefined;readonly maxResponseBytes?:number|undefined;readonly userAgent?:string|undefined}
export interface WordPressRequestOptions {readonly method:'GET'|'POST';readonly path:string;readonly query?:Readonly<Record<string,string>>|undefined;readonly body?:unknown;readonly signal?:AbortSignal|undefined;readonly timeoutMs?:number|undefined;readonly maxResponseBytes?:number|undefined}
export const WORDPRESS_NONCE_HEADER='X-THC-Request-Nonce';
function limit(n:number,max=2147483647):number{if(!Number.isSafeInteger(n)||n<1||n>max)throw new E.WordPressConfigurationError();return n}
function origin(value:string):string{try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash)return u.origin}catch{}throw new E.WordPressConfigurationError('HTTPS origin required')}
function cancel(body:ReadableStream<Uint8Array>|null){try{void body?.cancel().catch(()=>{})}catch{}}
async function bounded(response:Response,max:number,signal:AbortSignal):Promise<string>{
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max)){cancel(response.body);throw new E.WordPressResponseSizeError()}
 if(!response.body)return '';
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 const stop=()=>{void reader.cancel().catch(()=>{})};signal.addEventListener('abort',stop,{once:true});
 try{while(true){if(signal.aborted)throw new E.WordPressCancelledError();const r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>max){stop();throw new E.WordPressResponseSizeError()}chunks.push(new Uint8Array(r.value))}
  if(signal.aborted)throw new E.WordPressCancelledError();
  try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks,total))}catch{throw new E.WordPressSchemaError('invalid UTF-8')}
 }finally{signal.removeEventListener('abort',stop);reader.releaseLock()}
}
export class WordPressClient {
 readonly origin:string;
 #authorization:string;#fetch:FetchLike;#timeout:number;#max:number;#agent:string;
 constructor(c:WordPressClientConfig){this.origin=origin(c.origin);const u=c.credentials?.username,p=c.credentials?.applicationPassword;if(typeof u!=='string'||!u||u.includes(':')||typeof p!=='string'||!p||/[\x00-\x1f\x7f]/.test(u+p))throw new E.WordPressConfigurationError('invalid credentials');this.#authorization='Basic '+Buffer.from(u+':'+p).toString('base64');this.#fetch=c.fetchImpl??globalThis.fetch;this.#timeout=limit(c.timeoutMs??15000);this.#max=limit(c.maxResponseBytes??32*1024*1024,64*1024*1024);this.#agent=c.userAgent??'THC-Publishing-Integrity/2C-B'}
 async requestJson<T=unknown>(o:WordPressRequestOptions):Promise<T>{
  if(o.signal?.aborted)throw new E.WordPressCancelledError();
  if(!/^\/wp-json\/thc-publishing\/v1\/[a-z]+(?:\/[a-z]+)?$/.test(o.path))throw new E.WordPressConfigurationError('invalid plugin path');
  const target=new URL(o.path,this.origin);for(const [k,v] of Object.entries(o.query??{}))target.searchParams.set(k,v);
  const timeout=Math.min(this.#timeout,limit(o.timeoutMs??this.#timeout)),max=Math.min(this.#max,limit(o.maxResponseBytes??this.#max,64*1024*1024));
  const nonce=randomUUID(),controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined,abort:()=>void=()=>{};
  const stop=new Promise<never>((_,reject)=>{abort=()=>{reject(new E.WordPressCancelledError());controller.abort()};o.signal?.addEventListener('abort',abort,{once:true});if(o.signal?.aborted)abort();timer=setTimeout(()=>{reject(new E.WordPressTimeoutError());controller.abort()},timeout)});
  const work=async():Promise<T>=>{
   if(controller.signal.aborted)throw new E.WordPressCancelledError();
   const headers:Record<string,string>={Authorization:this.#authorization,Accept:'application/json','Cache-Control':'no-store',Pragma:'no-cache','User-Agent':this.#agent,[WORDPRESS_NONCE_HEADER]:nonce};
   let body:string|undefined;if(o.body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(o.body)}
   let response:Response;try{response=await this.#fetch(target.toString(),{method:o.method,headers,...(body===undefined?{}:{body}),redirect:'manual',credentials:'omit',cache:'no-store',signal:controller.signal})}catch{throw new E.WordPressRequestError()}
   try{
    if(controller.signal.aborted)throw new E.WordPressCancelledError();
    if(response.redirected||response.status>=300&&response.status<400)throw new E.WordPressRedirectError();
    if(response.url){const actual=new URL(response.url);if(actual.origin!==this.origin||actual.href!==target.href)throw new E.WordPressOriginError()}
    if(response.headers.get(WORDPRESS_NONCE_HEADER)!==nonce||!/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control')??''))throw new E.WordPressSchemaError('unverified response freshness');
    if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw new E.WordPressSchemaError('expected JSON response');
    const raw=parseJsonStrict(await bounded(response,max,controller.signal));
    if(!response.ok)throw new E.WordPressHttpError(response.status,validateApiErrorBody(raw));
    return raw as T;
   }finally{cancel(response.body)}
  };
  try{return await Promise.race([stop,work()])}finally{clearTimeout(timer);o.signal?.removeEventListener('abort',abort)}
 }
}
