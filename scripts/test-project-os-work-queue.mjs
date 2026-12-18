#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const validator=path.resolve('scripts/validate-project-os-work-queue.mjs');
const base={
 schemaVersion:1,
 items:[{
  workItemId:'a',project:'platform',ownerRepo:'dtfgenetics/Thc',
  state:'queued',dependencies:[],acceptanceCriteria:[{id:'x',status:'pending'}],
  branch:null,lease:null
 }]
};
function run(name,mutate,expectOk,expectedError){
 const q=structuredClone(base); mutate(q);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'project-os-queue-'));
 const file=path.join(dir,'queue.json'); fs.writeFileSync(file,JSON.stringify(q));
 const r=spawnSync(process.execPath,[validator,file],{encoding:'utf8',env:{...process.env,PROJECT_OS_NOW:'2026-10-06T02:30:00Z'}});
 fs.rmSync(dir,{recursive:true,force:true});
 const ok=r.status===0;
 if(ok!==expectOk||(!expectOk&&r.status!==1)||(expectedError&&!r.stderr.includes(expectedError))){
  console.error(name+' failed expectation\nstdout: '+r.stdout+'\nstderr: '+r.stderr);
  process.exitCode=1;
 } else console.log('ok - '+name);
}
function done(q,project='platform'){
 const a=q.items[0];a.state='done';a.project=project;
 a.acceptanceCriteria=[{id:'x',status:'passed',evidence:'functional test evidence'}];
 a.deployment={state:'not_applicable',fingerprint:null,verifiedAt:null};
 a.tests=[{name:'functional',status:'passed',evidence:'test run 123'}];
 return a;
}
function deployed(q){
 const a=done(q,'games');
 a.deployment={state:'verified_live',fingerprint:'build-123',verifiedAt:'2026-10-06T02:29:00Z'};
 return a;
}
function addB(q){const b=structuredClone(q.items[0]);b.workItemId='b';q.items.push(b);return b}
run('valid queued item',()=>{},true);
run('duplicate work ids',q=>q.items.push(structuredClone(q.items[0])),false,'duplicate workItemId');
run('active branch collision',q=>{
 q.items[0].state='review'; q.items[0].branch='work/x';addB(q);
},false,'active branch collision');
run('same branch across repositories',q=>{
 q.items[0].state='review';q.items[0].branch='work/x';addB(q).ownerRepo='dtfgenetics/Tools';
},true);
run('same branch across owner repository case variants',q=>{
 q.items[0].state='review';q.items[0].branch='work/x';addB(q).ownerRepo='DTFGENETICS/thc';
},false,'active branch collision');
run('invalid owner repository',q=>{q.items[0].ownerRepo='Thc'},false,'invalid project/ownerRepo');
run('invalid branch value',q=>{q.items[0].branch=123},false,'invalid branch');
run('malformed lease',q=>{q.items[0].state='claimed';q.items[0].lease=[]},false,'lease must be an object');
run('false lease cannot count as absent',q=>{q.items[0].lease=false},false,'lease must be an object');
run('expired active lease',q=>{
 q.items[0].state='in_progress'; q.items[0].branch='work/a';
 q.items[0].lease={worker:'agent-a',expiresAt:'2026-10-06T02:29:59Z'};
},false,'expired lease');
run('fresh active lease',q=>{
 q.items[0].state='in_progress'; q.items[0].branch='work/a';
 q.items[0].lease={worker:'agent-a',expiresAt:'2026-10-06T03:30:00Z'};
},true);
run('done with unmet acceptance',q=>{q.items[0].state='done';},false,'unmet acceptance');
run('valid dependency chain',q=>{addB(q).dependencies=['a']},true);
run('self dependency',q=>{q.items[0].dependencies=['a']},false,'dependency cycle');
run('mutual dependency',q=>{addB(q).dependencies=['a'];q.items[0].dependencies=['b']},false,'dependency cycle');
run('missing dependency',q=>{q.items[0].dependencies=['missing']},false,'missing dependency');
run('duplicate dependency',q=>{addB(q).dependencies=['a','a']},false,'duplicate dependency');
run('malformed dependencies',q=>{q.items[0].dependencies={}},false,'missing dependencies');
run('malformed queue',q=>{q.items={}},false,'items must be an array');
run('valid infrastructure completion',q=>{done(q)},true);
run('valid application completion',q=>{deployed(q)},true);
run('application cannot waive deployment',q=>{done(q,'tools')},false,'done without verified deployment');
run('pending deployment',q=>{deployed(q).deployment.state='pending'},false,'done without verified deployment');
run('missing acceptance evidence',q=>{done(q).acceptanceCriteria[0].evidence=' '},false,'without acceptance evidence');
run('missing fingerprint',q=>{deployed(q).deployment.fingerprint=' '},false,'missing fingerprint');
run('missing verification time',q=>{deployed(q).deployment.verifiedAt=null},false,'invalid deployment verification timestamp');
run('future verification time',q=>{deployed(q).deployment.verifiedAt='2026-10-07T00:00:00Z'},false,'invalid deployment verification timestamp');
run('unresolved completion blocker',q=>{done(q).blocker='unresolved'},false,'unresolved blocker');
run('completed item with lease',q=>{done(q).lease={worker:'a',expiresAt:'2026-10-07T00:00:00Z'}},false,'done with active lease');
function pr(a){a.pullRequest=123;a.headSha='a'.repeat(40);a.state='review';return a}
run('active PR collision',q=>{pr(q.items[0]);addB(q)},false,'active pull request collision');
run('same PR number across repositories',q=>{pr(q.items[0]);addB(q).ownerRepo='dtfgenetics/Tools'},true);
run('historical PR reuse',q=>{const a=pr(q.items[0]);const b=addB(q);b.state='superseded'},true);
run('invalid PR number',q=>{pr(q.items[0]).pullRequest=0},false,'invalid pull request number');
run('short head SHA',q=>{pr(q.items[0]).headSha='abc123'},false,'missing exact head SHA');
run('missing head SHA',q=>{pr(q.items[0]).headSha=null},false,'missing exact head SHA');
run('duplicate criterion ID',q=>{q.items[0].acceptanceCriteria.push({id:'x',status:'pending'})},false,'duplicate acceptance criterion');
run('missing criterion ID',q=>{delete q.items[0].acceptanceCriteria[0].id},false,'missing acceptance criterion id');
run('partial acceptance without evidence',q=>{q.items[0].acceptanceCriteria[0].status='passed'},false,'accepted criterion without evidence');
run('expired review lease',q=>{q.items[0].state='review';q.items[0].lease={worker:'a',expiresAt:'2026-10-06T02:29:00Z'}},false,'expired lease');
run('queued item with lease',q=>{q.items[0].lease={worker:'a',expiresAt:'2026-10-06T03:30:00Z'}},false,'inactive state has lease');
run('blank lease worker',q=>{q.items[0].state='claimed';q.items[0].lease={worker:' ',expiresAt:'2026-10-06T03:30:00Z'}},false,'lease missing worker');
run('invalid criterion status',q=>{q.items[0].acceptanceCriteria[0].status='typo'},false,'invalid acceptance criterion status');
run('invalid test collection',q=>{q.items[0].tests={}},false,'tests must be an array');
run('invalid test status',q=>{q.items[0].tests=[{name:'CI',status:'success'}]},false,'invalid test status');
run('missing test name',q=>{q.items[0].tests=[{status:'pending'}]},false,'missing test name');
run('duplicate test names',q=>{done(q).tests.push({name:'functional',status:'pending'})},false,'duplicate test name');
run('passed test without evidence',q=>{done(q).tests[0].evidence=' '},false,'passed test without evidence');
run('done without tests',q=>{done(q).tests=[]},false,'done without passing test evidence');
run('skipped test alone cannot prove completion',q=>{done(q).tests[0].status='skipped'},false,'done without passing test evidence');
run('optional skipped test with passing evidence',q=>{done(q).tests.push({name:'optional',status:'skipped'})},true);
run('done with failed test',q=>{done(q).tests.push({name:'security',status:'failed'})},false,'done with unresolved test result');
run('done with running test',q=>{done(q).tests.push({name:'security',status:'running'})},false,'done with unresolved test result');
run('done with unfinished dependency',q=>{const b=addB(q);done(q).dependencies=['b'];b.state='queued'},false,'done with unfinished dependency');
run('done with completed dependency',q=>{done(q);addB(q).dependencies=['a']},true);
run('queued work may have unfinished dependency',q=>{addB(q).dependencies=['a']},true);
if(process.exitCode) process.exit(process.exitCode);
console.log('Project OS work queue fixture tests passed');
await import('./test-project-os-queue-status.mjs');
await import('./test-project-os-pr-observations.mjs');
await import('./test-project-os-pr-overlap.mjs');
