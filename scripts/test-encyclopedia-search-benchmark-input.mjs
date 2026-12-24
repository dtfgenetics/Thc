import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

test('explicit discovery snapshot is scored; stale checkout index fails as an input error',()=>{
 const root=mkdtempSync(join(tmpdir(),'encyclopedia-benchmark-'));
 try{
  const script=fileURLToPath(new URL('./validate-encyclopedia-search-benchmark.mjs',import.meta.url));
  const fallback='site/public-route-patch/learn/encyclopedia';
  mkdirSync(join(root,fallback),{recursive:true});mkdirSync(join(root,'configuration'));
  const write=(file,value)=>writeFileSync(join(root,file),JSON.stringify(value));
  const lessons=[{id:'THC-ENC-126',title:'Example reference',part:7,aliases:['yellow leaves']}];
  write('configuration/encyclopedia-search-benchmark.json',{cases:[{query:'yellow leaves',expectedParts:[7]}]});
  // Stale artifacts can still contain enough text to reach a misleading passing score.
  write(fallback+'/encyclopedia-index.json',{schemaVersion:1,lessons});
  write('public.json',{schemaVersion:4,lessons});
  const run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:root,encoding:'utf8'});
  const stale=run();
  assert.notEqual(stale.status,0);
  assert.match(stale.stderr,/schema 1/);
  assert.match(stale.stderr,/npm run verify:encyclopedia-search-benchmark/);
  assert.doesNotMatch(stale.stdout,/cases passed/);
  const publicSnapshot=run('--index=public.json');
  assert.equal(publicSnapshot.status,0,publicSnapshot.stderr);
  assert.match(publicSnapshot.stdout,/1\/1 cases passed/);
  const invalid=run('--index=');
  assert.notEqual(invalid.status,0);
  assert.match(invalid.stderr,/Usage:/);
 }finally{rmSync(root,{recursive:true,force:true})}
});
