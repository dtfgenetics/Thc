import {test} from 'node:test';import assert from 'node:assert/strict';import {RetryExecutor,RetryableError,UncertainOutcomeError} from '../dist/retry-executor.js';
const policy={maxAttempts:3,baseDelayMs:0,maxDelayMs:10,maxElapsedMs:500,attemptTimeoutMs:20,operationSafety:'remote-write'};
const make=(over={})=>new RetryExecutor({policy:{...policy,...over}});
test('ceiling',()=>assert.throws(()=>make({maxAttempts:4})));
test('success',async()=>assert.equal((await make().execute(async()=>42)).value,42));
test('three attempts',async()=>assert.equal((await make().execute(async()=>{throw new RetryableError()})).attempts,3));
test('ordinary error stops',async()=>assert.equal((await make().execute(async()=>{throw Error()})).attempts,1));
test('uncertainty stops',async()=>assert.equal((await make().execute(async()=>{throw new UncertainOutcomeError()})).reason,'uncertain-outcome'));
test('hung write bounded',async()=>assert.equal((await make().execute(()=>new Promise(()=>{}))).reason,'uncertain-outcome'));
test('hung read bounded',async()=>assert.equal((await make({operationSafety:'read-only'}).execute(()=>new Promise(()=>{}))).reason,'timeout'));
test('preabort',async()=>{const c=new AbortController();c.abort();assert.equal((await make().execute(async()=>assert.fail(),c.signal)).attempts,0)});
test('policy mutation',async()=>{const p={...policy};const e=new RetryExecutor({policy:p});p.maxAttempts=99;assert.equal((await e.execute(async()=>{throw new RetryableError()})).attempts,3)});


test('both retry subpaths resolve directly to the browser-safe module',async()=>{
 const a=await import('@dtfgenetics/publishing-integrity/retry');
 const b=await import('@dtfgenetics/publishing-integrity/retry-executor');
 const direct=await import('../dist/retry-executor.js');
 if(a.RetryExecutor!==direct.RetryExecutor||b.RetryExecutor!==direct.RetryExecutor)throw Error('retry exports resolve incorrectly');
});
