import test from 'node:test';
import assert from 'node:assert/strict';
import {publishVerifiedPage,wordpressPageMatches} from '../lib/wordpress-verified-page.mjs';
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
