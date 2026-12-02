#!/usr/bin/env node
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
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
assert.ok(cross.checks.includes('verify:project-os'));
const pkg=run('package.json');
assert.equal(pkg.fullValidation,true);
assert.ok(pkg.checks.includes('verify:project-os'));
assert.ok(!pkg.narrowChecks.includes('verify:project-os'));
assert.ok(pkg.broadChecks.includes('verify:project-os'));
console.log('Project OS CI planner tests passed');
const observer=run('.github/workflows/portfolio-continuity.yml,scripts/project-context.mjs,configuration/orchestrator/verification-profiles.json');
assert.equal(observer.fullValidation,false);
assert.ok(observer.affectedDomains.some(domain=>domain.id==='portfolio-continuity'));
assert.ok(!observer.affectedDomains.some(domain=>domain.id==='deployment'));
assert.ok(observer.checks.includes('verify:project-os-core'));
assert.ok(!observer.checks.includes('verify:project-os'));
assert.ok(observer.nodeChecks.some(args=>args.includes('scripts/project-context.test.mjs')));
assert.ok(observer.nodeChecks.some(args=>args.includes('scripts/run-orchestrator-codex.test.mjs')));
assert.ok(observer.nodeChecks.some(args=>args.includes('scripts/test-worker-orchestrator.mjs')));
for(const file of ['.github/workflows/unknown-observer.yml','.github/workflows/build-dtfseeds-public-suite.yml','site/deployment/public-apps.json','site/design-system/main.css']) {
 const plan=run(file);
 assert.equal(plan.fullValidation,true,file);
 assert.ok(plan.broadChecks.includes('verify:project-os'),file);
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
