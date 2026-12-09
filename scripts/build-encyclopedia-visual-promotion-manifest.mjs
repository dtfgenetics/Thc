#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { inspectApprovedVisual } from './lib/encyclopedia-approved-visuals.mjs';
import { exactReviewHash } from './lib/encyclopedia-visual-review-binding.mjs';

const root=process.cwd();
const preflightPath=path.join(root,'data','encyclopedia-visual-machine-preflight.json');
const reviewPath=path.join(root,'data','encyclopedia-independent-review-manifest.json');
const outPath=path.join(root,'data','encyclopedia-visual-promotion-manifest.json');

if(!fs.existsSync(preflightPath)) throw new Error('Missing machine preflight. Run build-encyclopedia-visual-machine-preflight.mjs first.');
if(!fs.existsSync(reviewPath)) throw new Error('Missing independent review manifest.');

const preflight=JSON.parse(fs.readFileSync(preflightPath,'utf8'));
const review=JSON.parse(fs.readFileSync(reviewPath,'utf8'));
const ledgerPath=path.join(root,'data','encyclopedia-visual-review-ledger.json');
const ledger=fs.existsSync(ledgerPath)?JSON.parse(fs.readFileSync(ledgerPath,'utf8')):{visualTasks:[]};
const reviewsByTask=new Map();
for(const row of ledger.visualTasks||[]){
  if(!row.visualTaskId||reviewsByTask.has(row.visualTaskId))throw new Error('Invalid or duplicate visual review task');
  reviewsByTask.set(row.visualTaskId,row);
}
const rows=[];
const errors=[];
const seenTasks=new Set();
const controlledTarget=(candidate)=>{
  const name=`${candidate.lessonId}_${String(candidate.visualOrdinal).padStart(2,'0')}_${candidate.visualRole}.png`;
  const expected=`site/wordpress/assets/infographics/${name}`;
  return /^THC-ENC-\d{3,}$/.test(candidate.lessonId||'') && Number.isInteger(candidate.visualOrdinal) && candidate.visualOrdinal>=1 && candidate.visualOrdinal<=10 && /^[a-z0-9][a-z0-9_-]*$/i.test(candidate.visualRole||'') && candidate.targetRepositoryPath===expected;
};
const visualQueuePath=path.join(root,'content','encyclopedia','visual-production-queue-v1.json');
const visualQueue=fs.existsSync(visualQueuePath)?JSON.parse(fs.readFileSync(visualQueuePath,'utf8')):{items:[]};
const visualById=new Map((visualQueue.items||[]).map(x=>[x.lessonId,x]));

for(const candidate of preflight.candidates||[]){
  const candidateTaskId=candidate.visualTaskId||`${candidate.lessonId}:${candidate.visualRole||'legacy'}:${candidate.visualOrdinal||0}`;
  if(seenTasks.has(candidateTaskId)) errors.push(`${candidateTaskId}: duplicate preflight visual task`);
  seenTasks.add(candidateTaskId);
  const visualTask=reviewsByTask.get(candidateTaskId)||{};
  const decision=visualTask.decision;
  const reviewerId=visualTask.reviewerId;
  const reviewedAt=visualTask.reviewedAt;
  const reviewNotes=visualTask.reviewNotes;
  const reviewChecks=visualTask.checks||{};
  const controlledChecksComplete=['scienceAccuracy','labelingAccuracy','misconceptionSafety','accessibilityQuality','provenanceRights','responsiveLegibility'].every(key=>reviewChecks[key]===true);
  const reviewerEvidenceComplete=decision==='approved' && Boolean(reviewerId) && Boolean(visualTask.reviewerName) && Boolean(reviewedAt) && String(reviewNotes||'').trim().length>=40 && controlledChecksComplete;
  const queueRow=visualById.get(candidate.lessonId)||{};
  const assetPaths=Array.isArray(queueRow.canonicalAssetPaths)?queueRow.canonicalAssetPaths:[];
  const expectedTarget=String(candidate.targetRepositoryPath||'');
  const safeTarget=controlledTarget(candidate);
  if(!safeTarget) errors.push(`${candidateTaskId}: target must match controlled lesson ID, role, and ordinal filename`);
  const actual=inspectApprovedVisual(root,{...candidate,repositoryPath:expectedTarget});
  const assetPresent=safeTarget && assetPaths.includes(expectedTarget) && actual.exists && actual.pngSignatureValid;
  const hashMatched=assetPresent && visualTask.targetRepositoryPath===expectedTarget && exactReviewHash(visualTask,actual.digest);
  const eligible=Boolean(candidate.machinePreflightPassed) && reviewerEvidenceComplete && hashMatched && Number(candidate.claimEvidenceCount)>0;
  if(decision==='approved'&&!hashMatched)errors.push(candidateTaskId+': approved review SHA-256 or target differs from current raster');
  if(decision==='approved'&&!reviewerEvidenceComplete) errors.push(`${candidateTaskId}: approval is incomplete without reviewer identity, date, notes, and all six controlled review checks`);
  rows.push({
    lessonId:candidate.lessonId,
    visualTaskId:candidateTaskId,
    visualRole:candidate.visualRole||null,
    visualOrdinal:candidate.visualOrdinal||null,
    targetRepositoryPath:candidate.targetRepositoryPath,
    machinePreflightPassed:Boolean(candidate.machinePreflightPassed),
    candidateAssetPresent:assetPresent,
    controlledTargetValid:safeTarget,
    candidateAssetPaths:assetPaths,
    independentVisualReview:{
      decision:decision??null,
      reviewerId:reviewerId??null,
      reviewedAt:reviewedAt??null,
      reviewNotes:reviewNotes??null,
      reviewChecks,
      reviewedSha256:visualTask.reviewedSha256??null,
      hashMatched,
      evidenceComplete:reviewerEvidenceComplete&&hashMatched
    },
    promotionEligible:eligible,
    publicationEffect:'none'
  });
}

const output={
  schemaVersion:'1.0.0',
  artifactId:'thc-encyclopedia-visual-promotion-manifest',
  generatedBy:'scripts/build-encyclopedia-visual-promotion-manifest.mjs',
  boundary:'This manifest evaluates each visual task independently. Approval of one role never authorizes sibling visuals for the same lesson. It never writes public assets, invents reviewer evidence, or grants publication authorization; eligibility also requires the exact target raster to exist in the canonical queue/repository.',
  summary:{
    candidateCount:rows.length,
    machinePreflightPassed:rows.filter(x=>x.machinePreflightPassed).length,
    candidateAssetPresent:rows.filter(x=>x.candidateAssetPresent).length,
    externallyApprovedVisuals:rows.filter(x=>x.independentVisualReview.evidenceComplete).length,
    promotionEligible:rows.filter(x=>x.promotionEligible).length
  },
  errors,
  items:rows
};

fs.writeFileSync(outPath,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output.summary,null,2));
if(errors.length){
  console.error('Promotion manifest validation failed:');
  errors.forEach(x=>console.error(' - '+x));
  process.exit(1);
}
console.log(`Promotion gate complete: ${output.summary.promotionEligible} candidate(s) eligible. No files were published.`);
