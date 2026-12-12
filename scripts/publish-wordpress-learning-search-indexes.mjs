import fs from 'node:fs';
import process from 'node:process';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

const root='/wp-json/dtf-learning/v1';
function contentOf(payload){
  if(!payload||typeof payload!=='object'||Array.isArray(payload))return payload;
  const {generated,generatedAt,...content}=payload;
  return content;
}
function equivalent(a,b){return isDeepStrictEqual(contentOf(a),contentOf(b));}
function validate(kind,data){
  if(kind==='search'){
    if(!Array.isArray(data?.documents)||data.documents.length<20)throw new Error('Incomplete canonical search index');
  }else if(Number(data?.schemaVersion)<2||!Array.isArray(data?.lessons)||data.lessons.length<420||!Array.isArray(data?.topics)||data.topics.length<21){
    throw new Error('Incomplete canonical encyclopedia index');
  }
}
async function publishIndexes(request,desired){
  for(const kind of ['search','encyclopedia'])validate(kind,desired[kind]);
  const healthBefore=await request(root+'/health');
  if(!healthBefore?.ok)throw new Error('DTF Learning Search runtime health endpoint is unavailable.');
  // Inspect both indexes before any mutation; a failed read is not a reason to overwrite.
  const current={};
  for(const kind of ['search','encyclopedia']){
    current[kind]=await request(root+'/index/'+kind,{allowMissing:true});
  }
  const report={};
  for(const kind of ['search','encyclopedia']){
    const path=root+'/index/'+kind;
    const changed=!equivalent(current[kind],desired[kind]);
    if(changed){
      const result=await request(path,{method:'POST',body:JSON.stringify(desired[kind])});
      if(result?.ok!==true||result.kind!==kind)throw new Error('Index write was not acknowledged: '+kind);
    }
    // Compare the actual saved payload, not just the reported document count.
    const verified=changed?await request(path):current[kind];
    if(!equivalent(verified,desired[kind]))throw new Error('Stored learning index differs from canonical source: '+kind);
    report[kind]={changed,writePerformed:changed,verified:true};
  }
  const health=await request(root+'/health');
  if(!health?.ok||!health.searchReady||!health.encyclopediaReady||Number(health.searchDocuments)!==desired.search.documents.length||Number(health.encyclopediaLessons)!==desired.encyclopedia.lessons.length)throw new Error('Published search index health or counts do not match canonical source');
  return {ok:true,...report,health};
}

async function selfTest(){
  const desired={search:{schemaVersion:3,generated:'new',documents:Array.from({length:20},(_,i)=>({id:i,title:'Lesson '+i}))},encyclopedia:{schemaVersion:2,generatedAt:'new',lessons:Array.from({length:420},(_,i)=>({id:i})),topics:Array.from({length:21},(_,i)=>({id:i}))}};
  const stored=structuredClone(desired);stored.search.generated='old';stored.encyclopedia.generatedAt='old';
  const writes=[];
  const request=async(path,opts={})=>{
    if(path.endsWith('/health'))return {ok:true,searchReady:true,encyclopediaReady:true,searchDocuments:20,encyclopediaLessons:420};
    const kind=path.split('/').at(-1);
    if(opts.method==='POST'){writes.push(kind);stored[kind]=JSON.parse(opts.body);return {ok:true,kind};}
    return structuredClone(stored[kind]);
  };
  let report=await publishIndexes(request,desired);
  assert.equal(writes.length,0);assert.equal(report.search.writePerformed,false);
  stored.search.documents[0].title='Outdated';
  report=await publishIndexes(request,desired);
  assert.deepEqual(writes,['search']);assert.equal(report.search.verified,true);assert.equal(report.encyclopedia.writePerformed,false);
  stored.search.documents[0].title='Outdated again';
  await assert.rejects(()=>publishIndexes(async(path,opts)=>opts?.method==='POST'?{ok:true,kind:'search'}:request(path,opts),desired),/Stored learning index differs/);
  const before=writes.length;
  await assert.rejects(()=>publishIndexes(async(path,opts)=>path.endsWith('/encyclopedia')?Promise.reject(new Error('read failed')):request(path,opts),desired),/read failed/);
  assert.equal(writes.length,before);
  console.log('Learning index publishing fixtures passed: timestamp-only change, single changed index, stored verification and failed-read safety.');
}
if(process.argv.includes('--self-test')){await selfTest();process.exit(0);}

const site=(process.env.WP_SITE_URL||'https://dtfseeds.com').replace(/\/$/,'');
const user=process.env.WP_API_USERNAME||'';
const pass=process.env.WP_API_PASSWORD||'';
if(!user||!pass)throw new Error('WP_API_USERNAME and WP_API_PASSWORD are required');
const auth='Basic '+Buffer.from(user+':'+pass).toString('base64');
const headers={Authorization:auth,Accept:'application/json','Content-Type':'application/json','User-Agent':'DTF-Learning-Search-Index-Publisher/1.1'};
const desired={
  search:JSON.parse(fs.readFileSync('site/public-route-patch/learn/search/search-index.json','utf8')),
  encyclopedia:JSON.parse(fs.readFileSync('site/public-route-patch/learn/encyclopedia/encyclopedia-index.json','utf8'))
};
async function request(path,{allowMissing=false,...options}={}){
  const method=options.method||'GET';
  const url=new URL(site+path);
  if(method==='GET')url.searchParams.set('dtf_index_verify',Date.now().toString());
  const r=await fetch(url,{...options,headers:{...headers,...(method==='GET'?{'Cache-Control':'no-cache, no-store, max-age=0'}:{}),...(options.headers||{})},redirect:'error',signal:AbortSignal.timeout(60000)});
  const body=await r.json();
  if(allowMissing&&r.status===404&&body?.code==='dtf_learning_search_missing_index')return null;
  if(!r.ok)throw new Error(method+' '+path+' failed (HTTP '+r.status+')');
  return body;
}
console.log(JSON.stringify(await publishIndexes(request,desired),null,2));
