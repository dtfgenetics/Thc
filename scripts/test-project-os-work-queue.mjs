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
if(process.exitCode) process.exit(process.exitCode);
console.log('Project OS work queue fixture tests passed');
