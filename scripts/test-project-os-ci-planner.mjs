#!/usr/bin/env node
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
function run(files,...extra){
 const r=spawnSync(process.execPath,['scripts/plan-project-os-ci.mjs','--files',files,...extra],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 return JSON.parse(r.stdout);
}
const game=run('games/high-life/src/engine.mjs');
assert.ok(game.checks.includes('games:affected:check'));
assert.ok(game.affectedDomains.some(x=>x.id==='games'));
const enc=run('content/encyclopedia/catalog.json');
assert.ok(enc.checks.includes('verify:encyclopedia-catalog'));
const projectOs=run('data/project-os/ci-impact-rules.json');
assert.ok(projectOs.checks.includes('verify:project-os-ci-planner'));

const cross=run('data/project-os/work-queue.json,site/deployment/public-apps.json,apps/growlens-web/src/main.ts');
assert.equal(cross.fullValidation,true);
assert.ok(cross.checks.includes('verify:project-os-software'));
const pkg=run('package.json');
assert.equal(pkg.fullValidation,true);
assert.ok(pkg.checks.includes('verify:project-os-software'));
assert.ok(!pkg.narrowChecks.includes('verify:project-os-software'));
assert.ok(pkg.broadChecks.includes('verify:project-os-software'));
const observer=run('.github/workflows/portfolio-continuity.yml,scripts/project-context.mjs,configuration/orchestrator/verification-profiles.json');
assert.equal(observer.fullValidation,false);
assert.ok(observer.affectedDomains.some(domain=>domain.id==='portfolio-continuity'));
assert.ok(!observer.affectedDomains.some(domain=>domain.id==='deployment'));
assert.ok(observer.checks.includes('verify:project-os-core'));
assert.ok(!observer.checks.includes('verify:project-os-software'));
assert.ok(observer.nodeChecks.some(args=>args.includes('scripts/project-context.test.mjs')));
assert.ok(observer.nodeChecks.some(args=>args.includes('scripts/run-orchestrator-codex.test.mjs')));
assert.ok(observer.nodeChecks.some(args=>args.includes('scripts/test-worker-orchestrator.mjs')));
for(const file of ['.github/workflows/unknown-observer.yml','.github/workflows/build-dtfseeds-public-suite.yml','site/deployment/public-apps.json','site/design-system/main.css']) {
 const plan=run(file);
 assert.equal(plan.fullValidation,true,file);
 assert.ok(plan.broadChecks.includes('verify:project-os-software'),file);
}
const educationWithObserver=run('.github/workflows/portfolio-continuity.yml,content/encyclopedia/catalog.json');
assert.ok(educationWithObserver.checks.includes('verify:encyclopedia-production-readiness'));
assert.ok(educationWithObserver.checks.includes('verify:encyclopedia-catalog'));
const forcedObserver=run('.github/workflows/portfolio-continuity.yml','--full');
assert.equal(forcedObserver.fullValidation,true);
assert.ok(forcedObserver.broadChecks.includes('verify:project-os'));
const isolation=run('.github/workflows/parallel-project-safety.yml');
assert.equal(isolation.fullValidation,false);
assert.ok(isolation.checks.includes('verify:project-os-core'));

const labelsPreflight=run('scripts/orchestrator/labels.mjs,scripts/orchestrator-labels.test.mjs');
assert.ok(labelsPreflight.affectedDomains.some(domain=>domain.id==='portfolio-continuity'));
assert.ok(labelsPreflight.checks.includes('verify:project-os-core'));
assert.ok(labelsPreflight.nodeChecks.some(args=>args.includes('scripts/test-worker-orchestrator.mjs')));

// A workflow-only software repair needs broad validation, not copy-editing.
const software=run('.github/workflows/build-dtfseeds-public-suite.yml');
assert.deepEqual(software.installDependencies,{narrow:false,broad:false});
assert.ok(software.broadChecks.includes('verify:project-os-software'));
assert.ok(!software.checks.includes('verify:project-os-editorial'));
assert.ok(enc.narrowChecks.includes('verify:project-os-editorial'));
assert.ok(enc.narrowChecks.includes('verify:encyclopedia-crosslinks'));
assert.ok(!enc.installDependencies.narrow);
const mixed=run('apps/growlens-web/src/main.ts,site/wordpress/education/encyclopedia-runtime.mjs');
assert.ok(mixed.narrowChecks.includes('verify:project-os-editorial'));
assert.ok(mixed.installDependencies.narrow);
assert.ok(!mixed.installDependencies.broad);
const deps=run('package-lock.json');
assert.ok(deps.broadChecks.includes('verify:project-os-software'));
for(const file of ['scripts/validate-encyclopedia-copy-quality.mjs','scripts/lib/encyclopedia-copy-pair.mjs']) {
 const editorCode=run(file);
 assert.ok(editorCode.narrowChecks.includes('verify:project-os-editorial'),file);
}
for(const file of [
 'scripts/publish-wordpress-encyclopedia-canonical-batch.mjs',
 'scripts/publish-wordpress-encyclopedia-batch.mjs',
 'scripts/lib/encyclopedia-structured-data.mjs',
 'scripts/lib/encyclopedia-visual-preservation.mjs',
 '.github/workflows/wordpress-encyclopedia-production.yml'
]) {
 const renderer=run(file);
 for(const check of ['verify:encyclopedia-crosslinks','verify:project-os-editorial','verify:encyclopedia-renderer']) {
  assert.ok(renderer.narrowChecks.includes(check),file+': '+check);
 }
}
assert.deepEqual(mixed.installDependencies,{narrow:true,broad:false});
assert.ok(deps.narrowChecks.includes('verify:project-os-ci-planner'));
assert.ok(!deps.narrowChecks.includes('verify:project-os-editorial'));

// Filename prefix rules must select their domains, not behave like directory paths.
for (const [file, domain, check] of [
  ['scripts/validate-project-os-example.mjs','project-os','verify:project-os-ci-planner'],
  ['scripts/build-project-os-example.mjs','project-os','verify:project-os-queue'],
  ['scripts/growlens-example.mjs','growlens','verify:growlens'],
  ['scripts/validate-growlens-example.mjs','growlens','validate:growlens-release-contract'],
  ['scripts/package-public-suite-example.py','deployment','validate:public-suite-qualification-workflow'],
  ['scripts/assemble-wordpress-suite-example.py','deployment','verify:project-os-release-proof'],
  ['scripts/lib/sitewide-example.mjs','shared-ui','verify:shared-ui-standard']
]) {
  const plan=run(file);
  assert.ok(plan.affectedDomains.some(d=>d.id===domain), file);
  assert.ok(plan.narrowChecks.includes(check), file+': '+check);
  assert.ok(!plan.narrowChecks.includes('verify:project-os-editorial'), file);
}
const unrelated=run('scripts/unrelated-growlens-example.mjs');
assert.ok(!unrelated.affectedDomains.some(d=>d.id==='growlens'));
assert.equal(unrelated.fullValidation,true);
assert.deepEqual(unrelated.unclassifiedFiles,['scripts/unrelated-growlens-example.mjs']);
assert.ok(unrelated.broadChecks.includes('verify:project-os-software'));
for(const file of ['apps/unknown-app/src/main.ts','site/public-route-patch/new-tool/index.html','scripts/lib/unclassified.mjs','configuration/new-runtime.json','docs/unclassified.md']){
 const plan=run(file);
 assert.deepEqual(plan.unclassifiedFiles,[file]);
 assert.equal(plan.fullValidation,true,file);
 assert.ok(plan.broadChecks.includes('verify:project-os-software'),file);
}
const mixedUnknown=run('content/encyclopedia/catalog.json,scripts/lib/unclassified.mjs,scripts/lib/unclassified.mjs');
assert.deepEqual(mixedUnknown.unclassifiedFiles,['scripts/lib/unclassified.mjs']);
assert.ok(mixedUnknown.narrowChecks.includes('verify:project-os-editorial'));
assert.ok(mixedUnknown.broadChecks.includes('verify:project-os-software'));
assert.deepEqual(observer.unclassifiedFiles,[]);
assert.deepEqual(run('scripts/publish-wordpress-learning-search-indexes.mjs').unclassifiedFiles,[]);


// Index transport is independently testable; content changes still require strict editorial gates.
const indexPublisher=run('scripts/publish-wordpress-learning-search-indexes.mjs');
assert.ok(indexPublisher.affectedDomains.some(d=>d.id==='learning-index-transport'));
assert.ok(indexPublisher.nodeChecks.some(args=>args.includes('scripts/publish-wordpress-learning-search-indexes.mjs')&&args.includes('--self-test')));
assert.ok(indexPublisher.narrowChecks.includes('verify:project-os-release-proof'));
assert.ok(!indexPublisher.narrowChecks.includes('verify:project-os-editorial'));
const indexWithContent=run('scripts/publish-wordpress-learning-search-indexes.mjs,content/encyclopedia/volume-08/lessons/thc-enc-141.json');
assert.ok(indexWithContent.narrowChecks.includes('verify:encyclopedia-crosslinks'));
assert.ok(indexWithContent.narrowChecks.includes('verify:project-os-editorial'));
assert.ok(indexWithContent.nodeChecks.some(args=>args.includes('scripts/publish-wordpress-learning-search-indexes.mjs')));
// An actual cross-domain Git rename must qualify the removed path as well as the new one.
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'project-os-rename-'));
try {
 const planner=path.resolve('scripts/plan-project-os-ci.mjs');
 const rules=path.resolve('data/project-os/ci-impact-rules.json');
 const git=(...args)=>execFileSync('git',args,{cwd:fixture,encoding:'utf8'});
 git('init','-q');
 git('config','diff.renames','true');
 fs.mkdirSync(path.join(fixture,'data/project-os'),{recursive:true});
 fs.copyFileSync(rules,path.join(fixture,'data/project-os/ci-impact-rules.json'));
 fs.mkdirSync(path.join(fixture,'content/encyclopedia'),{recursive:true});
 fs.mkdirSync(path.join(fixture,'docs'),{recursive:true});
 fs.writeFileSync(path.join(fixture,'content/encyclopedia/catalog.json'),'{}\n');
 git('add','.');
 const commit=message=>git('-c','user.name=CI Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-qm',message);
 commit('base');
 const base=git('rev-parse','HEAD').trim();
 git('mv','content/encyclopedia/catalog.json','docs/catalog.json');
 commit('rename');
 for(const args of [['--base',base,'--head','HEAD'],['--head','HEAD']]){
  const plan=JSON.parse(execFileSync(process.execPath,[planner,...args],{cwd:fixture,encoding:'utf8',env:{...process.env,GITHUB_BASE_SHA:'',GITHUB_SHA:''}}));
  assert.deepEqual([...plan.changedFiles].sort(),['content/encyclopedia/catalog.json','docs/catalog.json']);
  assert.ok(plan.narrowChecks.includes('verify:project-os-editorial'));
 }
} finally {fs.rmSync(fixture,{recursive:true,force:true});}
console.log('Project OS CI planner tests passed');
