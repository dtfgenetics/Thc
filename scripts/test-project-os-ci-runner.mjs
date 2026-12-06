#!/usr/bin/env node
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const r=spawnSync(process.execPath,['scripts/run-project-os-ci-plan.mjs','--files','content/encyclopedia/catalog.json'],{encoding:'utf8'});
assert.equal(r.status,0,r.stderr);
const plan=JSON.parse(r.stdout);
assert.ok(plan.narrowChecks.includes('verify:encyclopedia-catalog'));
assert.deepEqual(plan.broadChecks,[]);
const packageOnly=spawnSync(process.execPath,['scripts/run-project-os-ci-plan.mjs','--files','package.json'],{encoding:'utf8'});
assert.equal(packageOnly.status,0,packageOnly.stderr);
const packagePlan=JSON.parse(packageOnly.stdout);
assert.equal(packagePlan.fullValidation,true);
assert.ok(!packagePlan.narrowChecks.includes('verify:project-os'));
assert.ok(packagePlan.broadChecks.includes('verify:project-os-software'));
const full=spawnSync(process.execPath,['scripts/run-project-os-ci-plan.mjs','--files','package.json','--full'],{encoding:'utf8'});
assert.equal(full.status,0,full.stderr);
const fullPlan=JSON.parse(full.stdout);
assert.equal(fullPlan.fullValidation,true);
assert.ok(fullPlan.broadChecks.includes('verify:project-os'));
assert.ok(!fullPlan.narrowChecks.includes('verify:project-os'));
console.log('Project OS CI plan runner tests passed');
const observer=spawnSync(process.execPath,['scripts/run-project-os-ci-plan.mjs','--files','.github/workflows/portfolio-continuity.yml'],{encoding:'utf8'});
assert.equal(observer.status,0,observer.stderr);
const observerPlan=JSON.parse(observer.stdout);
assert.ok(observerPlan.nodeChecks.some(args=>args.includes('scripts/project-context.test.mjs')));
assert.ok(observerPlan.narrowChecks.includes('verify:project-os-core'));
assert.deepEqual(observerPlan.broadChecks,[]);

await import('./test-project-os-ci-execution.mjs');
