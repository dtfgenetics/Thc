import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const workflowPath='.github/workflows/build-dtfseeds-public-suite.yml';
const revisionPath='site/public-route-patch/games/who-took-it/source-revision.txt';
const script=resolve('scripts/reconcile-who-took-it-public-suite-source.mjs');
const workflow=readFileSync(workflowPath,'utf8');
const revision=readFileSync(revisionPath,'utf8');
const anchor="          grep -Fq '/games/who-took-it/' release/games/who-took-it/index.html\n";
const expected=workflow.split('\n').filter(line=>line.startsWith('          grep -Fq')&&(line.includes('release/games/who-took-it/source-revision.txt')||line.includes('whoTookIt')&&line.includes('release/dtf-build.json')));
assert.equal(expected.length,4);
const root=mkdtempSync(join(tmpdir(),'who-took-it-contract-'));
const write=(file,data)=>{const target=join(root,file);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,data);};
const run=(check=false)=>spawnSync(process.execPath,[script,...(check?['--check']:[])],{cwd:root,encoding:'utf8'});
const count=(text,line)=>text.split('\n').filter(value=>value===line).length;
try {
  write(revisionPath,revision);
  for(const variant of ['reordered','missing-one','missing-all','next-step-only','duplicate-anchor']){
    let fixture=workflow;
    if(variant==='reordered'){
      // Put the assertions directly after the anchor, with a separate harmless
      // release assertion between them, so their relative order changes.
      for(const line of expected)fixture=fixture.replace(line+'\n','');
      fixture=fixture.replace(anchor,anchor+expected.slice().reverse().join('\n')+'\n');
    } else if(variant==='missing-one')fixture=fixture.replace(expected[1]+'\n','');
    else if(variant==='missing-all'||variant==='next-step-only'){
      for(const line of expected)fixture=fixture.replace(line+'\n','');
      if(variant==='next-step-only')fixture+='\n      - name: Unrelated fixture\n        run: |\n'+expected.join('\n')+'\n';
    } else fixture=fixture.replace(anchor,anchor+anchor);
    write(workflowPath,fixture);
    const initial=run(true);
    if(variant==='duplicate-anchor'){assert.notEqual(initial.status,0);continue;}
    assert.equal(initial.status,variant==='reordered'?0:1,variant+': initial check');
    assert.equal(readFileSync(join(root,workflowPath),'utf8'),fixture,'--check must not write');
    const result=run();assert.equal(result.status,0,result.stderr);
    const repaired=readFileSync(join(root,workflowPath),'utf8');
    if(variant==='reordered')assert.equal(repaired,fixture);
    const offset=repaired.indexOf(anchor)+anchor.length;
    const tail=repaired.slice(offset);
    const end=tail.search(/^      -\s/m);
    const step=end<0?tail:tail.slice(0,end);
    for(const line of expected)assert.equal(count(step,line),1,variant+' missing or duplicate guard');
    assert.equal(run(true).status,0,variant+' check after repair');
    assert.equal(run().status,0,variant+' second run');
    assert.equal(readFileSync(join(root,workflowPath),'utf8'),repaired,variant+' idempotence');
  }
  console.log('Who Took It release guard reconciliation: 5 cases passed.');
} finally {rmSync(root,{recursive:true,force:true});}
