import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./build-encyclopedia-production-readiness.mjs',import.meta.url));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'thc-readiness-'));
const id='THC-ENC-001';
const write=(p,v)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(v));};
const asset=(ordinal)=>{const repositoryPath='site/wordpress/assets/infographics/'+id+'_0'+ordinal+'_anatomy.png';const b=Buffer.from('89504e470d0a1a0a'+ordinal.toString(16).padStart(2,'0'),'hex');const f=path.join(root,repositoryPath);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,b);return {lessonId:id,approvedAssetId:'fixture-'+ordinal,repositoryPath,visualOrdinal:ordinal,visualRole:'anatomy',bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex'),assetQaStatus:'approved',publicationAuthorized:false};};
const run=(a,b,assets)=>{write('data/encyclopedia-completion-scorecard.json',{lessons:[{id,number:1,part:1,contentContractComplete:true,publicationAuthorized:a}]});write('data/encyclopedia-evidence-tracking.json',{lessons:[{id,evidence:{claimEvidenceCount:1,reviewState:'approved'},publicationState:{publicationAuthorized:b}}]});write('data/encyclopedia-visual-approved-assets.json',{assets});const result=spawnSync(process.execPath,[script],{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);return JSON.parse(fs.readFileSync(path.join(root,'data/encyclopedia-production-readiness.json'))).lessons[0];};
try {
write('content/encyclopedia/current-controlled-registry.json',{entries:[{id,number:1}]});
write('content/encyclopedia/visual-production-queue-v1.json',{items:[]});
write('data/encyclopedia-assessment-rationale-package.json',{lessons:[]});
write('data/encyclopedia-source-resolution-queue.json',{lessons:[{id,resolutionState:'source_traceable_authority_review_pending'}]});
const a=asset(1),b=asset(2);
let row=run(true,true,[a,b]);assert.equal(row.state,'release_ready');assert.equal(row.assessment.requiredForRelease,false);assert.equal(row.visual.approvedAssetCount,2);
row=run(true,false,[a,b]);assert.equal(row.publication.authorized,false);assert.ok(row.blockers.includes('publication_authorization_conflict'));
row=run(false,true,[a]);assert.equal(row.publication.authorized,false);
row=run(true,true,[a,a,{...b,sha256:'0'.repeat(64)}]);assert.equal(row.visual.approvedAssetCount,1);
row=run(true,true,[{...a,sha256:'0'.repeat(64)}]);assert.equal(row.visual.approved,false);assert.ok(row.blockers.includes('teaching_visual_not_approved'));
console.log('Readiness regression fixtures PASS');
}finally{fs.rmSync(root,{recursive:true,force:true});}

// Run the checker regression tests in CI through this existing entry point.
const checkerRegression = spawnSync(process.execPath, ["--test", fileURLToPath(new URL("./test-encyclopedia-checker-regressions.mjs", import.meta.url))], {stdio:"inherit"});
if (checkerRegression.status !== 0) process.exit(checkerRegression.status || 1);
