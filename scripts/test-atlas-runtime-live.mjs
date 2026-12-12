import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { importUrl, verifyAsset, readPackagedAtlas, verifyAtlasContract } from './verify-atlas-runtime-live.mjs';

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

test('accepts browser-standard legacy JavaScript MIME including actual Hostinger response',async()=>{
  const bytes=Buffer.from('export const fixture=1;');
  for(const type of ['application/x-javascript','application/x-ecmascript','text/x-javascript','text/x-ecmascript','text/javascript1.0','text/javascript1.1','text/javascript1.2','text/javascript1.3','text/javascript1.4','text/javascript1.5','text/jscript','text/livescript','application/javascript','text/javascript','application/ecmascript','text/ecmascript']){
    await verifyAsset(url,bytes,async()=>new Response(bytes,{headers:{'content-type':type+'; charset=UTF-8'}}));
  }
});
test('legacy aliases never bypass byte verification and generic binary is rejected',async()=>{
  const bytes=Buffer.from('export const fixture=1;');
  await assert.rejects(verifyAsset(url,bytes,async()=>new Response('export const fixture=0;',{headers:{'content-type':'application/x-javascript'}})),/deployed bytes differ/);
  for(const type of ['application/octet-stream','text/plain','application/json','application/x-javascript-malicious']){
    await assert.rejects(verifyAsset(url,bytes,async()=>new Response(bytes,{headers:{'content-type':type}})),/unexpected JavaScript MIME/);
  }
});

const atlasPrefix='atlas/';
const fixtureBase='https://fixture.test/';
const rendererPath='atlas/atlas-3d-v4.js';
const helperPath='atlas/atlas-flower-geometry.mjs';
function fixtureEntries(version, {importHelper=false, includeHelper=false}={}) {
  const sources={
    'atlas/.htaccess':'AddType application/javascript .js .mjs\n',
    'atlas/index.html':'<script src="/atlas/atlas-3d-bootstrap.js?v='+version+'"></script>',
    'atlas/atlas-3d-bootstrap.js':'import("/atlas/atlas-3d-v4.js?v='+version+'"); import("/atlas/atlas-performance-governor.js");',
    [rendererPath]:"export const PLANT_ATLAS_V4_VERSION = '"+version+"'; import './atlas-leaf-geometry.mjs?v=1';"+(importHelper?" import './atlas-flower-geometry.mjs?v=1';":""),
    'atlas/atlas-performance-governor.js':'export const fixture=1;',
    'atlas/atlas-leaf-geometry.mjs':'export const fixture=1;',
    'atlas/anatomy-explorer/index.html':'<script src="leaf-inspector.mjs?v=2"></script><script src="leaf-section-viewer.mjs?v=3"></script><script src="cell-explorer.mjs?v=3"></script>',
    'atlas/anatomy-explorer/leaf-inspector.mjs':'export const fixture=1;',
    'atlas/anatomy-explorer/leaf-section-viewer.mjs':"import './atlas-tap-tracker.mjs?v=1'; import './leaf-regions.mjs'; import './leaf-section-geometry.mjs';",
    'atlas/anatomy-explorer/cell-explorer.mjs':"import './atlas-tap-tracker.mjs?v=1'; import './cell-surface.mjs'; import './cell-parts.mjs'; import './vendor/cellbook/material-policy.mjs';",
  };
  for(const file of ['atlas-tap-tracker.mjs','leaf-regions.mjs','leaf-section-geometry.mjs','cell-surface.mjs','cell-parts.mjs','vendor/cellbook/material-policy.mjs']) sources[atlasPrefix+'anatomy-explorer/'+file]='export const fixture=1;';
  if(includeHelper) sources[helperPath]='export const bractFixture=1;';
  return Object.entries(sources);
}
function fixtureZip(entries) {
  return execFileSync('python3',['-I','-c', 'import io,json,sys,zipfile; b=io.BytesIO(); z=zipfile.ZipFile(b,"w"); [z.writestr(p,c) for p,c in json.load(sys.stdin)]; z.close(); sys.stdout.buffer.write(b.getvalue())'], {input:JSON.stringify(entries),stdio:['pipe','pipe','pipe'],maxBuffer:1024*1024});
}
test('old Atlas archive stays at 13 modules; versioned floral runtime requires the 14th',()=>{
  const previous=readPackagedAtlas(fixtureZip(fixtureEntries('4.2.2')),fixtureBase);
  assert.equal(previous.urls.size,13);
  const current=readPackagedAtlas(fixtureZip(fixtureEntries('4.2.3',{importHelper:true,includeHelper:true})),fixtureBase);
  assert.equal(current.urls.size,14);
  assert.equal(current.urls.get(fixtureBase+helperPath+'?v=1').toString(),'export const bractFixture=1;');
});
test('reject incomplete V4.2.3 archive, missing import, and duplicate floral entries before upload',()=>{
  assert.throws(()=>readPackagedAtlas(fixtureZip(fixtureEntries('4.2.3',{importHelper:true})),fixtureBase),/Missing Atlas runtime source/);
  assert.throws(()=>readPackagedAtlas(fixtureZip(fixtureEntries('4.2.3',{includeHelper:true})),fixtureBase),/Expected exactly one import URL/);
  const entries=fixtureEntries('4.2.3',{importHelper:true,includeHelper:true});
  assert.throws(()=>readPackagedAtlas(fixtureZip([...entries,[helperPath,'duplicate']]),fixtureBase),/Command failed/);
  assert.throws(()=>readPackagedAtlas(fixtureZip(fixtureEntries('4.2.2',{importHelper:true})),fixtureBase),/Missing Atlas runtime source/);
});
test('new floral helper must return exact JavaScript bytes at the original import URL',async()=>{
  const entries=fixtureEntries('4.2.3',{importHelper:true,includeHelper:true}), files=new Map(entries);
  const contract=readPackagedAtlas(fixtureZip(entries),fixtureBase);
  const fetcher=bad=>async url=>{
    const parsed=new URL(url);
    const path=parsed.pathname.slice(1)+(parsed.pathname.endsWith('/')?'index.html':'');
    const html=path.endsWith('.html');
    const floral=path===helperPath;
    return new Response(floral&&bad==='bytes'?'export const bractFixture=0;':files.get(path),{headers:{'content-type':html?'text/html':floral&&bad==='mime'?'text/plain':'application/javascript'}});
  };
  await verifyAtlasContract(contract,fetcher(null));
  for(const bad of ['bytes','mime'])await assert.rejects(verifyAtlasContract(contract,fetcher(bad)),/1 of 14 Atlas runtime URLs failed verification/);
});
