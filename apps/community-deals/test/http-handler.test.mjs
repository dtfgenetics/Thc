import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminHttpHandler,createLocalRateLimit,ADMIN_PATH,MAX_BODY_BYTES} from '../src/admin/http-handler.mjs';
const origin='https://admin.example.org',token='x'.repeat(43);
const endpoint=origin+ADMIN_PATH;
function setup(execute=async input=>input,allowRequest=()=>true){
  const calls=[];
  const handle=createAdminHttpHandler({origin,service:{execute:async input=>{calls.push(input);return execute(input);}},allowRequest});
  const request=(opts={})=>{
    const {url=endpoint,method='POST',headers={},payload={command:'queue'},raw,clientKey='trusted-client'}=opts;
    const h=new Headers({'origin':origin,'authorization':'Bearer '+token,'content-type':'application/json',...headers});
    return handle(new Request(url,{method,headers:h,...(['GET','HEAD'].includes(method)?{}:{body:raw??JSON.stringify(payload)})}),{clientKey});
  };
  return {request,calls};
}
test('same-origin request forwards only session token and command',async()=>{
  const {request,calls}=setup(async()=>[{id:'fictional'}]);const response=await request();
  assert.equal(response.status,200);assert.deepEqual(await response.json(),{result:[{id:'fictional'}]});
  assert.deepEqual(calls,[{token,command:'queue',input:null}]);
  assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('access-control-allow-origin'),null);
});
test('reject wrong route, origin, method and query strings',async()=>{
  const {request,calls}=setup();
  for(const [opts,status] of [[{url:origin+'/other'},404],[{url:endpoint+'?token=x'},404],[{url:'https://other.example.org'+ADMIN_PATH},404],[{method:'GET'},405],[{headers:{origin:'https://other.example.org'}},403],[{headers:{origin:'null'}},403]])assert.equal((await request(opts)).status,status);
  assert.equal(calls.length,0);
});
test('bearer required; cookies cannot authenticate',async()=>{
  const {request,calls}=setup();const response=await request({headers:{authorization:'',cookie:'token='+token}});
  assert.equal(response.status,401);assert.equal(response.headers.get('www-authenticate'),'Bearer');assert.equal(calls.length,0);
});
test('reject spoofed roles, publisher commands and invalid payloads',async()=>{
  const {request,calls}=setup();
  for(const payload of [{command:'queue',roles:['admin']},{command:'stage'},{command:'constructor'},null,[],{command:'audit',actor:'fake'}])assert.equal((await request({payload})).status,400);
  assert.equal(calls.length,0);
});
test('reject malformed JSON and unsupported content encoding',async()=>{
  const {request,calls}=setup();
  assert.equal((await request({raw:'{broken'})).status,400);
  assert.equal((await request({headers:{'content-type':'text/plain'}})).status,415);
  assert.equal((await request({headers:{'content-encoding':'gzip'}})).status,415);
  assert.equal(calls.length,0);
});
test('reject oversized declared and streamed bodies',async()=>{
  const {request,calls}=setup();
  assert.equal((await request({headers:{'content-length':String(MAX_BODY_BYTES+1)}})).status,413);
  assert.equal((await request({raw:'x'.repeat(MAX_BODY_BYTES+1)})).status,413);
  assert.equal((await request({headers:{'content-length':'1'}})).status,400);
  assert.equal(calls.length,0);
});
test('deny missing trusted client key and fail closed on limiter error',async()=>{
  const a=setup(),b=setup(async()=>null,()=>{throw Error('private error');});
  assert.equal((await a.request({clientKey:''})).status,503);assert.equal((await b.request()).status,503);
  assert.equal(a.calls.length+b.calls.length,0);
});
test('rate limit response and bounded local policy',async()=>{
  let now=1000;const limit=createLocalRateLimit({limit:2,windowMs:100,maxClients:1,clock:()=>now});
  const {request,calls}=setup(async()=>null,limit);
  assert.equal((await request()).status,200);assert.equal((await request()).status,200);
  const denied=await request();assert.equal(denied.status,429);assert.ok(denied.headers.has('retry-after'));
  assert.equal((await request({clientKey:'second'})).status,429);now+=100;
  assert.equal((await request({clientKey:'second'})).status,200);assert.equal(calls.length,3);
});
test('redact database errors and permission failures',async()=>{
  for(const [message,status,code] of [['unauthenticated',401,'unauthenticated'],['forbidden',403,'forbidden'],['source-scope-forbidden',403,'forbidden'],['/private/path/db.sqlite',500,'operation-failed']]){
    const {request}=setup(async()=>{throw Error(message);});const response=await request();assert.equal(response.status,status);assert.deepEqual(await response.json(),{error:code});
  }
});
test('require trusted HTTPS composition',()=>{
  assert.throws(()=>createAdminHttpHandler({origin:'http://localhost',service:{execute(){}},allowRequest:()=>true}));
  assert.throws(()=>createAdminHttpHandler({origin,service:{execute(){}}}));
});
