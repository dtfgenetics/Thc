import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec=promisify(execFile);
const repo=fileURLToPath(new URL('../../',import.meta.url));

async function fixture({bad=false}={}){
  const dir=await mkdtemp(path.join(tmpdir(),'dtf-discovery-'));
  const server=createServer((request,response)=>{
    const route=new URL(request.url,'http://localhost').pathname;
    const origin='http://127.0.0.1:'+server.address().port;
    const html=body=>{response.setHeader('content-type','text/html');response.end('<html><main><h1>Fixture page</h1>'+body+'</main></html>');};
    if(route==='/sitemap.xml'){
      response.setHeader('content-type','application/xml');
      response.end('<urlset><url><loc>'+origin+'/</loc></url><url><loc>'+origin+'/one</loc></url><url><loc>'+origin+'/two</loc></url>'+(bad?'<url><loc>'+origin+'/missing</loc></url>':'')+'</urlset>');return;
    }
    if(route==='/sitemap_index.xml'){response.statusCode=404;response.end('not found');return;}
    if(route==='/'){html('<a href="/one">one</a><a href="/two">two</a>'+(bad?'<a href="/missing">missing</a><a href="/download">download</a>':''));return;}
    if(route==='/one'||route==='/two'){html('A useful fixture document.');return;}
    if(route==='/download'){response.setHeader('content-type','application/json');response.end('{}');return;}
    response.statusCode=404;response.end('not found');
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const env={...process.env,WEB_QA_BASE_URL:'http://127.0.0.1:'+server.address().port,WEB_QA_ROUTE_FILE:path.join(dir,'routes.json'),WEB_QA_ARTIFACT_DIR:dir,WEB_QA_ENFORCE:'0',WEB_QA_REQUIRE_COMPLETE:'0'};
  return {env,dir,async close(){server.close();await once(server,'close');await rm(dir,{recursive:true,force:true});}};
}
async function discover(f,max){
  await exec(process.execPath,['scripts/discover-public-routes.mjs'],{cwd:repo,env:{...f.env,WEB_QA_MAX_ROUTES:String(max)}});
  return JSON.parse(await readFile(f.env.WEB_QA_ROUTE_FILE,'utf8'));
}
test('bounded discovery explicitly reports omitted routes, not whole-site completion',async t=>{
  const f=await fixture();t.after(()=>f.close());
  const manifest=await discover(f,2);
  assert.equal(manifest.count,2);
  assert.equal(manifest.coverage.attempted,2);
  assert.equal(manifest.coverage.omittedCount,1);
  assert.match(manifest.coverage.omitted[0],/\/two$/);
  assert.equal(manifest.coverage.exhausted,false);
});
test('unreachable and non-HTML candidate routes remain visible in evidence',async t=>{
  const f=await fixture({bad:true});t.after(()=>f.close());
  const manifest=await discover(f,10);
  assert.equal(manifest.count,3);
  assert.equal(manifest.coverage.attempted,5);
  assert.equal(manifest.coverage.failedRoutes.length,1);
  assert.equal(manifest.coverage.failedRoutes[0].status,404);
  assert.match(manifest.coverage.failedRoutes[0].url,/\/missing$/);
  assert.match(manifest.coverage.nonHtmlRoutes[0].url,/\/download$/);
  assert.equal(manifest.coverage.exhausted,false);
  await assert.rejects(exec(process.execPath,['scripts/check-public-route-health.mjs'],{cwd:repo,env:{...f.env,WEB_QA_REQUIRE_COMPLETE:'1'}}));
  const health=JSON.parse(await readFile(path.join(f.dir,'route-health.json'),'utf8'));
  assert.equal(health.requireCompleteDiscovery,true);
  assert.equal(health.coverageGatePassed,false);
  assert.equal(health.discoveryFailureCount,1);
  assert.equal(health.discoveryCoverage.failedRoutes[0].status,404);
});
test('one optional missing sitemap root does not invalidate exhausted reachable graph',async t=>{
  const f=await fixture();t.after(()=>f.close());
  const manifest=await discover(f,10);
  assert.equal(manifest.count,3);
  assert.equal(manifest.coverage.exhausted,true);
  assert.equal(manifest.coverage.rootSitemapAvailable,true);
  assert.equal(manifest.coverage.sitemapFailures[0].status,404);
  assert.match(manifest.coverage.scope,/not rendered or interactive/);
});
test('invalid budget fails explicitly',async t=>{
  const f=await fixture();t.after(()=>f.close());
  await assert.rejects(discover(f,0),/WEB_QA_MAX_ROUTES must be a positive integer/);
});
