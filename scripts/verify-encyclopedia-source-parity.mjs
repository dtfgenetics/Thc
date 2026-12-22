#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {discoverEncyclopediaVolumes,readCanonicalEncyclopediaLessons} from './lib/encyclopedia-canonical-lessons.mjs';
import {loadEncyclopediaRegistry} from './lib/encyclopedia-registry.mjs';
import {compareEncyclopediaParity,compareSourceRegisters,compareReconciliationMetadata} from './lib/encyclopedia-source-parity.mjs';

const root=process.cwd();
const canonical=process.argv[2];
const explicitSha=process.argv[3];
if(!canonical||process.argv.length>4)throw new Error('Usage: node scripts/verify-encyclopedia-source-parity.mjs CANONICAL_CHECKOUT [EXPECTED_CANDIDATE_SHA]');
const pinPath='site/wordpress/education/encyclopedia-deployment-target.json';
const pin=JSON.parse(fs.readFileSync(path.join(root,pinPath),'utf8'));
const expected=explicitSha??pin.sourceSha;
if(!/^[a-f0-9]{40}$/.test(expected))throw new Error('Expected full canonical SHA');
const git=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const canonicalRoot=path.resolve(canonical);
if(canonicalRoot===root)throw new Error('Canonical checkout must be separate from integration checkout');
if(git(canonicalRoot,['rev-parse','HEAD'])!==expected)throw new Error('Canonical checkout does not match expected SHA '+expected);
if(git(canonicalRoot,['status','--porcelain','--untracked-files=all','--','content/encyclopedia']))throw new Error('Canonical content checkout is dirty');
if(git(root,['status','--porcelain','--untracked-files=all','--','content/encyclopedia',pinPath]))throw new Error('Integration content or deployment pin checkout is dirty');
const integrationSha=git(root,['rev-parse','HEAD']);
const integrationRegistry=loadEncyclopediaRegistry(root);
const canonicalRegistry=loadEncyclopediaRegistry(canonicalRoot);
if(integrationRegistry.coreCount!==420||canonicalRegistry.coreCount!==420)throw new Error('Protected 420-lesson registry required in both checkouts');
const ids=integrationRegistry.entries.map(row=>row.id);
const canonicalIds=new Set(canonicalRegistry.entries.map(row=>row.id));
const registryDifferences={missing:ids.filter(id=>!canonicalIds.has(id)),extra:[...canonicalIds].filter(id=>!ids.includes(id))};
const canonicalLessons=readCanonicalEncyclopediaLessons(canonicalRoot);
const integrationLessons=readCanonicalEncyclopediaLessons(root);
const lessons=compareEncyclopediaParity(canonicalLessons,integrationLessons,ids);
const reconciliation=compareReconciliationMetadata(canonicalLessons,integrationLessons,canonicalRegistry.entries,integrationRegistry.entries);
function sources(dir){
  const rows=[];
  for(const volume of discoverEncyclopediaVolumes(dir)){
    const file=path.join(dir,'content','encyclopedia',volume.name,'source-register.json');
    if(!fs.existsSync(file))throw new Error('Missing source register '+file);
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(!Array.isArray(data.sources))throw new Error('Invalid source register '+file);
    rows.push(...data.sources);
  }
  return rows;
}
const sourceRegisters=compareSourceRegisters(sources(canonicalRoot),sources(root));
const passed=lessons.passed&&sourceRegisters.passed&&!registryDifferences.missing.length&&!registryDifferences.extra.length;
if(git(root,['rev-parse','HEAD'])!==integrationSha||git(root,['status','--porcelain','--untracked-files=all','--','content/encyclopedia',pinPath]))throw new Error('Integration checkout changed during parity audit');
if(git(canonicalRoot,['rev-parse','HEAD'])!==expected||git(canonicalRoot,['status','--porcelain','--untracked-files=all','--','content/encyclopedia']))throw new Error('Canonical checkout changed during parity audit');
const report={expectedCanonicalSha:expected,pinnedCanonicalSha:pin.sourceSha,mode:explicitSha?'candidate':'pinned',integrationSha,integrationContentDirty:false,registryDifferences,lessons,sourceRegisters,reconciliation,passed};
fs.mkdirSync(path.join(root,'data'),{recursive:true});
fs.writeFileSync(path.join(root,'data','encyclopedia-source-parity-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
if(!passed)process.exitCode=1;
