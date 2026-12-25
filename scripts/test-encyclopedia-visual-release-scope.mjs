import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { encyclopediaStructuredDataHtml } from './lib/encyclopedia-structured-data.mjs';
import { assertVisualWriteScope, ROOT_TIP_LESSON, VOLUME_03_VISUAL_IDS, selectApprovedVisualScope, visualReleaseScope } from './lib/encyclopedia-visual-release-scope.mjs';

const first={id:ROOT_TIP_LESSON,assetKind:'existing-canonical-raster'};
const second={id:'THC-ENC-042',assetKind:'existing-canonical-raster'};

test('a canary selects one existing approved figure, never a different or ambiguous lesson',()=>{
  const scope=visualReleaseScope('root-tip');
  const both=[first,second];
  assert.deepEqual(selectApprovedVisualScope(both,scope),[first]);
  assert.equal(selectApprovedVisualScope(both,visualReleaseScope('full')),both);
  assert.throws(()=>selectApprovedVisualScope([second],scope),/exactly one/);
  assert.throws(()=>selectApprovedVisualScope([first,first],scope),/exactly one/);
  assert.throws(()=>visualReleaseScope('preview'),/Unknown/);
  assert.doesNotThrow(()=>assertVisualWriteScope([first],scope));
  assert.throws(()=>assertVisualWriteScope([first,second],scope),/exactly one/);
  assert.throws(()=>assertVisualWriteScope([second],scope),/exactly one/);
  assert.throws(()=>assertVisualWriteScope([{...first,assetKind:'generated-raster-review-pending'}],scope),/approved/);
});

test('Volume 03 selects exactly the approved 20 lesson images',()=>{
  const scope=visualReleaseScope('volume-03');
  const rows=VOLUME_03_VISUAL_IDS.map(id=>({id,assetKind:'existing-canonical-raster'}));
  const outside={id:'THC-ENC-061',assetKind:'existing-canonical-raster'};
  assert.equal(rows.length,20);
  assert.equal(rows[0].id,'THC-ENC-041');
  assert.equal(rows.at(-1).id,'THC-ENC-060');
  assert.deepEqual(selectApprovedVisualScope([outside,...rows],scope),rows);
  for(const bad of [rows.slice(1),[...rows,outside],[rows[0],...rows.slice(0,-1)],[{...rows[0],assetKind:'generated-raster-review-pending'},...rows.slice(1)]]){
    assert.throws(()=>assertVisualWriteScope(bad,scope),/exactly the 20/);
  }
  assert.throws(()=>selectApprovedVisualScope([outside,...rows.slice(1)],scope),/exactly the 20/);
});

test('only a protected explicit main dispatch may write and a canary cannot launch the full sync or downstream writer',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/wordpress-encyclopedia-visuals-production.yml',import.meta.url),'utf8');
  const writer=workflow.slice(workflow.indexOf('\n  publish:'));
  const preview=workflow.slice(workflow.indexOf('\n  preview:'),workflow.indexOf('\n  publish:'));
  assert.match(workflow,/default: preview/);
  assert.match(writer,/github.ref == 'refs\/heads\/main' && github.event_name == 'workflow_dispatch' && \(inputs.scope == 'root-tip' \|\| inputs.scope == 'volume-03' \|\| inputs.scope == 'full'\)/);
  assert.match(writer,/environment:\s*\n\s*name: production/);
  assert.match(writer,/Synchronize all publication-authorized encyclopedia pages\n\s*if: inputs.scope == 'full'/);
  assert.match(writer,/verify-wordpress-encyclopedia-full-live\.mjs/);
  assert.match(writer,/audit-wordpress-encyclopedia-visual-parity\.mjs/);
  assert.doesNotMatch(preview,/secrets\.|environment:|scripts\/attach-wordpress|scripts\/publish-wordpress/);
  const downstream=readFileSync(new URL('../.github/workflows/wordpress-encyclopedia-production.yml',import.meta.url),'utf8');
  assert.doesNotMatch(downstream,/workflow_run|Publish Approved THC Encyclopedia Visuals to WordPress Production/);
});

test('live verifier requires the full 420-entry authorization manifest but only fetches the scoped lesson',async()=>{
  const [{mkdtemp,writeFile,rm},{tmpdir},{default:path},{createServer},{execFile},{promisify},{fileURLToPath},{fingerprintOf}]=await Promise.all([
    import('node:fs/promises'),import('node:os'),import('node:path'),import('node:http'),
    import('node:child_process'),import('node:util'),import('node:url'),import('./lib/encyclopedia-source-fingerprint.mjs'),
  ]);
  const dir=await mkdtemp(path.join(tmpdir(),'thc-visual-canary-read-'));
  const file=path.join(dir,'manifest.json');
  const ids=Array.from({length:420},(_,i)=>'thc-enc-'+String(i+1).padStart(3,'0')+'.json');
  const lesson={id:ROOT_TIP_LESSON,title:'Fixture root tip',objective:'Identify the division zone.'};
  const fingerprint=fingerprintOf(lesson);
  const requests=[];
  const server=createServer((req,res)=>{
    requests.push(new URL(req.url,'http://localhost').pathname);
    res.setHeader('content-type','text/html');
    res.end('<main data-thc-encyclopedia-id="'+lesson.id+'" data-thc-source-fingerprint="'+fingerprint+'">Key concepts · Terms to know</main>'+encyclopediaStructuredDataHtml(lesson,{site:'http://127.0.0.1:'+server.address().port}));
  });
  try{
    await writeFile(path.join(dir,ids[40]),JSON.stringify(lesson));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const script=fileURLToPath(new URL('./verify-wordpress-encyclopedia-full-live.mjs',import.meta.url));
    const env={...process.env,WP_SITE_URL:'http://127.0.0.1:'+server.address().port,ENCYCLOPEDIA_FULL_BATCH_FILE:file,
      ENCYCLOPEDIA_VISUAL_RELEASE_MODE:'root-tip',ENCYCLOPEDIA_VERIFY_ATTEMPTS:'1',ENCYCLOPEDIA_VERIFY_REPORT:''};
    const run=()=>promisify(execFile)(process.execPath,[script],{cwd:dir,env,timeout:10000});
    await writeFile(file,JSON.stringify({lessonFiles:[ids[40]]}));
    await assert.rejects(run(),/Invalid 420-route manifest/);
    assert.deepEqual(requests,[]);
    await writeFile(file,JSON.stringify({lessonFiles:ids}));
    const result=await run();
    assert.match(result.stdout,/1\/1 canonical lesson routes/);
    assert.deepEqual(requests,['/learn/encyclopedia/thc-enc-041/']);
  }finally{
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await rm(dir,{recursive:true,force:true});
  }
});

test('qualification-only changes do not start unrelated WordPress writers or destructive quarantine',()=>{
  const workflow=file=>readFileSync(new URL('../.github/workflows/'+file,import.meta.url),'utf8');
  const copy=workflow('wordpress-encyclopedia-copy-repair.yml');
  assert.doesNotMatch(copy,/^\s*- '\.github\/workflows\/wordpress-encyclopedia-(?:copy-repair|production)\.yml'$/m);
  assert.match(copy,/content\/encyclopedia\/volume-\*\/lessons\/\*\*/);
  const learning=workflow('wordpress-learning-experience-v3-production.yml');
  assert.doesNotMatch(learning,/^\s*- (?:scripts\/validate-education-visual-system\.mjs|\.github\/workflows\/wordpress-learning-experience-v3-production\.yml)$/m);
  assert.match(learning,/scripts\/rebuild-wordpress-learning-experience-v3\.mjs/);
  const quarantine=workflow('wordpress-visual-quality-quarantine-v2.yml');
  assert.doesNotMatch(quarantine,/^\s*- Deploy DTFSeeds Education Assets$/m);
  assert.match(quarantine,/workflow_run\.event != 'pull_request'/);
  assert.match(quarantine,/schedule:\s*\n\s*- cron:/);
  assert.match(quarantine,/site\/wordpress\/visual-quality-policy\.json/);
  assert.match(quarantine,/site\/wordpress\/assets\/infographics\/\*\*/);
  assert.match(quarantine,/Publish THC Infographics to WordPress Production/);
});

test('only obsolete checks for the same pull request may be canceled',()=>{
  const assetCI=readFileSync(new URL('../.github/workflows/dtfseeds-education-assets.yml',import.meta.url),'utf8');
  assert.match(assetCI,/group: dtfseeds-education-assets-.*github\.event\.pull_request\.number.*github\.ref/);
  assert.match(assetCI,/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
  assert.doesNotMatch(assetCI,/^\s*environment:\s*production/m);
  assert.match(assetCI,/Build responsive WebP derivatives/);
});

test('IPv4 preflight preserves the final URL for canonical lesson verification',async()=>{
  const [{execFile},{promisify},{fileURLToPath}]=await Promise.all([
    import('node:child_process'),import('node:util'),import('node:url')
  ]);
  const bootstrap=fileURLToPath(new URL('./wordpress-ipv4-fetch-bootstrap.mjs', import.meta.url));
  const fixture=`
    import https from 'node:https';
    import { EventEmitter } from 'node:events';
    import assert from 'node:assert/strict';
    const seen=[];
    https.request = (url, options, receive) => {
      seen.push({url:url.href,family:options.family});
      const request = new EventEmitter();
      request.end = () => queueMicrotask(() => {
        const response = new EventEmitter();
        response.resume=()=>{};
        response.statusCode = url.pathname === '/from/' ? 302 : 200;
        response.headers = response.statusCode===302 ? {location:'/learn/encyclopedia/thc-enc-041/'} : {'content-type':'text/html'};
        receive(response);
        if(response.statusCode===200) { response.emit('data','protected readback'); response.emit('end'); }
      });
      return request;
    };
    await import(process.argv[1]);
    const final='https://dtfseeds.com/learn/encyclopedia/thc-enc-041/';
    const direct=await fetch(final);
    assert.equal(direct.url,final);
    assert.equal(direct.redirected,false);
    assert.equal(await direct.text(),'protected readback');
    const redirected=await fetch('https://dtfseeds.com/from/');
    assert.equal(redirected.url,final);
    assert.equal(redirected.redirected,true);
    assert.deepEqual(seen.map(row=>row.family),[4,4,4]);
  `;
  await promisify(execFile)(process.execPath,['--input-type=module','--eval',fixture,bootstrap],{timeout:10000});
});

 test('content-only fast path retains governance and full builds for unknown scope',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/dtfseeds-education-assets.yml',import.meta.url),'utf8');
  assert.match(workflow,/fetch-depth: 0/);
  assert.match(workflow,/full=true/);
  assert.match(workflow,/git diff --no-renames --name-only -z/);
  assert.match(workflow,/\*\) full=true; break/);
  assert.match(workflow,/Validate education visual governance and encyclopedia coverage queue\n\s*shell:/);
  for(const step of ['Build responsive WebP derivatives','Upload validated asset package']) {
    assert.ok(workflow.includes(step+"\n        if: steps.scope.outputs.full == 'true'"));
  }
});
