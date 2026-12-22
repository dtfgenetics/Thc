import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readEncyclopediaLessonIdentity,buildPublicRouteInventory,loadPublicRouteInventory,reconcilePublicRouteInventory} from '../lib/public-route-inventory.mjs';

const exec=promisify(execFile);
const site='https://dtfseeds.com';
const inputs={
  nav:{schemaVersion:2,site,
    primaryNavigation:[{route:'/'},{route:'/shop/'}],
    utilityNavigation:[{kind:'action'},{route:'/my-account/'}],
    footerNavigation:[{route:'/contact/'}],
    homeQuickActions:[{route:'/atlas/'}],
    learn:{route:'/learn/',sections:[{route:'/learn/encyclopedia/'}]},
    courses:{route:'/courses/',sections:[{route:'/learn/learning-hub/'}]},
    diagnostic:{route:'/tools/',tools:[{route:'/atlas/',public:true}]},
    tools:[{route:'/atlas/',public:true},{route:'/not-public/',public:false}],
    games:[{route:'/games/one/',public:true},{public:false}]},
  encyclopedia:{schemaVersion:1,topics:[{slug:'topic',publishedCount:1},{slug:'future',publishedCount:0}],
    lessons:[{id:'THC-ENC-001',route:'/learn/encyclopedia/one/',topicSlug:'topic',status:'published'},{route:'/learn/encyclopedia/two/',topicSlug:'future',status:'draft'}]},
  search:{schemaVersion:2,documents:[
    {route:'/atlas',status:'',type:'Atlas'},
    {route:'/learn/encyclopedia/one/',status:'',type:'Encyclopedia'},
    {route:'/learn/encyclopedia/two/',status:'',type:'Encyclopedia'},
    {route:'/learn/extra/',status:'public-academic',type:'Courses'},
    {route:'/not-public/',status:'',type:'Tool'},
    {route:'/preview/',status:'private',type:'Courses'}]},
  deployment:{schemaVersion:1,site,apps:[{route:'/games/one/',status:'ready-to-package'},{route:'/hidden/',status:'release-candidate'}]}
};
const make=()=>buildPublicRouteInventory(structuredClone(inputs));
test('builds unique expected paths from advertised sources, not draft/private/store/package-only routes',()=>{
  const inventory=make(), routes=inventory.expected.map(e=>e.route);
  assert.equal(routes.filter(r=>r==='/atlas').length,1);
  for (const r of ['/learn/encyclopedia/one','/learn/encyclopedia/topic','/learn/extra','/games/one','/learn/search']) assert.ok(routes.includes(r),r);
  for (const r of ['/shop','/my-account','/not-public','/learn/encyclopedia/two','/learn/encyclopedia/future','/hidden','/preview']) assert.ok(!routes.includes(r),r);
  assert.deepEqual(inventory.deploymentOnly,[{route:'/hidden',status:'release-candidate'}]);
  assert.equal(inventory.publishedLessonCount,1);
  assert.equal(inventory.publishedTopicCount,1);
});
test('fails closed on malformed or inconsistent source inventory',()=>{
  const i=structuredClone(inputs);i.encyclopedia.topics[0].publishedCount=2;
  assert.throws(()=>buildPublicRouteInventory(i),/count mismatch/);
  const j=structuredClone(inputs);j.nav.primaryNavigation[0].route='https://example.org/';
  assert.throws(()=>buildPublicRouteInventory(j),/Invalid inventory route/);
  const k=structuredClone(inputs);k.search.documents=[];
  assert.throws(()=>buildPublicRouteInventory(k),/empty inventory source/);
});
test('requires same page identity, response success and empty health findings; does not imply interaction verification',()=>{
  const inventory=make();
  const passed={route:site+'/atlas/',finalUrl:site+'/atlas',status:200,findings:[]};
  const health={results:[passed,{route:site+'/contact',finalUrl:site+'/',status:200,findings:[]},{route:site+'/courses',finalUrl:site+'/courses',status:200,findings:['broken asset']}],
    discoveryCoverage:{failedRoutes:[{url:site+'/learn/extra',status:404}]}};
  const report=reconcilePublicRouteInventory(inventory,health);
  assert.equal(report.counts.httpPassed,1);
  assert.equal(report.counts.httpFailed,3);
  assert.equal(report.counts.notChecked,inventory.expected.length-4);
  assert.equal(report.counts.renderedVerified,0);
  assert.equal(report.expectedHttpCoveragePassed,false);
  assert.ok(report.expected.every(e=>e.renderedInteractionStatus==='not-verified'));
  const rows=inventory.expected.map(({route,lessonId})=>({route:site+route,finalUrl:site+route,status:200,findings:[],lessonIdentity:lessonId??null}));
  assert.equal(reconcilePublicRouteInventory(inventory,{results:rows}).expectedHttpCoveragePassed,true);
  assert.equal(reconcilePublicRouteInventory(inventory,null).expectedHttpCoveragePassed,false);
});
test('checked-in public source inventory includes every current published lesson and topic',async()=>{
  const inventory=await loadPublicRouteInventory();
  assert.ok(inventory.publishedLessonCount>0&&inventory.publishedTopicCount>0);
  assert.equal(inventory.expected.filter(x=>x.sources.includes('encyclopedia:published lesson')).length,inventory.publishedLessonCount);
  assert.equal(inventory.expected.filter(x=>x.sources.includes('encyclopedia:published topic')).length,inventory.publishedTopicCount);
  assert.ok(inventory.expected.length>inventory.publishedLessonCount+inventory.publishedTopicCount);
});
test('strict reconciliation rejects missing/stale evidence and writes actionable report',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'dtf-inventory-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const env={...process.env,WEB_QA_BASE_URL:site,WEB_QA_ARTIFACT_DIR:dir,WEB_QA_ROUTE_FILE:path.join(dir,'routes.json'),WEB_QA_REQUIRE_COMPLETE:'1'};
  const inventory=await loadPublicRouteInventory();
  const rows=inventory.expected.map(({route,lessonId})=>({route:site+route,finalUrl:site+route,status:200,findings:[],lessonIdentity:lessonId??null}));
  const run=()=>exec(process.execPath,['scripts/reconcile-public-route-inventory.mjs'],{cwd:new URL('../../',import.meta.url),env});
  await writeFile(env.WEB_QA_ROUTE_FILE,JSON.stringify({baseUrl:site,generatedAt:'2026-01-01T00:00:01Z',routes:rows.map(r=>r.route)}));
  const healthFile=path.join(dir,'route-health.json');
  await writeFile(healthFile,JSON.stringify({generatedAt:'2026-01-01T00:00:00Z',results:rows}));
  await assert.rejects(run());
  const report=JSON.parse(await readFile(path.join(dir,'public-route-inventory.json'),'utf8'));
  assert.equal(report.counts.notChecked,rows.length);
  await writeFile(healthFile,JSON.stringify({generatedAt:'2026-01-01T00:00:02Z',results:rows}));
  await run();
  const passed=JSON.parse(await readFile(path.join(dir,'public-route-inventory.json'),'utf8'));
  assert.equal(passed.expectedHttpCoveragePassed,true);
  assert.equal(passed.counts.renderedVerified,0);
});

test('requires server-rendered encyclopedia lesson identity even for clean same-path HTTP 200',()=>{
  const inventory=make();
  const entry=inventory.expected.find(x=>x.route==='/learn/encyclopedia/one');
  assert.equal(entry.lessonId,'THC-ENC-001');
  for(const [html,expected] of [
    ['<h1>Generic site fallback</h1>', 'missing'],
    [`<script>const k='<main data-thc-encyclopedia-id="THC-ENC-001">'</script>`, 'missing'],
    [`<main title='data-thc-encyclopedia-id="THC-ENC-001"'>Wrong page</main>`, 'missing'],
    ['<main data-thc-encyclopedia-id="THC-ENC-002"></main>', 'mismatch'],
    ['<main data-thc-encyclopedia-id="THC-ENC-001"></main>', 'matched'],
    ['<main data-thc-encyclopedia-id="THC-ENC-001"></main><main data-thc-encyclopedia-id="THC-ENC-002"></main>', 'missing'],
  ]){
    const url=site+entry.route;
    const result={route:url,finalUrl:url,status:200,findings:[],lessonIdentity:readEncyclopediaLessonIdentity(html)};
    const actual=reconcilePublicRouteInventory(inventory,{results:[result]}).expected.find(x=>x.route===entry.route);
    assert.equal(actual.lessonIdentityStatus,expected,html);
    assert.equal(actual.httpStatus,expected==='matched'?'passed':'failed',html);
  }
});
