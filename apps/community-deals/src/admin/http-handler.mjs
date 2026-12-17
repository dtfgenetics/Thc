// Transport adapter for a private, same-origin HTTPS administration service.
// No listening socket, login endpoint, cookies, CORS or public publishing.
export const ADMIN_PATH='/api/community-deals/admin/v1/command';
export const MAX_BODY_BYTES=128*1024;
const commands=new Set(['merchant','source','ingest','feed','evidence','review','authorize','queue','audit','partner','partner-event','partner-import-preview','partner-import-commit','email-intake-preview','email-intake-commit','email-candidate','partners','revalidation']);
const headers=Object.freeze({'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'"});
const reply=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
const error=(status,code,extra)=>reply(status,{error:code},extra);
class BodyError extends Error{constructor(status){super('invalid-body');this.status=status;}}
async function body(request){
  const length=request.headers.get('content-length');
  if(length!==null&&(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))))throw new BodyError(400);
  if(length!==null&&Number(length)>MAX_BODY_BYTES)throw new BodyError(413);
  if(!request.body)throw new BodyError(400);
  const reader=request.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let n=0,text='';
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY_BYTES){await reader.cancel();throw new BodyError(413);}text+=decoder.decode(value,{stream:true});}
    text+=decoder.decode();
    if(length!==null&&Number(length)!==n)throw new BodyError(400);
    return JSON.parse(text);
  }catch(e){if(e instanceof BodyError)throw e;throw new BodyError(400);}
  finally{reader.releaseLock();}
}
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const publicError=e=>{
  const m=e instanceof Error?e.message:'';
  if(m==='unauthenticated')return error(401,'unauthenticated',{'www-authenticate':'Bearer'});
  if(['forbidden','source-scope-forbidden'].includes(m))return error(403,'forbidden');
  if(m==='unknown-command')return error(400,'invalid-command');
  if(e instanceof TypeError||['unexpected-input','invalid-command-input'].includes(m))return error(400,'invalid-input');
  return error(500,'operation-failed');
};
export function createAdminHttpHandler({origin,service,allowRequest}={}){
  let url;try{url=new URL(origin);}catch{throw new TypeError('https-origin-required');}
  if(url.protocol!=='https:'||url.origin!==origin||typeof service?.execute!=='function'||typeof allowRequest!=='function')throw new TypeError('trusted-http-context-required');
  // clientKey must come from the trusted host, not a forwarded client header.
  return async function handle(request,{clientKey}={}){
    const target=new URL(request.url);
    if(target.origin!==origin||target.pathname!==ADMIN_PATH||target.search||target.hash)return error(404,'not-found');
    if(request.method!=='POST')return error(405,'method-not-allowed',{allow:'POST'});
    if(request.headers.get('origin')!==origin)return error(403,'forbidden');
    if(typeof clientKey!=='string'||!clientKey||clientKey.length>256)return error(503,'service-unavailable');
    try{if(await allowRequest(clientKey)!==true)return error(429,'rate-limited',{'retry-after':'60'});}catch{return error(503,'service-unavailable');}
    const auth=request.headers.get('authorization')??'';
    const token=/^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(auth)?.[1];
    if(!token)return error(401,'unauthenticated',{'www-authenticate':'Bearer'});
    if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))return error(415,'unsupported-media-type');
    if(request.headers.has('content-encoding')&&request.headers.get('content-encoding')!=='identity')return error(415,'unsupported-media-type');
    let payload;
    try{payload=await body(request);}catch(e){return error(e.status===413?413:400,e.status===413?'body-too-large':'invalid-json');}
    if(!plain(payload)||!Object.hasOwn(payload,'command')||Object.keys(payload).some(k=>!['command','input'].includes(k))||!commands.has(payload.command))return error(400,'invalid-command');
    try{return reply(200,{result:await service.execute({token,command:payload.command,input:payload.input??null})});}
    catch(e){return publicError(e);}
  };
}

// Single-process fixed-window guard. Multi-instance deployments need a shared
// limiter at the trusted gateway. Bounded map fails closed for new clients.
export function createLocalRateLimit({limit=60,windowMs=60000,maxClients=10000,clock=Date.now}={}){
  if(![limit,windowMs,maxClients].every(v=>Number.isSafeInteger(v)&&v>0)||typeof clock!=='function')throw new TypeError('invalid-rate-policy');
  const clients=new Map();let lastSweep=-Infinity,lastNow=-Infinity;
  return key=>{
    const now=clock();if(!Number.isSafeInteger(now)||now<lastNow)return false;lastNow=now;
    if(now-lastSweep>=windowMs){for(const [k,v] of clients)if(now>=v.until)clients.delete(k);lastSweep=now;}
    let entry=clients.get(key);
    if(!entry||now>=entry.until){if(!entry&&clients.size>=maxClients)return false;entry={count:0,until:now+windowMs};clients.set(key,entry);}
    if(entry.count>=limit)return false;entry.count++;return true;
  };
}
