#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';

const argv=process.argv.slice(2);
const filesIndex=argv.indexOf('--files');
const files=filesIndex>=0?argv[filesIndex+1]:null;
const stageIndex=argv.indexOf('--stage');
const stage=stageIndex>=0?argv[stageIndex+1]:'all';
if(!['all','narrow','broad'].includes(stage)) throw new Error('--stage must be all, narrow, or broad');
const plannerArgs=['scripts/plan-project-os-ci.mjs'];
if(files) plannerArgs.push('--files',files);
if(argv.includes('--full')) plannerArgs.push('--full');
const planned=spawnSync(process.execPath,plannerArgs,{encoding:'utf8'});
if(planned.status!==0){process.stderr.write(planned.stderr||String(planned.error||planned.signal||'Planner failed'));process.exit(planned.status??1)}
const plan=JSON.parse(planned.stdout);
// Flush the entire plan synchronously before exiting: piped stdout can truncate
// asynchronous console output on large change sets.
writeFileSync(1,JSON.stringify(plan,null,2)+'\n');
if(!argv.includes('--execute')) process.exit(0);

// Diagnostic mode collects failures within a stage; normal CI stays fail-fast.
const collect=argv.includes('--collect-failures');
const outcomes=[];
function execute(label,command,args){
  console.log('[project-os-ci] '+label);
  const started=performance.now();
  const result=spawnSync(command,args,{stdio:'inherit',shell:false});
  const status=result.status??1;
  const outcome={label,status,durationMs:Math.round(performance.now()-started),signal:result.signal??null,error:result.error?.message??null};
  outcomes.push(outcome);
  console.log('[project-os-ci] result '+JSON.stringify(outcome));
  return status;
}
function finish(){
  const failed=outcomes.filter(x=>x.status!==0);
  console.log('[project-os-ci] summary '+JSON.stringify({executed:outcomes.length,failed:failed.length,outcomes}));
  process.exitCode=failed[0]?.status??0;
}
function runStage(key){
  const commands=[];
  if(key==='narrowChecks') for(const args of plan.nodeChecks||[]) commands.push(['node '+JSON.stringify(args),process.execPath,args]);
  for(const script of plan[key]||[]) commands.push([key+': npm run '+script,'npm',['run',script]]);
  let failed=false;
  for(const command of commands){
    if(execute(...command)!==0){
      failed=true;
      if(!collect) break;
    }
  }
  return !failed;
}
const stages=stage==='all'?['narrowChecks','broadChecks']:[stage==='narrow'?'narrowChecks':'broadChecks'];
// A failed narrow stage must never advance to broad qualification.
for(const key of stages) if(!runStage(key)) break;
finish();
