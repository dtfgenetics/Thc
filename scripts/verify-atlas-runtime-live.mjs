import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Verify the browser's actual import URLs, including their existing cache versions.
// Do not append a cache-buster: that could conceal a stale asset visitors receive.
const links = [
  ['atlas/index.html','atlas/atlas-3d-bootstrap.js'],
  ['atlas/atlas-3d-bootstrap.js','atlas/atlas-3d-v4.js'],
  ['atlas/atlas-3d-bootstrap.js','atlas/atlas-performance-governor.js'],
  ['atlas/atlas-3d-v4.js','atlas/atlas-leaf-geometry.mjs'],
  ['atlas/anatomy-explorer/index.html','atlas/anatomy-explorer/leaf-inspector.mjs'],
  ['atlas/anatomy-explorer/index.html','atlas/anatomy-explorer/leaf-section-viewer.mjs'],
  ['atlas/anatomy-explorer/index.html','atlas/anatomy-explorer/cell-explorer.mjs'],
  ['atlas/anatomy-explorer/leaf-section-viewer.mjs','atlas/anatomy-explorer/atlas-tap-tracker.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/atlas-tap-tracker.mjs'],
  ['atlas/anatomy-explorer/leaf-section-viewer.mjs','atlas/anatomy-explorer/leaf-regions.mjs'],
  ['atlas/anatomy-explorer/leaf-section-viewer.mjs','atlas/anatomy-explorer/leaf-section-geometry.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/cell-surface.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/cell-parts.mjs'],
  ['atlas/anatomy-explorer/cell-explorer.mjs','atlas/anatomy-explorer/vendor/cellbook/material-policy.mjs']
];
export function importUrl(source,parent,target,base){
  const parentUrl=new URL(parent,base);
  const expected=new URL(target,base);
  const matches=new Set();
  for(const match of source.matchAll(/["']([^"'\s]+\.(?:mjs|js)(?:\?[^"'\s]*)?)["']/g)){
    const url=new URL(match[1],parentUrl);
    if(url.origin===expected.origin && url.pathname===expected.pathname && !url.hash)matches.add(url.href);
  }
  if(matches.size!==1)throw Error(`Expected exactly one import URL for ${target} in ${parent}; found ${matches.size}`);
  return [...matches][0];
}
// WHATWG MIME Sniffing Standard: JavaScript MIME type essence match.
// Legacy aliases are browser-compatible; text/javascript remains preferred.
const jsMimeTypes=new Set([
  'application/ecmascript','application/javascript','application/x-ecmascript','application/x-javascript',
  'text/ecmascript','text/javascript','text/javascript1.0','text/javascript1.1','text/javascript1.2',
  'text/javascript1.3','text/javascript1.4','text/javascript1.5','text/jscript','text/livescript',
  'text/x-ecmascript','text/x-javascript'
]);
export async function verifyAsset(url,expected,fetcher=fetch){
  const response=await fetcher(url,{redirect:'manual',headers:{'Cache-Control':'no-cache',Accept:'text/javascript, application/javascript'},signal:AbortSignal.timeout(20000)});
  if(response.status!==200)throw Error(`${url}: expected HTTP 200, got ${response.status}`);
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!jsMimeTypes.has(mime))throw Error(`${url}: unexpected JavaScript MIME ${mime}`);
  if(!Buffer.from(await response.arrayBuffer()).equals(expected))throw Error(`${url}: deployed bytes differ from source`);
}
export async function verifyAtlas({base='https://dtfseeds.com/',root='site/public-route-patch',fetcher=fetch}={}){
  base=new URL('/',base).href;
  const read=path=>readFileSync(resolve(root,path));
  const urls=new Map();
  const pages=new Map();
  for(const [parent,target] of links){
    const source=read(parent).toString('utf8');
    const url=importUrl(source,parent,target,base);
    urls.set(url,target);
    if(parent.endsWith('/index.html')){
      const page=new URL(parent.replace(/index\.html$/,''),base);
      if(!pages.has(page.href)){
        const response=await fetcher(page.href,{redirect:'manual',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(20000)});
        if(response.status!==200 || !(response.headers.get('content-type')||'').toLowerCase().includes('text/html'))throw Error(`${page}: invalid page response`);
        pages.set(page.href,await response.text());
      }
      const actual=importUrl(pages.get(page.href),parent,target,base);
      if(actual!==url)throw Error(`${page}: stale import URL ${actual}`);
    }
  }
  const failures=[];
  for(const [url,target] of urls){
    try{
      await verifyAsset(url,read(target),fetcher);
      console.log('PASS',url);
    }catch(error){
      failures.push(error.message);
      console.error('FAIL',error.message);
    }
  }
  if(failures.length)throw Error(`${failures.length} of ${urls.size} Atlas runtime URLs failed verification`);
  console.log(`Verified ${urls.size} exact Atlas runtime URLs.`);
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  await verifyAtlas({base:process.env.DTF_SITE_URL||'https://dtfseeds.com/',root:process.env.DTF_ATLAS_SOURCE_ROOT||'site/public-route-patch'});
}
