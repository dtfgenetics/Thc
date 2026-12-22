import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'enc-depth-'));
const script=fileURLToPath(new URL('./validate-encyclopedia-changed-depth.mjs',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:dir,stdio:'pipe'});
const file='content/encyclopedia/volume-01/lessons/thc-enc-001.json';
const write=(p,v)=>{fs.mkdirSync(path.dirname(path.join(dir,p)),{recursive:true});fs.writeFileSync(path.join(dir,p),JSON.stringify(v));};
const commit=()=>{git('add','.');git('commit','-m','fixture');};
const run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:dir,encoding:'utf8',env:{...process.env,GITHUB_BASE_REF:'',ENCYCLOPEDIA_CHANGED_FILES:file}});
try {
 git('init');git('config','user.email','test@example.invalid');git('config','user.name','Fixture');
 write('content/encyclopedia/lesson-template.json',{});
 const lesson={id:'THC-ENC-001',coreScience:['short'],cultivationRelevance:['short'],measureAndRecord:['short'],misconceptions:['short'],evidenceLimits:['short'],sourceNotes:['short']};
 write(file,lesson);commit();
 write(file,{...lesson,downloads:['workbook']});commit();
 let r=run();assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/INHERITED/);
 r=run('--all');assert.equal(r.status,1);
 write(file,{...lesson,coreScience:[]});commit();
 r=run();assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/ADVISORY/);
 r=run('--all');assert.equal(r.status,1);
 fs.rmSync(path.join(dir,file));commit();
 r=run();assert.equal(r.status,1);
 console.log('Metadata-only, strict audit and advisory depth and missing-file assertions passed');
} finally {fs.rmSync(dir,{recursive:true,force:true});}
