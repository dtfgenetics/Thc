import test from 'node:test';
import assert from 'node:assert/strict';
import { DefaultContentVerifier, TransportProtocolError } from '../src/content-verifier.mjs';
const hello = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
const empty = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const verifier = result => new DefaultContentVerifier({async get(){return result;}});
test('known SHA-256 answers including empty bytes', async () => {
  for (const [content,hash] of [[Buffer.from('hello'),hello],[Buffer.alloc(0),empty]]) {
    assert.deepEqual(await verifier({ok:true,content}).verify('/a',hash,content.length),{ok:true,actualHash:hash,actualSize:content.length});
  }
});
test('forged remote hash cannot override independent hashing', async () => {
  const result = await verifier({ok:true,content:Buffer.from('world'),hash:hello}).verify('/a',hello,5);
  assert.equal(result.reason,'hash-mismatch');
});
test('correct hash with wrong expected size fails', async () => {
  assert.equal((await verifier({ok:true,content:Buffer.from('hello')}).verify('/a',hello,6)).reason,'size-mismatch');
});
test('invalid expectations never initiate GET', async () => {
  let calls=0;
  const v=new DefaultContentVerifier({async get(){calls++;}});
  for(const size of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) await assert.rejects(v.verify('/a',hello,size),TypeError);
  await assert.rejects(v.verify('/a','abc',5),TypeError);
  await assert.rejects(v.verify('relative',hello,5),TypeError);
  assert.equal(calls,0);
});
test('malformed responses and shared memory are rejected', async () => {
  for(const value of [null,{}, {ok:true,content:'hello'}, {ok:false,error:'x',notFound:'yes'}, {ok:true,content:new Uint8Array(new SharedArrayBuffer(5))}]) {
    await assert.rejects(verifier(value).verify('/a',hello,5),TransportProtocolError);
  }
});
test('missing and uncertain network failures remain distinct', async () => {
  assert.deepEqual(await verifier({ok:false,error:'missing',notFound:true}).verify('/a',hello,5),{ok:false,reason:'not-found'});
  assert.deepEqual(await verifier({ok:false,error:'network'}).verify('/a',hello,5),{ok:false,reason:'get-error',uncertain:true});
  const v=new DefaultContentVerifier({async get(){throw new Error('network');}});
  assert.deepEqual(await v.verify('/a',hello,5),{ok:false,reason:'get-error',uncertain:true});
});
test('pre-aborted signal prevents GET', async () => {
  const controller=new AbortController();
  controller.abort();
  let calls=0;
  const v=new DefaultContentVerifier({async get(){calls++;}});
  await assert.rejects(v.verify('/a',hello,5,controller.signal),{name:'AbortError'});
  assert.equal(calls,0);
});
test('cancellation during GET prevents verification success', async () => {
  const controller=new AbortController();
  const v=new DefaultContentVerifier({async get(route,signal){
    assert.equal(signal,controller.signal);
    controller.abort();
    return {ok:true,content:Buffer.from('hello')};
  }});
  await assert.rejects(v.verify('/a',hello,5,controller.signal),{name:'AbortError'});
});
