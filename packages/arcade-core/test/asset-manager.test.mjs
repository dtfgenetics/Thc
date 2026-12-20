import test from 'node:test';
import assert from 'node:assert/strict';
import {AssetManager} from '../dist/core/AssetManager.js';

const baseUrl='https://example.test/game/';
const response=(bytes=[1,2,3],options={})=>new Response(Uint8Array.from(bytes),options);
const make=(fetch,opts={})=>new AssetManager({baseUrl,fetch,...opts});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {resolve,promise}};
test('lazy same-origin loading, deduplication, content type and independent copies',async()=>{
  let calls=0;
  const gate=defer();
  const m=make(async(url,init)=>{
    calls++;assert.equal(url,baseUrl+'a.wav');assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'same-origin');
    await gate.promise;return response([1,2],{headers:{'content-type':'audio/wav'}});
  });
  assert.equal(calls,0);
  const a=m.loadBytes('a.wav#fragment'),b=m.loadBytes('./a.wav');
  await tick();assert.equal(calls,1);assert.equal(m.getStats().pending,1);
  gate.resolve();
  const [first,second]=await Promise.all([a,b]);
  assert.equal(first.ok,true);assert.equal(first.contentType,'audio/wav');
  new Uint8Array(first.bytes)[0]=9;
  assert.deepEqual([...new Uint8Array(second.bytes)],[1,2]);
  assert.deepEqual([...new Uint8Array((await m.loadBytes('a.wav')).bytes)],[1,2]);
  assert.deepEqual(m.getStats(),{cachedAssets:1,cachedBytes:2,pending:0,disposed:false});
});
test('rejects foreign origins, credentials, and non-http schemes without fetching',async()=>{
  let calls=0;const m=make(async()=>{calls++;return response()});
  for(const url of ['https://other.test/a','https://u:p@example.test/a','data:text/plain,hi','file:///a','javascript:alert(1)']){
    assert.deepEqual(await m.loadBytes(url),{ok:false,error:'invalid-url'});
  }
  assert.equal(calls,0);
  const allowed=make(async()=>response(),{allowedOrigins:['https://cdn.test']});
  assert.equal((await allowed.loadBytes('https://cdn.test/a')).ok,true);
});
test('HTTP errors and fetch failures are honest and retryable',async()=>{
  let calls=0;
  const m=make(async()=>{calls++;if(calls===1)return new Response('no',{status:404});if(calls===2)throw Error();return response()});
  assert.deepEqual(await m.loadBytes('a'),{ok:false,error:'http',status:404});
  assert.deepEqual(await m.loadBytes('a'),{ok:false,error:'network'});
  assert.equal((await m.loadBytes('a')).ok,true);assert.equal(calls,3);
});
test('rejects oversized declared length and cancels the body',async()=>{
  let cancelled=0;
  const m=make(async()=>new Response(new ReadableStream({cancel(){cancelled++}}),{headers:{'content-length':'100'}}),{maxAssetBytes:5});
  assert.deepEqual(await m.loadBytes('a'),{ok:false,error:'too-large'});
  assert.equal(cancelled,1);assert.equal(m.getStats().cachedBytes,0);
});
test('rejects oversized streamed data even with misleading length',async()=>{
  let cancelled=0;
  const m=make(async()=>new Response(new ReadableStream({
    start(c){c.enqueue(Uint8Array.of(1,2,3));c.enqueue(Uint8Array.of(4,5,6))},
    cancel(){cancelled++}
  }),{headers:{'content-length':'2'}}),{maxAssetBytes:5});
  assert.deepEqual(await m.loadBytes('a'),{ok:false,error:'too-large'});
  assert.equal(cancelled,1);
});
test('LRU byte and entry limits, including zero-byte entries',async()=>{
  let calls=0;
  const m=make(async url=>{calls++;return response(url.endsWith('/empty')?[]:[1,2])},{maxCacheBytes:4,maxCacheEntries:2});
  await m.loadBytes('a');await m.loadBytes('b');await m.loadBytes('a');await m.loadBytes('c');
  assert.equal(m.getStats().cachedBytes,4);assert.equal(calls,3);
  await m.loadBytes('b');assert.equal(calls,4);
  await m.loadBytes('empty');assert.equal(m.getStats().cachedAssets,2);
});
test('cache can be disabled; byte limit does not prevent valid larger-than-cache delivery',async()=>{
  let calls=0;const m=make(async()=>{calls++;return response()},{maxCacheBytes:2});
  assert.equal((await m.loadBytes('a')).ok,true);await m.loadBytes('a');assert.equal(calls,2);
  assert.equal(m.getStats().cachedAssets,0);
});
test('concurrency cap rejects distinct overload but accepts duplicate pending URLs',async()=>{
  const gate=defer();const m=make(async()=>{await gate.promise;return response()},{maxConcurrent:1});
  const a=m.loadBytes('a'),b=m.loadBytes('a');
  assert.deepEqual(await m.loadBytes('b'),{ok:false,error:'busy'});
  gate.resolve();assert.equal((await a).ok,true);assert.equal((await b).ok,true);
  assert.equal((await m.loadBytes('b')).ok,true);
});
test('timeout settles even if injected fetch ignores abort and stale completion cannot cache',async()=>{
  const gate=defer();let signal;
  const m=make(async(_url,init)=>{signal=init.signal;return gate.promise},{timeoutMs:10});
  assert.deepEqual(await m.loadBytes('a'),{ok:false,error:'timeout'});
  assert.equal(signal.aborted,true);assert.equal(m.getStats().pending,0);
  gate.resolve(response());await tick();assert.equal(m.getStats().cachedAssets,0);
});
test('clear cancels in-flight load and leaves subsequent retry independent',async()=>{
  const gate=defer();let calls=0;
  const m=make(async()=>++calls===1?gate.promise:response([7]));
  const first=m.loadBytes('a');await tick();m.clear();
  const next=m.loadBytes('a');
  assert.deepEqual(await first,{ok:false,error:'cancelled'});
  assert.deepEqual([...new Uint8Array((await next).bytes)],[7]);
  gate.resolve(response([8]));await tick();
  assert.deepEqual([...new Uint8Array((await m.loadBytes('a')).bytes)],[7]);
});
test('preload keeps order and reports failed assets without fabricating success',async()=>{
  const m=make(async url=>url.endsWith('/b')?new Response(null,{status:404}):response());
  const results=await m.preload(['a','b','c']);
  assert.deepEqual(results.map(x=>x.ok),[true,false,true]);
  assert.equal(m.getStats().cachedAssets,2);
});
test('clear cancels remainder of in-progress preload, dispose is terminal',async()=>{
  const gate=defer();let calls=0;const m=make(async()=>{calls++;return gate.promise});
  const batch=m.preload(['a','b','c']);await tick();m.clear();
  assert.deepEqual((await batch).map(x=>x.error),['cancelled','cancelled','cancelled']);assert.equal(calls,1);
  const active=m.loadBytes('a');await tick();m.dispose();m.dispose();
  assert.deepEqual(await active,{ok:false,error:'disposed'});
  assert.deepEqual(await m.loadBytes('b'),{ok:false,error:'disposed'});
  gate.resolve(response());await tick();assert.deepEqual(m.getStats(),{cachedAssets:0,cachedBytes:0,pending:0,disposed:true});
});
test('timeout cancels a stalled response stream',async()=>{
  let cancelled=0;
  const m=make(async()=>new Response(new ReadableStream({cancel(){cancelled++}})),{timeoutMs:10});
  assert.deepEqual(await m.loadBytes('a'),{ok:false,error:'timeout'});
  assert.equal(cancelled,1);assert.equal(m.getStats().cachedAssets,0);
});
test('per-instance caches and cancellation are isolated',async()=>{
  let calls=0;
  const fetch=async()=>{calls++;return response()};
  const a=make(fetch),b=make(fetch);
  await a.loadBytes('a');await b.loadBytes('a');
  assert.equal(calls,2);a.dispose();
  assert.equal((await b.loadBytes('a')).ok,true);
  assert.equal(calls,2);assert.equal(b.getStats().cachedAssets,1);
});
