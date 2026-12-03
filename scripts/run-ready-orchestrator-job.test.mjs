import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReadyOptions, runReadyJob, observeReadyJob, redactRunnerError } from './run-ready-orchestrator-job.mjs';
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

test('execution receipts distinguish intent, idle, preview, unknown results and confirmed execution',async()=>{
  for(const [requested,result,expected] of [
    [true,{state:'idle',executed:false},false],
    [true,{state:'cycle-returned',selectedIssue:7},null],
    [true,{state:'cycle-returned',selectedIssue:7,executed:false},false],
    [true,{state:'cycle-returned',selectedIssue:7,executed:true},true],
    [false,{state:'preview',selectedIssue:7,executed:true},false]
  ]){
    const receipts=[];
    const final=await observeReadyJob({...options(),execute:requested},{writeStatus:value=>receipts.push(value),job:async()=>result});
    assert.equal(receipts[0].executionRequested,requested);
    assert.equal(receipts[0].executed,requested ? null : false);
    assert.equal(final.executionRequested,requested);
    assert.equal(final.executed,expected);
  }
});
test('ready runner reports execution only when the cycle confirms it',async()=>{
  for(const [outcome,expected] of [[{state:'dry-run'},null],[{state:'ready-for-verification',executed:true},true],[{state:'ready-for-verification',executed:false},false]]){
    const h=harness([{issueNumber:7}]);
    h.dependencies.cycle=async()=>outcome;
    assert.equal((await runReadyJob({...options(),execute:true},h.dependencies)).executed,expected);
  }
  const idle=harness();
  assert.equal((await runReadyJob({...options(),execute:true},idle.dependencies)).executed,false);
});
test('failed requested execution never claims a completed coding run',async()=>{
  const receipts=[];
  await assert.rejects(observeReadyJob({...options(),execute:true},{writeStatus:value=>receipts.push(value),job:async()=>{throw Error('preflight failed');}}),/preflight failed/);
  assert.ok(receipts.every(value=>value.executionRequested===true&&value.executed===null));
});


test('private setup evidence retains the failed phase and selected issue while public receipts exclude diagnostics',async()=>{
  const receipts=[], evidence=[];
  const h=harness([{issueNumber:2713}]);
  h.dependencies.cycle=async(selected,{onPhase})=>{ onPhase('provision', { selectedIssue:2713, raw:'PRIVATE BODY' }); throw Error('PRIVATE provisioning failure ghp_12345678901234567890'); };
  await assert.rejects(observeReadyJob({...options(),execute:true},{writeStatus:v=>receipts.push(v),writeEvidence:v=>evidence.push(v),job:(opts,context)=>runReadyJob(opts,{...h.dependencies,...context})}),/PRIVATE provisioning/);
  assert.deepEqual(evidence.map(v=>v.phase),['starting','planning','selected','provision','provision']);
  assert.equal(evidence.at(-1).selectedIssue,2713);
  assert.match(evidence.at(-1).diagnostic,/PRIVATE provisioning failure \[REDACTED\]/);
  assert.equal(receipts.at(-1).executed,null);
  assert.equal(receipts.at(-1).selectedIssue,2713);
  assert.doesNotMatch(JSON.stringify(receipts),/PRIVATE|diagnostic|raw|ghp_/);
  assert.doesNotMatch(JSON.stringify(evidence),/PRIVATE BODY|ghp_/);
});

test('runner diagnostics redact configured credentials and token patterns before private retention',()=>{
  const secret='example-secret-value';
  const value=redactRunnerError(Error('failed '+secret+' Bearer abc123 github_pat_123abc ghp_123abc'),{SERVICE_API_KEY:secret});
  assert.doesNotMatch(value,/example-secret-value|abc123|github_pat_|ghp_/);
  assert.match(value,/REDACTED/);
  assert.equal(redactRunnerError(Error('x'.repeat(5000)),{}).length,4000);
});

test('evidence writer failure stops before selecting or dispatching work',async()=>{
  let invoked=false;const receipts=[];
  await assert.rejects(observeReadyJob({...options(),execute:true},{writeStatus:v=>receipts.push(v),writeEvidence:()=>{throw Error('disk full');},job:async()=>{invoked=true;}}),/disk full/);
  assert.equal(invoked,false);
  assert.equal(receipts.at(-1).state,'failed');
});
