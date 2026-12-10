import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {publishVerifiedPage,wordpressPageMatches,assessRecovery,restoreVerifiedPage} from '../lib/wordpress-verified-page.mjs';
const payload={"slug":"test-lesson","status":"publish","parent":7,"comment_status":"closed","title":"Title","content":"<p>Content</p>","excerpt":"Excerpt"};
const page={"id":42,"slug":"test-lesson","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"<p>Content</p>"},"excerpt":{"raw":"Excerpt"},"link":"https://example.invalid/test-lesson/"};
async function fixture(mode,existingId=42){
 let events=[],writes=0,reads=0,error=null,output;
 try{output=await publishVerifiedPage({payload,existingId,record:async(stage)=>{if(mode==="journal"&&stage==="prepared")throw Error("journal unavailable");events.push(stage)},write:async()=>{writes++;if(mode==="write")throw Error("ambiguous");return {id:mode==="wrong-id"?99:42}},read:async()=>{reads++;if(mode==="read")throw Error("read failed");return mode==="mismatch"?{...page,content:{raw:"different"}}:page}})}catch(e){error=e.message}
 return {events,writes,reads,error,output}
}
const cases=[["success",42,"prepared,acknowledged,verified",1,1,false],["success",null,"prepared,acknowledged,verified",1,1,false],["journal",42,"",0,0,true],["write",42,"prepared",1,0,true],["wrong-id",42,"prepared",1,0,true],["read",42,"prepared,acknowledged",1,1,true],["mismatch",42,"prepared,acknowledged",1,1,true]];
for(const [mode,id,events,writes,reads,fail] of cases){
  test(mode+' '+id,async()=>{const f=await fixture(mode,id);assert.equal(f.events.join(','),events);assert.equal(f.writes,writes);assert.equal(f.reads,reads);assert.equal(Boolean(f.error),fail);});
}
for(const field of ['slug','status','parent','comment_status','title','content','excerpt']){
  test('rejects missing '+field,()=>assert.equal(wordpressPageMatches({...page,[field]:null},payload,42),false));
}

const recoveryDesired='a'.repeat(64),recoveryOther='b'.repeat(64);
const recoveryPage={"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}};
const prepared={"schemaVersion":1,"stage":"prepared","slug":"thc-enc-001","parent":7,"pageId":42,"operation":"update","desiredSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceRevision":"abc"};
const ack={...prepared,stage:'acknowledged'},verified={...prepared,stage:'verified'};
const hashPayload=x=>x.content==='new'?recoveryDesired:recoveryOther;
const recoveryCases=[["applied",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}]}],["matches-pre-write",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"old"},"excerpt":{"raw":"Excerpt"}}],"snapshot":{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"old"},"excerpt":{"raw":"Excerpt"}}}],["diverged-or-normalized",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"old"},"excerpt":{"raw":"Excerpt"}}]}],["not-observed",{"candidates":[]}],["ambiguous-identity",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}},{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}]}],["identity-conflict",{"candidates":[{"id":43,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}]}],["identity-conflict",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":9,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}]}],["missing-raw-fields",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"rendered":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}]}],["applied",{"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}],"acknowledged":{"schemaVersion":1,"stage":"acknowledged","slug":"thc-enc-001","parent":7,"pageId":42,"operation":"update","desiredSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceRevision":"abc"},"verified":{"schemaVersion":1,"stage":"verified","slug":"thc-enc-001","parent":7,"pageId":42,"operation":"update","desiredSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceRevision":"abc"}}],["applied",{"prepared":{"schemaVersion":1,"stage":"prepared","slug":"thc-enc-001","parent":7,"pageId":null,"operation":"create","desiredSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceRevision":"abc"},"candidates":[{"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}}]}],["not-observed",{"prepared":{"schemaVersion":1,"stage":"prepared","slug":"thc-enc-001","parent":7,"pageId":null,"operation":"create","desiredSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sourceRevision":"abc"},"candidates":[]}]];
for(const [expected,overrides] of recoveryCases){test('recovery '+expected,()=>assert.equal(assessRecovery({prepared,hashPayload,...overrides}).status,expected));}
for(const overrides of [{verified},{acknowledged:{...ack,pageId:99}},{prepared:{...prepared,slug:'../escape'}},{prepared:{...prepared,desiredSha256:'bad'}},{candidates:null}]){test('reject malformed recovery evidence '+JSON.stringify(overrides),()=>assert.throws(()=>assessRecovery({prepared,hashPayload,candidates:[recoveryPage],...overrides})));}

function checkWriterGroup(source){
 const block=source.match(/^concurrency:\s*\n((?:[ \t]+[^\n]*\n?)*)/m)?.[1]??"";
 return /^\s*group:\s*dtfseeds-learning-runtime-production\s*$/m.test(block)&&/^\s*cancel-in-progress:\s*false\s*$/m.test(block);
}
const writerWorkflows=["deploy-thc-learning-centers.yml","wordpress-encyclopedia-production.yml","wordpress-encyclopedia-visuals-production.yml","wordpress-encyclopedia-copy-repair.yml","wordpress-encyclopedia-repair-production.yml"];
for(const name of writerWorkflows){test('shared production writer lane '+name,()=>assert.equal(checkWriterGroup(readFileSync(new URL('../../.github/workflows/'+name,import.meta.url),'utf8')),true));}

const rollbackCases=[["success","restored",1,"prepared,acknowledged,verified",false],["already","already-restored",0,"",false],["diverged",null,0,"",true],["bad-snapshot",null,0,"",true],["no-lock",null,0,"",true],["create",null,0,"",true],["ambiguous",null,1,"prepared",true],["mismatch",null,1,"prepared,acknowledged",true]];
const rollbackFixture = async mode => {
  const p={"id":42,"slug":"thc-enc-001","status":"publish","parent":7,"comment_status":"closed","title":{"raw":"Title"},"content":{"raw":"new"},"excerpt":{"raw":"Excerpt"}};
  const snapshot={...p,content:{raw:'old'}};
  const acknowledged={...prepared,stage:'acknowledged'},verified={...prepared,stage:'verified'};
  
 let current=mode==='already'?JSON.parse(JSON.stringify(snapshot)):mode==='diverged'?{...p,content:{raw:'third-party'}}:JSON.parse(JSON.stringify(p));
 let locked=false,writes=0,records=[],error=null,result;
 const withWriterLock=mode==='no-lock'?undefined:async fn=>{locked=true;try{return await fn()}finally{locked=false}};
 try{result=await restoreVerifiedPage({prepared:mode==='create'?{...prepared,operation:'create',pageId:null}:prepared,acknowledged,verified,snapshot:mode==='bad-snapshot'?{...snapshot,id:99}:snapshot,hashPayload,withWriterLock,read:async()=>{if(!locked)throw Error('read outside lock');return current},write:async(id,payload)=>{if(!locked)throw Error('write outside lock');writes++;if(mode==='ambiguous')throw Error('write response lost');if(mode!=='mismatch'){current={id,slug:payload.slug,parent:payload.parent,status:payload.status,comment_status:payload.comment_status,title:{raw:payload.title},content:{raw:payload.content},excerpt:{raw:payload.excerpt}};}return {id}},record:async(stage)=>records.push(stage)})}catch(e){error=e.message}
 return {status:result?.status??null,writes,records,error:!!error,locked};

};
for(const [mode,status,writes,records,error] of rollbackCases){test('rollback '+mode,async()=>{const v=await rollbackFixture(mode);assert.deepEqual(v,{status,writes,records:records?records.split(','):[],error,locked:false});});}

const canonical = {slug:'thc-enc-001',title:'Title',status:'publish',parent:7,
  content:'new',excerpt:'Excerpt',comment_status:'closed'};
const sha256 = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

for(const field of ['title','excerpt']){
  test('rejects markup-only raw '+field+' read-back without replaying the write',async()=>{
    const saved={...recoveryPage,[field]:{raw:'<strong>'+canonical[field]+'</strong>'}};
    assert.equal(wordpressPageMatches(saved,canonical,42),true,'legacy no-op remains unchanged');
    const journal={};
    let writes=0;
    await assert.rejects(publishVerifiedPage({payload:canonical,existingId:42,
      write:async()=>{writes++;return {id:42}},read:async()=>saved,
      record:async(stage,{pageId})=>{journal[stage]={...prepared,stage,pageId,desiredSha256:sha256(canonical)}}
    }),/read-back mismatch/);
    assert.equal(writes,1);
    assert.deepEqual(Object.keys(journal),['prepared','acknowledged']);
    assert.equal(assessRecovery({...journal,candidates:[saved],hashPayload:sha256}).status,'diverged-or-normalized');
  });
}

test('verified raw fields and recovery agree on the identical saved response',async()=>{
  const journal={};
  const saved=await publishVerifiedPage({payload:canonical,existingId:42,write:async()=>({id:42}),
    read:async()=>recoveryPage,record:async(stage,{pageId})=>{
      journal[stage]={...prepared,stage,pageId,desiredSha256:sha256(canonical)};
    }});
  assert.ok(journal.verified);
  assert.equal(assessRecovery({...journal,candidates:[saved],hashPayload:sha256}).status,'applied');
});
