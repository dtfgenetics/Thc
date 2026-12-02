import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReadyOptions, runReadyJob, observeReadyJob } from './run-ready-orchestrator-job.mjs';
const config = { controlRepository: 'dtfgenetics/Thc' };
const options = () => parseReadyOptions([], config);
function harness(claims = []) {
  const calls = [];
  return { calls, dependencies: { controlRoot: '/control', run: async (file,args,extra) => { calls.push({ file,args,extra }); return { code: 0, stdout: JSON.stringify({ ok: true, repo: config.controlRepository, plannedClaims: claims }) }; }, cycle: async selected => { calls.push({ selected }); return { state: 'dry-run' }; } } };
}
test('defaults are read-only one-job bounded options from control configuration', () => {
  assert.equal(options().execute, false);
  assert.equal(options().timeoutMinutes, 45);
  for (const input of [['--issue=7'],['--resume'],['--all'],['--timeout-minutes=999'],['--repo=other/repo']]) assert.throws(() => parseReadyOptions(input,config));
});
test('empty existing plan is explicit idle without running a cycle or claiming leases', async () => {
  const h = harness();
  assert.equal((await runReadyJob(options(),h.dependencies)).state,'idle');
  assert.equal(h.calls.length,1);
  assert.deepEqual(h.calls[0].args.slice(-1),['plan']);
  assert.equal(h.calls[0].extra.env.GITHUB_REPOSITORY,config.controlRepository);
});
test('scheduler priority order selects exactly its first candidate and cycle validates eligibility', async () => {
  const h = harness([{issueNumber:99},{issueNumber:1}]);
  const result = await runReadyJob({...options(),execute:true},h.dependencies);
  assert.equal(result.selectedIssue,99);
  assert.equal(h.calls.filter(call=>call.selected).length,1);
  assert.equal(h.calls[1].selected.issue,99);
  assert.equal(h.calls[1].selected.execute,true);
});
test('default cycle invocation stays a read-only preview',async()=>{
  const h=harness([{issueNumber:7}]);
  assert.equal((await runReadyJob(options(),h.dependencies)).state,'preview');
  assert.equal(h.calls[1].selected.execute,false);
});
test('plan/cycle failure or ambiguous candidates surfaces once without retries or replacement',async()=>{
  const h=harness([{issueNumber:7}]);let count=0;
  h.dependencies.cycle=async()=>{count++;throw Error('eligibility changed');};
  await assert.rejects(runReadyJob({...options(),execute:true},h.dependencies),/eligibility changed/);
  assert.equal(count,1);
  const duplicate=harness([{issueNumber:7},{issueNumber:7}]);
  await assert.rejects(runReadyJob(options(),duplicate.dependencies),/uniquely/);
  const failed=harness();failed.dependencies.run=async()=>({code:1,stderr:'auth missing'});
  await assert.rejects(runReadyJob(options(),failed.dependencies),/auth missing/);
});
test('runtime PATH is explicit CLI metadata and parsing never mutates process environment',()=>{
  const before=process.env.PATH;
  const result=parseReadyOptions(['--runtime-path=/bin:/tools','--status-file=/private/status.json'],config);
  assert.equal(result.runtimePath,'/bin:/tools');
  assert.ok(result.statusFile.endsWith('status.json'));
  assert.equal(process.env.PATH,before);
  assert.throws(()=>parseReadyOptions(['--runtime-path'],config),/Invalid/);
});
test('observations record running then idle or exact candidate readiness without private output',async()=>{
  for(const [result,state] of [[{state:'idle'},'idle'],[{state:'cycle-returned',selectedIssue:7,outcome:{state:'ready-for-verification',candidate:{stdout:'PRIVATE'},publication:{head:'abc',prNumber:9,prUrl:'https://github.com/o/r/pull/9'}}},'ready-for-verification']]){
    const receipts=[];
    const receipt=await observeReadyJob({...options(),execute:true},{writeStatus:value=>receipts.push(value),job:async()=>result});
    assert.deepEqual(receipts.map(item=>item.state),['running',state]);
    assert.equal(receipt.state,state);
    assert.doesNotMatch(JSON.stringify(receipts),/PRIVATE|stdout|candidate/);
  }
});
test('failure receipt is sanitized and original failure still surfaces without retries',async()=>{
  const receipts=[];
  await assert.rejects(observeReadyJob(options(),{writeStatus:value=>receipts.push(value),job:async()=>{throw Error('PRIVATE STDERR');}}),/PRIVATE STDERR/);
  assert.deepEqual(receipts.map(item=>item.state),['running','failed']);
  assert.doesNotMatch(JSON.stringify(receipts),/PRIVATE STDERR/);
});
