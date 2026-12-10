import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importUrl, verifyAsset } from './verify-atlas-runtime-live.mjs';

const base='https://example.test/';
const parent='atlas/anatomy-explorer/index.html';
const target='atlas/anatomy-explorer/cell-explorer.mjs';
const url=base+target+'?v=3';

test('resolves actual relative and absolute browser import URLs without cache busting',()=>{
  assert.equal(importUrl('<script src="./cell-explorer.mjs?v=3">',parent,target,base),url);
  assert.equal(importUrl('import("/atlas/anatomy-explorer/cell-explorer.mjs?v=3")',parent,target,base),url);
});
test('rejects missing, wrong-origin and ambiguous imports',()=>{
  for(const source of ['','import("https://elsewhere.test/'+target+'?v=3")','"./cell-explorer.mjs?v=2" "./cell-explorer.mjs?v=3"']){
    assert.throws(()=>importUrl(source,parent,target,base),/Expected exactly one/);
  }
});
test('accepts exact bytes at the original versioned URL',async()=>{
  const bytes=Buffer.from('export const fixture=1;');
  await verifyAsset(url,bytes,async(actual,options)=>{
    assert.equal(actual,url);
    assert.equal(options.redirect,'manual');
    return new Response(bytes,{headers:{'content-type':'text/javascript; charset=utf-8'}});
  });
});
test('rejects redirect, missing file, HTML fallback and stale JavaScript',async()=>{
  const expected=Buffer.from('export const fixture=1;');
  for(const [response,reason] of [
    [new Response(null,{status:302,headers:{location:'/atlas/'}}),/HTTP 200/],
    [new Response('missing',{status:404}),/HTTP 200/],
    [new Response('<html>fallback</html>',{headers:{'content-type':'text/html'}}),/unexpected JavaScript MIME/],
    [new Response('export const fixture=0;',{headers:{'content-type':'application/javascript'}}),/deployed bytes differ/]
  ])await assert.rejects(verifyAsset(url,expected,async()=>response),reason);
});
