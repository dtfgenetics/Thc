import test from 'node:test';
import assert from 'node:assert/strict';
import {firstPartyAssets} from '../lib/route-health-assets.mjs';
const base='https://dtfseeds.com';
const route=base+'/learn/';
test('detects fallback and responsive image assets without external URLs',()=>{
  const html='<picture><source srcset="/img/small.webp 1x, /img/large.webp 2x"><img src="/img/fallback.jpg" srcset="/img/mobile.jpg 400w, /img/desktop.jpg 900w"></picture><script src="/app.js"></script>';
  assert.deepEqual(new Set(firstPartyAssets(html,route,base)),new Set([
    base+'/img/small.webp',base+'/img/large.webp',base+'/img/fallback.jpg',
    base+'/img/mobile.jpg',base+'/img/desktop.jpg',base+'/app.js'
  ]));
});
test('supports image preloads, lazy candidates, query strings and safe filtering',()=>{
  const html='<link rel="preload" as="image" href="/a.jpg" imagesrcset="/b.jpg?rev=1 1x, /c.jpg 2x"><img data-src="/lazy.jpg" data-srcset="/lazy2.jpg 2x" srcset="data:image/png;base64,abc 1x, https://outside.example/x.jpg 2x">';
  const assets=firstPartyAssets(html,route,base);
  for(const pathname of ['/a.jpg','/b.jpg?rev=1','/c.jpg','/lazy.jpg','/lazy2.jpg']) assert.ok(assets.includes(base+pathname),pathname);
  assert.ok(assets.every(url=>url.startsWith(base+'/')));
  assert.ok(assets.every(url=>!url.includes('base64')));
});
test('attribute matching distinguishes src and srcset and rejects foreign assets',()=>{
  const html='<img srcset="/only-responsive.webp 1x, /retina.webp 2x"><source src="https://outside.example/elsewhere.webp"><link rel="canonical" href="/not-an-asset/">';
  assert.deepEqual(new Set(firstPartyAssets(html,route,base)),new Set([base+'/only-responsive.webp',base+'/retina.webp']));
});

test('comments and non-rendered blocks do not invent network assets',()=>{
  const html=[
    '<!-- <img src="/missing-comment.png"> -->',
    '<script>const example = \'<img src="/missing-script.png">\';</script>',
    '<style>/* <img src="/missing-style.png"> */</style>',
    '<template><img src="/missing-template.png"></template>',
    '<img src="/real.webp">',
    '<script src="/real-runtime.js">const example = \'<img src="/missing-external-script.png">\';</script>'
  ].join('');
  assert.deepEqual(new Set(firstPartyAssets(html,route,base)),
    new Set([base+'/real.webp',base+'/real-runtime.js']));
});

test('includes encoded, unquoted and media asset attributes without matching text inside other attributes',()=>{
  const html='<img alt="example src=\'/false.png\' >" src=/one.jpg><video poster="/poster.webp" src="/movie.mp4"><track src="/captions.vtt"></video><audio src="/sound.mp3"></audio><input type=image src=/button.png><input type=text src=/not-active.png><img src="/two.jpg?a=1&amp;b=2"><img src="/encoded&#x2e;png"><link rel=stylesheet href=/main.css>';
  assert.deepEqual(new Set(firstPartyAssets(html,route,base)),new Set([
    '/one.jpg','/poster.webp','/movie.mp4','/captions.vtt','/sound.mp3','/button.png','/two.jpg?a=1&b=2','/encoded.png','/main.css'
  ].map(path=>base+path)));
});
test('srcset handles URL commas, data URLs and descriptor-free candidates',()=>{
  const html='<img srcset="/image?a=1,2 1x, data:image/svg+xml,%3Csvg%3E,%3C/svg%3E 2x, /next.webp, /last.webp 3x">';
  assert.deepEqual(firstPartyAssets(html,route,base),[base+'/image?a=1,2',base+'/next.webp',base+'/last.webp']);
});
test('extractor returns every unique recognized asset even after the former silent 100-asset limit',()=>{
  const html=Array.from({length:105},(_,i)=>`<img src="/images/${i}.webp">`).join('')+'<img src="/images/0.webp">';
  const assets=firstPartyAssets(html,route,base);
  assert.equal(assets.length,105);
  assert.ok(assets.includes(base+'/images/104.webp'));
});

// Exercise the real audit, not just the extractor. The localhost HTTP fixture
// intentionally has navigation-origin findings; these assertions isolate asset coverage.
import {createServer} from 'node:http';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const exec=promisify(execFile);
test('audit reports omitted assets, deduplicates shared checked assets and retains routine request budget',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'dtf-asset-audit-'));
  const requests=[];
  const server=createServer((req,res)=>{
    if (req.url==='/one' || req.url==='/two') {
      res.setHeader('content-type','text/html');
      const images=req.url==='/one'?['a','b','c','d']:['c','e'];
      res.end('<html><main><h1>Useful page content for fixture</h1>'+images.map(id=>`<img src="/${id}.png">`).join('')+'</main></html>');
      return;
    }
    requests.push(req.url);
    res.setHeader('content-type','image/png');res.end();
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.close();await once(server,'close');await rm(dir,{recursive:true,force:true});});
  const origin='http://127.0.0.1:'+server.address().port;
  const manifest=path.join(dir,'routes.json');
  await writeFile(manifest,JSON.stringify({routes:[origin+'/one',origin+'/two']}));
  const env={...process.env,WEB_QA_BASE_URL:origin,WEB_QA_ROUTE_FILE:manifest,WEB_QA_ARTIFACT_DIR:dir,WEB_QA_ENFORCE:'0',WEB_QA_REQUIRE_COMPLETE:'0',WEB_QA_MAX_ASSETS_PER_ROUTE:'2'};
  await exec(process.execPath,['scripts/check-public-route-health.mjs'],{env});
  const report=JSON.parse(await readFile(path.join(dir,'route-health.json'),'utf8'));
  assert.equal(report.discoveredAssetCount,5);assert.equal(report.uniqueAssetCount,4);
  assert.equal(report.assetCoverageComplete,false);assert.equal(report.assetOmittedCount,1);
  assert.deepEqual(report.results[0].omittedAssets,[origin+'/d.png']);
  assert.match(report.results[0].findings.join(' '),/asset coverage: 1/);
  assert.deepEqual(new Set(requests),new Set(['/a.png','/b.png','/c.png','/e.png']));
  requests.length=0;
  await exec(process.execPath,['scripts/check-public-route-health.mjs'],{env:{...env,WEB_QA_MAX_ASSETS_PER_ROUTE:'10'}});
  const complete=JSON.parse(await readFile(path.join(dir,'route-health.json'),'utf8'));
  assert.equal(complete.assetCoverageComplete,true);assert.equal(complete.assetOmittedCount,0);
  assert.equal(complete.uniqueAssetCount,5);assert.equal(requests.length,5);
  await assert.rejects(exec(process.execPath,['scripts/check-public-route-health.mjs'],{env:{...env,WEB_QA_MAX_ASSETS_PER_ROUTE:'0'}}),/must be a positive integer/);
});
