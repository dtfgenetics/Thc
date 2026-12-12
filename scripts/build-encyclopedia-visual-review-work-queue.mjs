#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { visualQueueAction } from './lib/encyclopedia-visual-review-projection.mjs';

const root=process.cwd();
const preflight=JSON.parse(fs.readFileSync(path.join(root,'data','encyclopedia-visual-machine-preflight.json'),'utf8'));
const promotion=JSON.parse(fs.readFileSync(path.join(root,'data','encyclopedia-visual-promotion-manifest.json'),'utf8'));
const promotionByTask=new Map();
for(const row of promotion.items||[]){
  if(!row.visualTaskId||promotionByTask.has(row.visualTaskId))throw new Error('Duplicate or invalid promotion task');
  promotionByTask.set(row.visualTaskId,row);
}
const seen=new Set();
const rows=(preflight.candidates||[]).map(row=>{
  const id=row.visualTaskId;
  if(!id||seen.has(id)||!promotionByTask.has(id))throw new Error('Missing or duplicate review task '+id);
  seen.add(id);
  const promo=promotionByTask.get(id);
  if(promo.targetRepositoryPath!==row.targetRepositoryPath||promo.lessonId!==row.lessonId)throw new Error('Promotion identity mismatch '+id);
  const action=visualQueueAction(row,promo);
  return {lessonId:row.lessonId,visualTaskId:id,visualRole:row.visualRole,visualOrdinal:row.visualOrdinal,targetRepositoryPath:row.targetRepositoryPath,title:row.title,batchId:row.batchId||null,visualFamily:row.visualFamily,machinePreflightPassed:row.machinePreflightPassed,evidenceMappingRequired:row.evidenceMappingRequired,claimEvidenceCount:row.claimEvidenceCount,independentVisualReview:promo.independentVisualReview||{},...action};
});
if(seen.size!==promotionByTask.size)throw new Error('Promotion task coverage differs from preflight');
const rankAction={repair_visual_candidate:0,complete_claim_evidence_mapping:1,produce_raster_artwork:2,perform_independent_visual_review:3,eligible_for_controlled_promotion_check:4};
rows.sort((a,b)=>rankAction[a.nextAction]-rankAction[b.nextAction]||String(a.batchId).localeCompare(String(b.batchId))||a.visualTaskId.localeCompare(b.visualTaskId));

const out={
  schemaVersion:'1.0.0',
  artifactId:'thc-encyclopedia-visual-review-work-queue',
  generatedBy:'scripts/build-encyclopedia-visual-review-work-queue.mjs',
  boundary:'This queue schedules remaining work. It never synthesizes reviewer identity, decision, notes, evidence support, or publication authorization.',
  summary:{
    candidateCount:rows.length,
    machinePreflightPassed:rows.filter(x=>x.machinePreflightPassed).length,
    evidenceMappingRequired:rows.filter(x=>x.evidenceMappingRequired).length,
    awaitingIndependentVisualReview:rows.filter(x=>x.nextAction==='perform_independent_visual_review').length,
    artworkNeeded:rows.filter(x=>x.nextAction==='produce_raster_artwork').length,
    promotionCheckEligible:rows.filter(x=>x.nextAction==='eligible_for_controlled_promotion_check').length
  },
  workQueue:rows.map((x,i)=>({rank:i+1,...x}))
};
fs.writeFileSync(path.join(root,'data','encyclopedia-visual-review-work-queue.json'),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(out.summary,null,2));
