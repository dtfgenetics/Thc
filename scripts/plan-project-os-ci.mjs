#!/usr/bin/env node
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';

const rules=JSON.parse(fs.readFileSync('data/project-os/ci-impact-rules.json','utf8'));
const argv=process.argv.slice(2);
const arg=name=>{const i=argv.indexOf(name);return i>=0?argv[i+1]:null};
const norm=s=>String(s||'').replace(/^\.\//,'').replace(/\\/g,'/');
const matches=(file,prefix)=>{const f=norm(file),p=norm(prefix);return p.endsWith('/')?f.startsWith(p):f===p||f.startsWith(p+'/')};
let files=[];
if(arg('--files')) files=arg('--files').split(',').map(norm).filter(Boolean);
else{
  const base=arg('--base')||process.env.GITHUB_BASE_SHA;
  const head=arg('--head')||process.env.GITHUB_SHA||'HEAD';
  // Treat renames as removal plus addition so both ownership domains are checked.
  // NUL delimiters keep Git from quoting or splitting unusual filenames.
  const diff=base?execFileSync('git',['diff','--no-renames','--name-only','-z',base+'...'+head],{encoding:'utf8'}):execFileSync('git',['show','--pretty=','--no-renames','--name-only','-z',head],{encoding:'utf8'});
  files=diff.split('\0').filter(Boolean);
}
const affected=[];
const forceFull=argv.includes('--full');
const checks=new Set(rules.defaultChecks||[]);
const broad=new Set();
const nodeChecks=new Map();
for(const d of rules.domains){
  const matched=files.filter(f=>(d.paths.some(p=>matches(f,p)) || (d.pathPrefixes||[]).some(p=>f.startsWith(p))) && !(d.excludePaths||[]).some(p=>matches(f,p)));
  if(matched.length){
    affected.push({id:d.id,matchedFiles:matched});
    for(const c of d.checks||[]) if(!forceFull||c!=='verify:project-os-editorial') checks.add(c);
    for(const args of d.nodeChecks||[]) nodeChecks.set(JSON.stringify(args),args);
    for(const c of d.broadChecks||[]) broad.add(c);
  }
}
const unknownWorkflow=files.some(f=>f.startsWith('.github/workflows/') && !(rules.repositoryControlWorkflows||[]).includes(f));
const packageChange=files.includes('package.json')||files.includes('package-lock.json');
// Unknown paths must not silently receive only the default queue check.
// Include mixed changes, not just changes where no domain matched.
const classifiedFiles=new Set(affected.flatMap(d=>d.matchedFiles));
const unclassifiedFiles=[...new Set(files.filter(f=>!classifiedFiles.has(f)))].sort();
const full=forceFull||affected.length>=3||affected.some(d=>d.id==='deployment'||d.id==='shared-ui')||packageChange||unknownWorkflow||unclassifiedFiles.length>0;
if(forceFull){
  broad.delete('verify:project-os-software');
  broad.add('verify:project-os');
}else if(unknownWorkflow||packageChange||unclassifiedFiles.length){
  broad.add('verify:project-os-software');
}
const narrowChecks=[...checks].sort();
const broadChecks=full?[...broad].sort():[];
const rootDependencies=new Set(rules.workspaceInstallChecks||[]);
const requiresInstall=stageChecks=>stageChecks.some(check=>rootDependencies.has(check));
const installDependencies={narrow:requiresInstall(narrowChecks),broad:requiresInstall(broadChecks)};
const result={schemaVersion:1,changedFiles:files,unclassifiedFiles,affectedDomains:affected,fullValidation:full,installDependencies,nodeChecks:[...nodeChecks.values()],narrowChecks,broadChecks,checks:[...new Set([...narrowChecks,...broadChecks])]};
console.log(JSON.stringify(result,null,2));
