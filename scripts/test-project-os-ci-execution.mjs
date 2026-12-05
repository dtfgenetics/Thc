import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=mkdtempSync(join(tmpdir(),'project-os-ci-'));
try {
  mkdirSync(join(root,'scripts'));
  copyFileSync(fileURLToPath(new URL('./run-project-os-ci-plan.mjs',import.meta.url)),join(root,'scripts/run-project-os-ci-plan.mjs'));
  writeFileSync(join(root,'package.json'),JSON.stringify({scripts:{first:'node -e "process.exit(3)"',second:'node -e "process.exit(4)"',pass:'node -e "process.exit(0)"',broad:'node -e "process.exit(0)"'}}));
  function run(plan,args){
    writeFileSync(join(root,'scripts/plan-project-os-ci.mjs'),'console.log('+JSON.stringify(JSON.stringify(plan))+');');
    const result=spawnSync(process.execPath,['scripts/run-project-os-ci-plan.mjs',...args],{cwd:root,encoding:'utf8'});
    const line=result.stdout.split('\n').find(x=>x.startsWith('[project-os-ci] summary '));
    return {...result,summary:line?JSON.parse(line.slice('[project-os-ci] summary '.length)):null};
  }
  const plan={nodeChecks:[],narrowChecks:['first','second','pass'],broadChecks:['broad']};
  const failFast=run(plan,['--execute']);
  assert.equal(failFast.status,3);
  assert.equal(failFast.summary.executed,1);
  const collect=run(plan,['--execute','--collect-failures']);
  assert.equal(collect.status,3);
  assert.equal(collect.summary.executed,3);
  assert.equal(collect.summary.failed,2);
  assert.deepEqual(collect.summary.outcomes.map(x=>x.status),[3,4,0]);
  assert.ok(collect.summary.outcomes.every(x=>Number.isFinite(x.durationMs)&&x.durationMs>=0));
  assert.ok(!collect.summary.outcomes.some(x=>x.label.includes('broadChecks')));
  const success=run({...plan,narrowChecks:['pass']},['--execute']);
  assert.equal(success.status,0);
  assert.equal(success.summary.executed,2);
  const broad=run(plan,['--execute','--stage','broad']);
  assert.equal(broad.status,0);
  assert.equal(broad.summary.executed,1);
  const nodeFailure=run({...plan,nodeChecks:[['-e','process.exit(7)']],narrowChecks:['pass']},['--execute','--collect-failures']);
  assert.equal(nodeFailure.status,7);
  assert.equal(nodeFailure.summary.executed,2);
  const dry=run(plan,[]);
  assert.equal(dry.status,0);
  assert.deepEqual(JSON.parse(dry.stdout),plan);
  assert.equal(dry.summary,null);
  const signal=run({nodeChecks:[['-e','process.kill(process.pid,"SIGTERM")']],narrowChecks:[],broadChecks:[]},['--execute']);
  assert.equal(signal.status,1);
  assert.equal(signal.summary.outcomes[0].signal,'SIGTERM');
  console.log('Project OS CI execution regression: 7 scenarios passed');
} finally {
  rmSync(root,{recursive:true,force:true});
}
