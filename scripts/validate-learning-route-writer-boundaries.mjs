#!/usr/bin/env node
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const overlay=JSON.parse(fs.readFileSync('site/deployment/dtf420-static-overlay.json','utf8'));
const generic=fs.readFileSync('scripts/publish-wordpress-learning-center-pages.mjs','utf8');
const expansion=fs.readFileSync('scripts/publish-wordpress-learning-center-expansion-v1.mjs','utf8');
const encyclopediaPublisher=fs.readFileSync('scripts/publish-wordpress-encyclopedia-canonical-batch.mjs','utf8');
const topicOrganizer=fs.readFileSync('scripts/organize-wordpress-encyclopedia-topics.mjs','utf8');
const errors=[];

const rootWriterContracts = [
  ['scripts/update-wordpress-learn-learning-center.mjs','Learning Centers root guard','APPLY_LEARNING_CENTER_ROOT'],
  ['scripts/rebuild-wordpress-learn-visual-v4.mjs','retired standalone Learn V4 guard','APPLY_LEARN_V4'],
  ['scripts/publish-wordpress-learn-task-nav-v5.mjs','retired Task Nav V5 guard','APPLY_LEARN_TASK_NAV_V5'],
  ['scripts/ensure-learn-infographic-entry.mjs','retired Learn infographic injector guard',null]
];
for (const [writer,label,applyToken] of rootWriterContracts) {
  const source=fs.readFileSync(writer,'utf8');
  if (/method\s*:\s*['"]POST['"]/.test(source)) errors.push(`${label} regained a WordPress POST write path`);
  if (applyToken && new RegExp(`process\\.env\\.${applyToken}\\b`).test(source)) errors.push(`${label} regained active ${applyToken} runtime control`);
}

const workflowContracts = [
  ['.github/workflows/deploy-thc-learning-centers.yml','APPLY_LEARNING_CENTER_ROOT'],
  ['.github/workflows/wordpress-learn-visual-v4-production.yml','APPLY_LEARN_V4'],
  ['.github/workflows/wordpress-learn-task-nav-v5.yml','APPLY_LEARN_TASK_NAV_V5']
];
for (const [workflow,token] of workflowContracts) {
  const source=fs.readFileSync(workflow,'utf8');
  const activeAssignment=new RegExp(`^\\s*${token}:\\s*['"]?true['"]?\\s*$`,'m');
  if(activeAssignment.test(source)) errors.push(`${workflow} regained active standalone Learn-root apply assignment: ${token}`);
}

const slugs=(source)=>[...source.matchAll(/\{\s*slug:\s*'([^']+)'/g)].map(m=>m[1]);
const genericSlugs=new Set(slugs(generic));
const expansionSlugs=new Set(slugs(expansion));
const overlayLearn=new Set((overlay.routePrefixes||[])
  .filter(x=>x.startsWith('learn/'))
  .map(x=>x.slice('learn/'.length)));

for(const slug of genericSlugs){
  if(overlayLearn.has(slug)) errors.push(`duplicate public writer: /learn/${slug}/ is in generic WordPress publisher and Dtf420 overlay`);
}
for(const slug of expansionSlugs){
  if(!overlayLearn.has(slug)) errors.push(`expansion backing route /learn/${slug}/ is missing from its declared Dtf420 public overlay owner`);
}
if(overlayLearn.has('search')) errors.push('/learn/search/ must remain WordPress-owned and outside Dtf420 overlay');
if(!genericSlugs.has('search')) errors.push('/learn/search/ must remain in generic WordPress learning publisher');
if(!genericSlugs.has('encyclopedia')) errors.push('/learn/encyclopedia/ must remain in generic WordPress learning publisher');
if(/upsertPage\(\{slug:'encyclopedia'/.test(encyclopediaPublisher)) errors.push('canonical lesson publisher must not rewrite the searchable /learn/encyclopedia/ root');
if(/wp\(`\/pages\/\$\{encyclopedia\.id\}`/.test(topicOrganizer)) errors.push('topic organizer must not rewrite the searchable /learn/encyclopedia/ root');
if(!encyclopediaPublisher.includes("rootOwner:'learning-center-publisher'")) errors.push('encyclopedia lesson publisher must report Learning Center ownership of the root');
if(!topicOrganizer.includes("rootOwner:'learning-center-publisher'")) errors.push('topic organizer must report Learning Center ownership of the root');
if(!generic.includes('new Set([429, 502, 503, 504])')) errors.push('generic WordPress publisher must retry transient 429/502/503/504 responses');
if(!generic.includes('maxAttempts = Number(options.maxAttempts || 5)')) errors.push('generic WordPress publisher must keep bounded retry attempts');
if(!generic.includes("response.headers.get('retry-after')")) errors.push('generic WordPress publisher must honor Retry-After when present');
if(!generic.includes("const retrySafe = method === 'GET'")||!generic.includes("/^\\/wp-json\\/wp\\/v2\\/pages\\/\\d+$/")) errors.push('generic WordPress publisher retries must stay limited to idempotent requests');

const academy=(overlay.legacyCompatibilityRoutes||[]).find(x=>x.prefix==='learn/academy');
if(!academy) errors.push('/learn/academy/ must remain explicitly classified as legacy compatibility while staged');
if(genericSlugs.has('academy')) errors.push('generic WordPress learning publisher must not recreate legacy /learn/academy/');

// Keep runtime deployment, health and version checks aligned with canonical source.
const runtimeSource=fs.readFileSync('site/wordpress/mu-plugins/dtf-learning-search.php','utf8');
const runtimeVersion=runtimeSource.match(/const DTF_LEARNING_SEARCH_VERSION\s*=\s*'([0-9]+\.[0-9]+\.[0-9]+)'\s*;/)?.[1];
const pluginVersion=runtimeSource.match(/^\s*\*\s*Version:\s*(\S+)/m)?.[1];
if(!runtimeVersion||runtimeVersion!==pluginVersion) errors.push('Learning runtime constant and plugin header must agree');
for(const path of ['.github/workflows/deploy-thc-learning-centers.yml','.github/workflows/wordpress-encyclopedia-production.yml']){
  const source=fs.readFileSync(path,'utf8');
  if(!source.includes('h.version!==expected')||!source.includes('DTF_LEARNING_SEARCH_VERSION')) errors.push(path+' must verify canonical runtime version');
  if(!source.includes('cmp "site/wordpress/mu-plugins/dtf-learning-search/$asset" "$live" || return 1')) errors.push(path+' must fail on every runtime asset mismatch');
  if(!source.includes('group: dtfseeds-learning-runtime-production')) errors.push(path+' must share the education production concurrency group');
}
const bridge=fs.readFileSync('scripts/deploy-wordpress-learning-search-runtime-via-rest.mjs','utf8');
if(!bridge.includes('response.body?.version===runtimeVersion')||!bridge.includes("const runtimeVersion=pluginSource.match(")) errors.push('REST installer must validate the canonical runtime version');
if(!bridge.includes("'/ready'")||!bridge.includes("const maxAttempts=method==='GET'?attempts:1;")) errors.push('REST installer readiness must remain read-only and mutations must not replay');

// A failed finalization must not remove a valid serving runtime.
const rollback=bridge.slice(bridge.indexOf('$rollback = static function'),bridge.indexOf("register_rest_route($namespace, '/ready'"));
const finalize=bridge.slice(bridge.indexOf("register_rest_route($namespace, '/finalize'"),bridge.indexOf('async function cleanup'));
if(!rollback.includes("=== 'committed'")||!rollback.includes("hash_equals($original, (string)hash_file('sha256', $backup))")||!rollback.includes('!@rename($restore, $target)')) errors.push('REST rollback must protect committed files and verify the original backup before restoration');
if(rollback.indexOf('!@rename($restore, $target)')>rollback.indexOf('!@unlink($target)')) errors.push('REST rollback must restore safely before removing newly created files');
if(!finalize.includes("$state['phase'] = 'committed'")||finalize.indexOf("$state['phase'] = 'committed'")>finalize.indexOf('!@unlink($backup)')) errors.push('REST finalization must durably mark verified commit before removing backups');
if(!bridge.includes('!@copy($target, $backup)')||!bridge.includes('!add_option($state_key, $state')) errors.push('REST installer must retain serving file while preparing rollback and reject duplicate deployment state');
if(!bridge.includes("current_user_can('manage_options') &&")) errors.push('REST installer must retain administrator authorization');
 
// Exercise the actual transport without credentials or network access.
const requestSource=bridge.slice(bridge.indexOf('async function request('),bridge.indexOf('function pluginEndpoint('));
async function transportFixture(outcomes,method='GET'){
  const calls=[];
  const context={
    site:'https://example.invalid',auth:'Basic fixture',
    AbortSignal:{timeout:ms=>ms},sleep:async()=>{},
    fetch:async(url,options)=>{
      calls.push({url,options});
      const status=outcomes.shift();
      if(status===undefined)throw Error('Unexpected request');
      if(status==='network')throw Error('Network unavailable');
      return {ok:status>=200&&status<300,status,text:async()=>JSON.stringify({ok:status===200})};
    }
  };
  runInNewContext(requestSource,context);
  let error=null,result=null;
  try{result=await context.request('/fixture',{method});}catch(e){error=e;}
  return {calls,error,result};
}
for(const status of [400,401,403,404,409,500]){
  const t=await transportFixture([status,200]);
  assert.equal(t.calls.length,1,'Permanent HTTP failure must not retry: '+status);
  assert.equal(t.error.httpStatus,status);
}
const recovered=await transportFixture([503,200]);
assert.equal(recovered.calls.length,2);
assert.equal(recovered.result.ok,true);
assert.equal(recovered.calls[0].options.redirect,'error');
assert.equal(recovered.calls[0].options.signal,30000);
const exhausted=await transportFixture(['network','network','network',200]);
assert.equal(exhausted.calls.length,3);
assert.ok(exhausted.error);
const mutation=await transportFixture([503,200],'POST');
assert.equal(mutation.calls.length,1);
assert.equal(mutation.error.httpStatus,503);
console.log('Learning REST transport: bounded reads, permanent errors, no redirects and no mutation replay verified.');

// Execute the generated PHP bridge with real temporary files, no live network or credentials.
const desired="<?php /* DTF Learning Search Runtime */ const DTF_LEARNING_SEARCH_VERSION = '1.0.2';";
const payloads=[{rel:'dtf-learning-search.php',sha256:createHash('sha256').update(desired).digest('hex'),contentB64:Buffer.from(desired).toString('base64')}];
const expression=bridge.slice(bridge.indexOf('const bridgeCode=')+'const bridgeCode='.length,bridge.indexOf('async function cleanup')).trim().replace(/;\s*$/,'');
const php=runInNewContext(expression,{token:'fixture-token',namespace:'fixture/v1',stateKey:'fixture-state',allowed:payloads.map(p=>p.rel),payloadJson:JSON.stringify(payloads),runtimeVersion:'1.0.2'});
const bridgeTest=spawnSync('php',['scripts/test-learning-runtime-bridge.php'],{input:php,encoding:'utf8',timeout:30000});
assert.equal(bridgeTest.status,0,bridgeTest.error?.message||bridgeTest.stderr||bridgeTest.stdout);
console.log(bridgeTest.stdout.trim());

// Exercise V4 transport and ensure root ownership is checked before mutations.
const learningWorkflow=fs.readFileSync('.github/workflows/deploy-thc-learning-centers.yml','utf8');
const rootGate=learningWorkflow.indexOf('name: Verify canonical Learn root ownership');
assert.ok(rootGate>=0&&rootGate<learningWorkflow.indexOf('name: Deploy or verify WordPress learning search runtime'));
assert.ok(rootGate<learningWorkflow.indexOf('name: Create or update WordPress learning-center pages'));
const v4Source=fs.readFileSync('scripts/improve-wordpress-learning-v4.mjs','utf8');
const v4Transport=v4Source.slice(v4Source.indexOf('async function request('),v4Source.indexOf('function raw('));
async function v4Fixture(statuses,method='GET'){
 let calls=0;
 const context={siteUrl:'https://example.invalid',headers:{},sleep:async()=>{},AbortSignal:{timeout:ms=>ms},fetch:async(url,options)=>{
   calls++;assert.equal(options.redirect,'error');assert.equal(options.signal,30000);
   const status=statuses.shift();return {ok:status===200,status,text:async()=>'{}'};
 }};
 runInNewContext(v4Transport,context);
 let error=null;try{await context.request('/fixture',{method});}catch(e){error=e;}
 return {calls,error};
}
assert.equal((await v4Fixture([503,200],'POST')).calls,1);
assert.equal((await v4Fixture([403,200])).calls,1);
assert.equal((await v4Fixture([503,200])).calls,2);
assert.equal((await v4Fixture([503,503,503,200])).calls,3);
const followup=fs.readFileSync('scripts/prepare-learning-owner-aware-followup-publishers.mjs','utf8');
assert.ok(followup.includes("page.content.raw !== content")&&followup.includes("storedPage.content.raw !== content"));
console.log('Learn root preflight, V4 mutation protection and exact stored-content verification passed.');

// Execute the real V4 and expanded-reference composers twice on the same content.
const expansionSource=fs.readFileSync('scripts/publish-learning-expanded-references-owner-aware.mjs','utf8');
function composeMap(html){
  const helpers=v4Source.slice(v4Source.indexOf('function raw('),v4Source.indexOf('const pages = await request'));
  const composer=v4Source.slice(v4Source.indexOf('let content = raw(page.content);'),v4Source.indexOf('\nif (apply) {',v4Source.indexOf('let content = raw(page.content);')));
  return runInNewContext(helpers+'\n'+composer+'\ncontent',{page:{content:{raw:html}}});
}
function composeReferences(html){
  const helpers=expansionSource.slice(expansionSource.indexOf('function raw('),expansionSource.indexOf('const pages = await request'));
  const composer=expansionSource.slice(expansionSource.indexOf("if (typeof page?.content?.raw !== 'string')"),expansionSource.indexOf('const backupDir = join(backupRoot'));
  return runInNewContext(helpers+'\n'+composer+'\ncontent',{page:{content:{raw:html}}});
}
const sample='<style id="dtf-learning-v3-style">.v3{color:inherit}</style>\n<div class="v3" data-dtf-layout="learn-v3"><section><h2>Start with the question you are trying to answer.</h2><p>Choose your goal</p><div class="path-grid"><a href="/learn/start-here/">Start</a><a href="/thc-grow-doc/">Grow Doc</a></div></section>\n<section><h2>Three systems explain most downstream decisions.</h2></section></div>';
const mapOnce=composeMap(sample);
assert.equal(composeMap(mapOnce),mapOnce,'Connected map must be byte-idempotent');
const expandedOnce=composeReferences(mapOnce);
assert.equal(composeReferences(expandedOnce),expandedOnce,'Expanded references must be byte-idempotent');
assert.equal(composeReferences(composeMap(expandedOnce)),expandedOnce,'Combined owner followups must be byte-idempotent');
assert.equal((expandedOnce.match(/id="expanded-reference-systems"/g)||[]).length,1);
assert.equal((expandedOnce.match(/id="learning-map"/g)||[]).length,1);
assert.throws(()=>composeReferences(sample),/connected V4 markers/);
assert.throws(()=>composeReferences(expandedOnce.replace('<!-- DTF-LEARN-EXPANDED-REFERENCE-V1-END -->','')),/without matching/);
const expTransport=expansionSource.slice(expansionSource.indexOf('async function request('),expansionSource.indexOf('function raw('));
assert.equal(expTransport,v4Transport,'Both owner followups must retain identical safe transport');
assert.ok(expansionSource.includes("const changed = page.content.raw !== content;")&&expansionSource.includes("storedContent !== content"));
console.log('Connected map and expanded-reference composition are repeatable without duplicate markup or whitespace drift.');

// Execute the base V3 updater against isolated REST and backup fixtures.
const v3Source=fs.readFileSync('scripts/rebuild-wordpress-learning-experience-v3.mjs','utf8');
const v3Request=v3Source.slice(v3Source.indexOf('async function request('),v3Source.indexOf('async function fetchAllMedia('));
const v3Update=v3Source.slice(v3Source.indexOf('async function updatePage('),v3Source.indexOf('function mediaText('));
assert.ok(v3Request&&v3Update);
const fixturePage={id:42,slug:'learn',parent:0,status:'publish',title:{raw:'Learning'},content:{raw:'old'},password:'must-not-export'};
async function v3WriteFixture({page=fixturePage,desired='new',failBackup=false,failPost=false,mismatch=false,apply=true}={}){
 const calls=[],backups=[];
 const context={
  apply,siteUrl:'https://example.invalid',URL,headers:{},sleep:async()=>{},AbortSignal:{timeout:ms=>ms},
  backupDir:'/fixture',join:(...parts)=>parts.join('/'),resolve:(...parts)=>parts.join('/'),sep:'/',console:{log(){}},
  writeFile:async(path,data,options)=>{
   if(failBackup)throw Error('backup refused');
   backups.push({path,data:JSON.parse(data),options});
  },
  fetch:async(url,options)=>{
   calls.push(options.method||'GET');
   assert.equal(options.redirect,'error');
   if(options.method==='POST'&&failPost)throw Error('ambiguous write');
   const body=options.method==='POST'?{id:42}:{...page,content:{raw:mismatch?'wrong':desired}};
   return {ok:true,status:200,text:async()=>JSON.stringify(body)};
  }
 };
 runInNewContext(v3Request+'\n'+v3Update,context);
 let error=null;
 try{await context.updatePage(page,desired,'Learning');}catch(e){error=e;}
 return {calls,backups,error};
}
const unchangedV3=await v3WriteFixture({desired:'old'});
assert.equal(unchangedV3.error,null);assert.equal(unchangedV3.calls.length,0);assert.equal(unchangedV3.backups.length,0);
const changedV3=await v3WriteFixture();
assert.equal(changedV3.error,null);assert.deepEqual(changedV3.calls,['POST','GET']);
assert.equal(changedV3.backups.length,1);assert.equal(changedV3.backups[0].data.content.raw,'old');
assert.equal(changedV3.backups[0].data.password,undefined);assert.equal(changedV3.backups[0].options.flush,true);
const refusedBackup=await v3WriteFixture({failBackup:true});
assert.match(refusedBackup.error.message,/backup refused/);assert.equal(refusedBackup.calls.length,0);
const uncertainWrite=await v3WriteFixture({failPost:true});
assert.match(uncertainWrite.error.message,/ambiguous write/);assert.deepEqual(uncertainWrite.calls,['POST']);assert.equal(uncertainWrite.backups.length,1);
const incorrectReadback=await v3WriteFixture({mismatch:true});
assert.match(incorrectReadback.error.message,/exact stored-content verification/);
const noRaw=await v3WriteFixture({page:{...fixturePage,content:{rendered:'old'}}});
assert.match(noRaw.error.message,/authoritative edit-context/);assert.equal(noRaw.calls.length,0);
assert.equal((await v3WriteFixture({apply:false})).calls.length,0);
const traversalSlug=await v3WriteFixture({page:{...fixturePage,slug:'../../etc/passwd'}});
assert.match(traversalSlug.error.message,/not filename-safe/);assert.equal(traversalSlug.calls.length,0);assert.equal(traversalSlug.backups.length,0);
const topicWriteAt = v3Source.indexOf("await updatePage(page, buildTopic(topic)");
const learnRootWriteAt = v3Source.indexOf("await updatePage(learn, await buildLearn()");
assert.ok(topicWriteAt >= 0 && learnRootWriteAt > topicWriteAt, 'Learn root must be written only after the child topic writes');
console.log('Base Learning V3 mutation snapshots, exact readback, no replay and deferred Learn root tests passed.');

if(errors.length){
  console.error(`Learning route writer boundary validation failed with ${errors.length} issue(s):`);
  for(const e of errors) console.error(' - '+e);
  process.exit(1);
}
console.log(`Learning route writer boundaries valid: ${genericSlugs.size} WordPress-owned full pages, ${expansionSlugs.size} overlay-backed expansion records, ${overlayLearn.size} Dtf420 learn prefixes; no duplicate public writers.`);
