#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { collectVisualPreflightCandidates } from './lib/encyclopedia-visual-review-candidates.mjs';
import { isVisualBatchOutputFilename } from './lib/encyclopedia-visual-batch-identifiers.mjs';

const root=process.cwd();
const batchDir=path.join(root,'content','encyclopedia','visual-production-batches');
const outPath=path.join(root,'data','encyclopedia-visual-machine-preflight.json');
const files=fs.readdirSync(batchDir).filter(n=>isVisualBatchOutputFilename(n)&&/\.json$/i.test(n)).sort();
const queue=JSON.parse(fs.readFileSync(path.join(root,'content','encyclopedia','visual-production-queue-v1.json'),'utf8'));
const batches=files.map(file=>JSON.parse(fs.readFileSync(path.join(batchDir,file),'utf8')));
const candidates=collectVisualPreflightCandidates(queue,batches);
const rows=[];
const errors=[];
const evidencePath=path.join(root,'data','encyclopedia-evidence-tracking.json');
const evidenceData=fs.existsSync(evidencePath)?JSON.parse(fs.readFileSync(evidencePath,'utf8')):{lessons:[]};
const evidenceById=new Map((evidenceData.lessons||[]).map(x=>[x.id,x]));

for(const item of candidates){
    const checks={
      lessonId:/^THC-ENC-\d{3,}$/.test(item.lessonId||''),
      targetPath:String(item.targetRepositoryPath||'').startsWith('site/wordpress/assets/infographics/') && /\.png$/i.test(item.targetRepositoryPath||''),
      altText:String(item.altTextDraft||'').trim().length>=40 && String(item.altTextDraft||'').trim().length<=320,
      caption:String(item.captionDraft||'').trim().length>=40,
      requiredLabels:Array.isArray(item.requiredLabels)&&item.requiredLabels.length>=4&&new Set(item.requiredLabels.map(String)).size===item.requiredLabels.length,
      accuracyRequirements:Array.isArray(item.accuracyRequirements)&&item.accuracyRequirements.length>=2&&item.accuracyRequirements.every(x=>String(x).trim().length>=80),
      misconceptionGuards:Array.isArray(item.misconceptionGuards)&&item.misconceptionGuards.length>=2&&item.misconceptionGuards.every(x=>String(x).trim().length>=25),
      sourceAnchors:Array.isArray(item.sourceAnchors)&&item.sourceAnchors.length>=2&&item.sourceAnchors.every(x=>String(x).trim().length>=8),
      reviewBoundary:Object.values(item.requiredReviews||{}).every(x=>x==='pending')
    };
    const passed=Object.values(checks).every(Boolean);
    if(!passed) errors.push(...Object.entries(checks).filter(([,ok])=>!ok).map(([name])=>`${item.lessonId}: ${name}`));
    rows.push({
      lessonId:item.lessonId,
      visualTaskId:item.visualTaskId||`${item.lessonId}:${item.visualRole||'legacy'}:${item.visualOrdinal||0}`,
      visualRole:item.visualRole||null,
      visualOrdinal:item.visualOrdinal||null,
      batchId:item.batchId,
      visualStatus:item.visualStatus,
      candidateAssetPresent:item.candidateAssetPresent,
      purpose:item.purpose,
      teachingIntent:item.teachingIntent,
      productionBrief:item.productionBrief,
      altTextDraft:item.altTextDraft,
      captionDraft:item.captionDraft,
      requiredLabels:item.requiredLabels,
      accuracyRequirements:item.accuracyRequirements,
      misconceptionGuards:item.misconceptionGuards,
      sourceAnchors:item.sourceAnchors,
      title:item.title,
      visualFamily:item.visualFamily,
      targetRepositoryPath:item.targetRepositoryPath,
      machineChecks:checks,
      authoritativeSourceIds:evidenceById.get(item.lessonId)?.evidence?.authoritativeSourceIds||[],
      claimEvidenceCount:Number(evidenceById.get(item.lessonId)?.evidence?.claimEvidenceCount||0),
      evidenceMappingRequired:Number(evidenceById.get(item.lessonId)?.evidence?.claimEvidenceCount||0)===0,
      evidenceReviewState:evidenceById.get(item.lessonId)?.evidence?.reviewState||null,
      machinePreflightPassed:passed,
      independentReviewRequired:true,
      independentReviewDecision:null,
      publicationApproved:false
    });
}

const duplicateTargets=rows.map(x=>x.targetRepositoryPath).filter((v,i,a)=>a.indexOf(v)!==i);
for(const target of duplicateTargets) errors.push(`duplicate target path: ${target}`);
const output={
  schemaVersion:'1.0.0',
  artifactId:'thc-encyclopedia-visual-machine-preflight',
  generatedBy:'scripts/build-encyclopedia-visual-machine-preflight.mjs',
  boundary:'Machine checks validate structure, traceability signals, accessibility metadata presence, and review-state safety. They never grant scientific accuracy, rights clearance, independent review, or publication approval.',
  summary:{
    batchCount:files.length,
    candidateCount:rows.length,
    existingRasterCandidates:rows.filter(x=>x.candidateAssetPresent).length,
    artworkNeededCandidates:rows.filter(x=>!x.candidateAssetPresent).length,
    machinePreflightPassed:rows.filter(x=>x.machinePreflightPassed).length,
    machinePreflightFailed:rows.filter(x=>!x.machinePreflightPassed).length,
    evidenceMappingRequired:rows.filter(x=>x.evidenceMappingRequired).length,
    withClaimEvidence:rows.filter(x=>!x.evidenceMappingRequired).length,
    independentlyApproved:0,
    publicationApproved:0
  },
  errors,
  candidates:rows
};
fs.mkdirSync(path.dirname(outPath),{recursive:true});
fs.writeFileSync(outPath,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output.summary,null,2));
if(errors.length){
  console.error(`Machine visual preflight failed with ${errors.length} issue(s):`);
  for(const error of errors.slice(0,160)) console.error(' - '+error);
  process.exit(1);
}
console.log('Machine visual preflight PASS: all candidates structurally ready for independent review; none auto-approved.');
