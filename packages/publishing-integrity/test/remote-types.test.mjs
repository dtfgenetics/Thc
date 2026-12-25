import test from 'node:test';import assert from 'node:assert/strict';import {PublishingGuard,DefaultContentVerifier,VerifiedRemoteReader} from '../dist/index.js';
const guard=new PublishingGuard();const bytes=new TextEncoder().encode('abc');const hash=await guard.hash(bytes);const verifier=(get,ms=100)=>new DefaultContentVerifier({get},guard,ms);
test('verified bytes',async()=>assert.deepEqual(await verifier(async()=>({ok:true,content:bytes})).verify('/a',hash,3),{ok:true,actualHash:hash,actualSize:3}));
test('reported hash cannot forge verification',async()=>assert.equal((await verifier(async()=>({ok:true,content:new Uint8Array(3),hash})).verify('/a',hash,3)).reason,'hash-mismatch'));
test('zero bytes',async()=>assert.equal((await verifier(async()=>({ok:true,content:new Uint8Array()})).verify('/a',await guard.hash(''),0)).ok,true));
test('size mismatch',async()=>assert.equal((await verifier(async()=>({ok:true,content:bytes})).verify('/a',hash,4)).reason,'size-mismatch'));
test('malformed content',async()=>assert.equal((await verifier(async()=>({ok:true,content:'abc'})).verify('/a',hash,3)).uncertain,true));
test('not found',async()=>assert.equal((await verifier(async()=>({ok:false,notFound:true,error:Error('not found')})).verify('/a',hash,3)).reason,'not-found'));
test('hung read bounded',async()=>assert.equal((await verifier(()=>new Promise(()=>{}),10).verify('/a',hash,3)).uncertain,true));
test('pre-aborted read never starts',async()=>{const c=new AbortController();c.abort();let called=false;const r=await verifier(async()=>{called=true;}).verify('/a',hash,3,c.signal);assert.equal(r.uncertain,true);assert.equal(called,false);});
test('invalid digest rejected',async()=>assert.equal((await verifier(()=>{throw Error('unexpected');}).verify('/a','bad',3)).reason,'invalid-input'));


test('verifiers reject oversized authoritative responses with explicit evidence',async()=>{
 const transport={get:async()=>({ok:true,content:bytes,metadata:{}})};
 const reader=new VerifiedRemoteReader(transport,100,2);
 await assert.rejects(reader.read('/a'),e=>e.cause instanceof RangeError&&/size limit/.test(e.cause.message));
 const noHash={hash:async()=>assert.fail('oversized response must not be hashed')};
 assert.deepEqual(await new DefaultContentVerifier(transport,noHash,100,2).verify('/a',hash,3),{ok:false,reason:'response-too-large',uncertain:true});
 assert.equal((await new VerifiedRemoteReader(transport,100,3).read('/a')).size,3);
 assert.throws(()=>new VerifiedRemoteReader(transport,100,-1),RangeError);
 assert.throws(()=>new DefaultContentVerifier(transport,guard,100,Infinity),RangeError);
});
