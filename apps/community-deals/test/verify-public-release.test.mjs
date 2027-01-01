import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPublicRelease,PUBLIC_ASSETS} from '../src/publication/verify-public-release.mjs';
const route='https://example.org/deals/',now='2026-12-17T12:00:00.000Z';
const snapshot={schemaVersion:1,generatedAt:'2026-12-17T10:00:00.000Z',offers:[]};
const expected=new Map(PUBLIC_ASSETS.map(n=>[n,Buffer.from(n==='offers.json'?JSON.stringify(snapshot):'fixture '+n)]));
const types={'index.html':'text/html; charset=utf-8','deals.css':'text/css','deals.mjs':'application/javascript','categories.mjs':'text/javascript','offers.json':'application/json'};
function setup(override){
  const calls=[];
  const fetcher=async(url,options)=>{
    const n=url.pathname.split('/').at(-1)||'index.html';
    calls.push({url,options,n});
    const custom=override?.(n,url);
    return custom??new Response(expected.get(n),{status:200,headers:{'content-type':types[n]}});
  };
  return {calls,run:(opts={})=>verifyPublicRelease({route,expected,fetcher,now,nonce:'test',...opts})};
}
test('all five assets checked at ordinary and cache-busted routes',async()=>{
  const x=setup(),r=await x.run();assert.equal(r.assetChecks.length,10);assert.equal(r.offers,0);
  assert.equal(x.calls.filter(c=>c.url.searchParams.get('release-check')==='test').length,5);
  assert.ok(x.calls.every(c=>c.options.redirect==='manual'));
});
test('redirect and missing asset fail verification',async()=>{
  for(const status of [302,404])await assert.rejects(setup(n=>n==='index.html'?new Response('',{status}):null).run(),/unexpected-status/);
});
test('HTML fallback masquerading as JavaScript rejected',async()=>{
  await assert.rejects(setup(n=>n==='deals.mjs'?new Response('<html>',{headers:{'content-type':'text/html'}}):null).run(),/unexpected-content-type/);
});
test('outdated content or oversized response rejected',async()=>{
  for(const body of ['x','x'.repeat(1000)])await assert.rejects(setup(n=>n==='index.html'?new Response(body,{headers:{'content-type':'text/html'}}):null).run(),/asset-(hash|size)-mismatch/);
});
test('ordinary route passing cannot hide stale cache-busted asset',async()=>{
  await assert.rejects(setup((n,url)=>n==='offers.json'&&url.search?new Response('{}',{headers:{'content-type':'application/json'}}):null).run(),/asset-hash-mismatch/);
});
test('invalid expected snapshot, path and missing expected assets fail before fetch',async()=>{
  const x=setup();
  await assert.rejects(x.run({route:'https://example.org/admin/'}),/invalid-public-route/);
  await assert.rejects(x.run({expected:new Map()}),/invalid-expected-assets/);
  const bad=new Map(expected);bad.set('offers.json',Buffer.from(JSON.stringify({...snapshot,privateData:'fixture'})));
  await assert.rejects(x.run({expected:bad}),/noncanonical-public-snapshot/);assert.equal(x.calls.length,0);
});
