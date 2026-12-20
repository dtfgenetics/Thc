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
  assert.equal(m.getStats().cachedAssets,1);assert.equal(m.getStats().cachedBytes,2);assert.equal(m.getStats().pending,0);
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
  const first=m.loadBytes('a');await tick();m.cancelAll();m.clear();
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
  const batch=m.preload(['a','b','c']);await tick();m.cancelAll();m.clear();
  assert.deepEqual((await batch).map(x=>x.error),['cancelled','cancelled','cancelled']);assert.equal(calls,1);
  const active=m.loadBytes('a');await tick();m.dispose();m.dispose();
  assert.deepEqual(await active,{ok:false,error:'disposed'});
  assert.deepEqual(await m.loadBytes('b'),{ok:false,error:'disposed'});
  gate.resolve(response());await tick();assert.equal(m.getStats().cachedAssets,0);assert.equal(m.getStats().pending,0);assert.equal(m.getStats().disposed,true);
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

test('typed loaders decode independently from shared raw bytes and support named cache access', async()=>{
  let calls=0;
  const m=make(async()=>{calls++;return new Response('{"value":42}',{headers:{'content-type':'application/json'}})});
  const [json,text,bytes,blob]=await Promise.all(['json','text','audio','blob'].map(kind=>m.load({key:kind,kind,url:'a'})));
  assert.equal(calls,1);assert.deepEqual(json,{value:42});assert.equal(text,'{"value":42}');
  assert.ok(bytes instanceof ArrayBuffer);assert.ok(blob instanceof Blob);
  json.value=7;new Uint8Array(bytes)[0]=0;
  assert.deepEqual(m.get('json'),{value:42});assert.equal(new TextDecoder().decode(m.get('audio')),text);
  assert.equal(m.has('blob'),true);assert.equal(m.unload('blob'),true);assert.equal(m.has('blob'),false);
  assert.equal(m.getStats().totalSucceeded,4);
});
test('same key with changed URL uses latest invocation, older completion cannot overwrite',async()=>{
  const gate=defer();const m=make(async url=>url.endsWith('/old')?gate.promise:new Response('new'));
  const old=m.load({key:'k',kind:'text',url:'old'});await tick();
  assert.equal(await m.load({key:'k',kind:'text',url:'new'}),'new');
  gate.resolve(new Response('old'));assert.equal(await old,'old');assert.equal(m.get('k'),'new');
});
test('typed cancellation is independent, pre-aborted load never requests, and lone abort retires download',async()=>{
  const gate=defer();let calls=0;let signal;
  const m=make(async(_url,init)=>{calls++;signal=init.signal;return gate.promise});
  const aborted=new AbortController();aborted.abort();
  await assert.rejects(m.load({key:'pre',kind:'text',url:'a'},aborted.signal),e=>e.code==='abort');
  assert.equal(calls,0);
  const one=new AbortController(),two=new AbortController();
  const a=m.load({key:'one',kind:'text',url:'a'},one.signal);
  const b=m.load({key:'two',kind:'text',url:'a'},two.signal);
  await tick();one.abort();await assert.rejects(a,e=>e.code==='abort');
  assert.equal(signal.aborted,false);assert.equal(calls,1);
  two.abort();await assert.rejects(b,e=>e.code==='abort');assert.equal(signal.aborted,true);
  assert.equal(m.getStats().totalCancelled,3);gate.resolve(new Response('late'));await tick();
  assert.equal(m.getStats().cachedAssets,0);
});
test('typed retry only transient and bounded; invalid JSON is terminal',async()=>{
  let calls=0;const m=make(async()=>{calls++;return calls===1?new Response(null,{status:503}):new Response('{"ok":true}')},{retryBackoffMs:0});
  assert.deepEqual(await m.load({key:'a',kind:'json',url:'a'}),{ok:true});assert.equal(calls,2);
  let fatal=0;const n=make(async()=>{fatal++;return new Response(null,{status:404})},{retryBackoffMs:0});
  await assert.rejects(n.load({key:'a',kind:'json',url:'a'}),e=>e.code==='http'&&!e.retriable);assert.equal(fatal,1);
  const bad=make(async()=>new Response('not JSON'));
  await assert.rejects(bad.load({key:'a',kind:'json',url:'a'}),e=>e.code==='decode');
  assert.equal(bad.has('a'),false);
});
test('global cancellation during retry delay cannot resurrect request',async()=>{
  let calls=0;const m=make(async()=>{calls++;return new Response(null,{status:503})},{retryBackoffMs:500});
  const a=m.load({key:'a',kind:'text',url:'a'});await tick();m.cancelAll();
  await assert.rejects(a,e=>e.code==='abort');assert.equal(calls,1);assert.equal(m.getStats().pending,0);
});
test('manifest progress accounts for every outcome; required failure drains queue, optional failure does not',async()=>{
  const m=make(async url=>url.endsWith('/bad')?new Response(null,{status:404}):new Response('ok'),{concurrency:1});
  const specs=[{key:'a',kind:'text',url:'a'},{key:'b',kind:'text',url:'bad',optional:true},{key:'c',kind:'text',url:'bad'},{key:'d',kind:'text',url:'d'}];
  const events=[];const result=await m.loadManifest(specs,{onProgress:p=>{events.push(p);assert.equal(p.loaded+p.failed+p.cancelled+p.inFlight+p.queued,p.total);}});
  assert.equal(result.loaded.size,1);assert.equal(result.failed.length,3);assert.equal(result.cancelled,true);
  assert.deepEqual([events.at(-1).loaded,events.at(-1).failed,events.at(-1).cancelled],[1,2,1]);
  const continued=await m.loadManifest(specs,{continueOnError:true,onProgress:()=>{throw Error('observer')}});
  assert.equal(continued.loaded.size,2);assert.equal(continued.failed.length,2);assert.equal(continued.cancelled,false);
});
test('manifest workers respect concurrency, duplicate keys fail instead of overwrite',async()=>{
  let active=0,max=0;const m=make(async()=>{active++;max=Math.max(max,active);await tick();active--;return new Response('x')},{concurrency:2});
  const specs=Array.from({length:6},(_,i)=>({key:'k'+i,kind:'text',url:'a'+i}));
  const result=await m.loadManifest(specs);assert.equal(result.loaded.size,6);assert.equal(max,2);
  const duplicate=await m.loadManifest([specs[0],specs[0]],{continueOnError:true});assert.equal(duplicate.loaded.size,1);assert.equal(duplicate.failed[0].code,'invalid-key');
});
test('image decode receives bounded object URL, is disposed by caller, and rejects excessive dimensions',async()=>{
  let imageUrl;const m=make(async()=>response(),{environment:{loadImage:async url=>{imageUrl=url;return {width:64,height:64}}}});
  const image=await m.load({key:'image',kind:'image',url:'a'});
  assert.equal(image.width,64);assert.match(imageUrl,/^blob:/);
  await assert.rejects(fetch(imageUrl));assert.equal(m.has('image'),false);
  const n=make(async()=>response(),{maxImagePixels:100,environment:{loadImage:async()=>({width:20,height:20})}});
  await assert.rejects(n.load({key:'img',kind:'image',url:'a'}),e=>e.code==='too-large');
});
test('clear only evicts; cancellation or dispose also aborts active manifest',async()=>{
  const gate=defer();const m=make(async()=>gate.promise);
  const load=m.load({key:'a',kind:'text',url:'a'});await tick();m.clear();
  gate.resolve(new Response('yes'));assert.equal(await load,'yes');assert.equal(m.get('a'),'yes');
  const events=[];const n=make(async()=>new Promise(()=>{}),{concurrency:1});
  const batch=n.loadManifest([{key:'x',kind:'text',url:'x'},{key:'y',kind:'text',url:'y'}],{onProgress:p=>events.push(p)});
  await tick();n.dispose();const result=await batch;assert.equal(result.cancelled,true);assert.equal(events.at(-1).cancelled,2);
});
test('manifest progress observer can cancel before a fetch starts',async()=>{
  let calls=0;
  const m=make(async()=>{calls++;return new Response('unexpected')},{concurrency:1});
  const specs=[{key:'a',kind:'text',url:'a'},{key:'b',kind:'text',url:'b'}];
  const r=await m.loadManifest(specs,{onProgress:p=>{if(p.status==='loading')m.cancelAll()}});
  assert.equal(calls,0);assert.equal(r.cancelled,true);assert.equal(r.failed.length,2);
});
test('transient network and 429 retries, exhaustion and retry-zero behavior',async()=>{
  let attempts=0;
  const m=make(async()=>{attempts++;if(attempts===1)throw Error('network');if(attempts===2)return new Response(null,{status:429});return new Response('ok')},{retryBackoffMs:0});
  assert.equal(await m.load({key:'a',kind:'text',url:'a',retries:2}),'ok');assert.equal(attempts,3);
  let fail=0;const n=make(async()=>{fail++;throw Error('network')},{retryBackoffMs:0});
  await assert.rejects(n.load({key:'a',kind:'text',url:'a',retries:2}),e=>e.code==='network'&&e.retriable);assert.equal(fail,3);
  await assert.rejects(n.load({key:'b',kind:'text',url:'b',retries:0}),e=>e.code==='network');assert.equal(fail,4);
});
test('typed timeout zero permits delayed success, finite timeout reports timeout',async()=>{
  const m=make(async()=>{await new Promise(r=>setTimeout(r,15));return new Response('ok')},{retryBackoffMs:0});
  assert.equal(await m.load({key:'a',kind:'text',url:'a',timeoutMs:0}),'ok');
  await assert.rejects(m.load({key:'b',kind:'text',url:'b',timeoutMs:2,retries:0}),e=>e.code==='timeout'&&e.retriable);
});
test('empty and pre-aborted manifest counts, disposal, and injected clock',async()=>{
  let clock=1000,calls=0;const m=make(async()=>{calls++;clock+=42;return new Response('ok')},{environment:{now:()=>clock}});
  const events=[];const empty=await m.loadManifest([],{onProgress:p=>events.push(p)});
  assert.equal(empty.durationMs,0);assert.equal(events.length,1);assert.equal(empty.cancelled,false);
  const specs=[{key:'a',kind:'text',url:'a'}];const c=new AbortController();c.abort();
  const pre=await m.loadManifest(specs,{signal:c.signal});assert.equal(pre.cancelled,true);assert.equal(pre.failed.length,1);assert.equal(calls,0);
  const result=await m.loadManifest(specs);assert.equal(result.durationMs,42);assert.equal(calls,1);
  m.dispose();assert.equal((await m.loadManifest(specs)).cancelled,true);await assert.rejects(m.load(specs[0]),e=>e.code==='disposed');
  assert.equal(calls,1);
});
test('cache-disabled typed calls, hits/misses, and counters accurately account for caller outcomes',async()=>{
  let calls=0;const fetch=async url=>{calls++;return url.endsWith('/bad')?new Response(null,{status:404}):new Response('{"ok":true}')};
  const m=make(fetch);
  const spec={key:'a',kind:'json',url:'a'};
  assert.equal(m.getStats().totalRequests,0);await m.load(spec);await m.load(spec);
  await assert.rejects(m.load({key:'bad',kind:'json',url:'bad'}));
  const s=m.getStats();assert.equal(s.totalRequests,3);assert.equal(s.totalSucceeded,2);assert.equal(s.totalFailed,1);
  assert.equal(s.cacheHits,1);assert.equal(s.cacheMisses,2);
  const no=make(fetch,{cache:false});await no.load(spec);await no.load(spec);assert.equal(no.has('a'),false);assert.equal(no.getStats().cachedAssets,0);
});
test('invalid kind, inaccessible image decoder, and injected decoder failure are structured errors',async()=>{
  const m=make(async()=>response());
  await assert.rejects(m.load({key:'x',kind:'weird',url:'a'}),e=>e.code==='unsupported-kind');
  if(typeof Image==='undefined')await assert.rejects(m.load({key:'x',kind:'image',url:'a'}),e=>e.code==='unsupported');
  const n=make(async()=>response(),{environment:{loadImage:async()=>{throw Error('decoder failure')}}});
  await assert.rejects(n.load({key:'img',kind:'image',url:'a'}),e=>e.code==='decode');
});
