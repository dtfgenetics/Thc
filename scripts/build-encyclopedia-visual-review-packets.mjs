#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { inspectApprovedVisual } from './lib/encyclopedia-approved-visuals.mjs';

const root=process.cwd();
const batchesDir=path.join(root,'content','encyclopedia','visual-production-batches');
const outDir=path.join(root,'review','encyclopedia-visuals');
const pre=JSON.parse(fs.readFileSync(path.join(root,'data','encyclopedia-visual-machine-preflight.json'),'utf8'));
const promoPath=path.join(root,'data','encyclopedia-visual-promotion-manifest.json');
const promo=fs.existsSync(promoPath)?JSON.parse(fs.readFileSync(promoPath,'utf8')):{items:[]};
const evidence=JSON.parse(fs.readFileSync(path.join(root,'data','encyclopedia-evidence-tracking.json'),'utf8'));
const evidenceById=new Map((evidence.lessons||[]).map(x=>[x.id,x]));
const preById=new Map((pre.candidates||[]).map(x=>[x.visualTaskId,x]));
const promoById=new Map((promo.items||[]).map(x=>[x.visualTaskId,x]));

fs.mkdirSync(outDir,{recursive:true});

const reviewKey=item=>item.visualTaskId||(item.lessonId&&item.visualRole&&item.visualOrdinal?`${item.lessonId}:${item.visualRole}:${item.visualOrdinal}`:item.targetRepositoryPath||`${item.lessonId}:legacy:0`);
const candidateHash=item=>{
  const actual=inspectApprovedVisual(root,{...item,repositoryPath:item.targetRepositoryPath});
  return actual.exists&&actual.pngSignatureValid?actual.digest:null;
};
const preservedReviewInputByTask=new Map();
const plannedFiles=new Map();
const stage=(name,bytes)=>{if(plannedFiles.has(name))throw new Error('Duplicate review output '+name);plannedFiles.set(name,bytes);};
for(const file of fs.readdirSync(outDir).filter(x=>/^(?:batch-\d{3,}|produced-review-\d{3,})\.json$/i.test(x))){
  const prior=JSON.parse(fs.readFileSync(path.join(outDir,file),'utf8'));
  for(const item of prior.items||[]){
    const reviewInput=item.reviewInput||{};
    const hasReviewerInput=Object.values(reviewInput).some(value=>value!==null&&value!=='');
    if(hasReviewerInput){
      const key=reviewKey(item);
      if(preservedReviewInputByTask.has(key))throw new Error('Duplicate existing reviewer input '+key);
      if(!preById.has(key))throw new Error('Existing reviewer input has no current task '+key+'; reconcile it before regeneration.');
      preservedReviewInputByTask.set(key,reviewInput);
    }
  }
}

const priorFiles=fs.readdirSync(outDir).filter(file=>/^(?:batch-\d{3,}|produced-review-\d{3,})\.(?:json|md)$/i.test(file));

const batchFiles=fs.readdirSync(batchesDir).filter(x=>/^batch-\d{3,}\.json$/i.test(x)).sort();
const index=[];
const covered=new Set();

for(const file of batchFiles){
  const batch=JSON.parse(fs.readFileSync(path.join(batchesDir,file),'utf8'));
  const rows=(batch.items||[]).map(item=>{
    if(covered.has(reviewKey(item)))throw new Error('Duplicate review task '+reviewKey(item));
    covered.add(reviewKey(item));
    const p=preById.get(reviewKey(item));
    if(!p) throw new Error('Missing preflight task '+reviewKey(item));
    const ev=evidenceById.get(item.lessonId)||{};
    const promotion=promoById.get(reviewKey(item))||{};
    return {
      lessonId:item.lessonId,
      visualTaskId:item.visualTaskId||`${item.lessonId}:${item.visualRole||'legacy'}:${item.visualOrdinal||0}`,
      visualRole:item.visualRole||null,
      visualOrdinal:item.visualOrdinal||null,
      title:item.title,
      visualFamily:item.visualFamily,
      purpose:item.purpose,
      targetRepositoryPath:item.targetRepositoryPath,
      candidateSha256:candidateHash(item),
      machineChecks:p.machineChecks||{},
      machinePreflightPassed:Boolean(p.machinePreflightPassed),
      evidence:{
        claimEvidenceCount:Number(ev.evidence?.claimEvidenceCount||0),
        authoritativeSourceIds:ev.evidence?.authoritativeSourceIds||[],
        claimEvidenceIds:ev.evidence?.claimEvidenceIds||[],
        reviewState:ev.evidence?.reviewState||null
      },
      reviewInput:preservedReviewInputByTask.get(reviewKey(item))||{
        decision:null,
        reviewedSha256:null,
        reviewerId:null,
        reviewerName:null,
        reviewedAt:null,
        reviewNotes:null,
        scienceAccuracy:null,
        labelingAccuracy:null,
        misconceptionSafety:null,
        accessibilityQuality:null,
        provenanceRights:null,
        responsiveLegibility:null
      },
      currentPromotionEligible:Boolean(promotion.promotionEligible)
    };
  });

  const packet={
    schemaVersion:'1.0.0',
    batchId:batch.batchId,
    packetType:'independent-review-input',
    boundary:'Reviewer fields must be completed by a real independent reviewer. Blank fields are intentional and must never be auto-filled.',
    decisionValues:['approved','changes_requested','rejected'],
    booleanReviewFields:['scienceAccuracy','labelingAccuracy','misconceptionSafety','accessibilityQuality','provenanceRights','responsiveLegibility'],
    items:rows
  };
  const num=String(batch.batchId).match(/(\d+)$/)?.[1]||'000';
  stage(`batch-${num}.json`,JSON.stringify(packet,null,2)+'\n');

  const md=[
    `# ${batch.batchId} — Independent Visual Review Packet`,
    '',
    '> Reviewer identity, timestamp, decision, and notes must be entered by a real reviewer. This packet does not authorize publication.',
    '',
    ...rows.flatMap((row,i)=>[
      `## ${i+1}. ${row.lessonId} — ${row.title}`,
      '',
      `- Family: ${row.visualFamily}`,
      `- Purpose: ${row.purpose}`,
      `- Candidate target: ${row.targetRepositoryPath}`,
      `- Machine preflight: **${row.machinePreflightPassed?'PASS':'FAIL'}**`,
      `- Claim evidence records: **${row.evidence.claimEvidenceCount}**`,
      `- Evidence IDs: ${row.evidence.claimEvidenceIds.join(', ')||'(none)'}`,
      `- Authoritative source IDs: ${row.evidence.authoritativeSourceIds.join(', ')||'(traceable controlled references used; see evidence records)'}`,
      '',
      'Reviewer checklist:',
      '- [ ] Science/mechanism is accurate within stated scope',
      '- [ ] Labels are accurate and unambiguous',
      '- [ ] Visual does not reinforce a known misconception',
      '- [ ] Alt/caption/accessibility treatment is adequate',
      '- [ ] Provenance/rights are acceptable',
      '- [ ] Text and labels remain legible responsively',
      '',
      'Decision: approved / changes_requested / rejected',
      'Reviewer ID:',
      'Reviewer name:',
      'Reviewed at (ISO 8601):',
      'Review notes:',
      ''
    ])
  ].join('\n');
  stage(`batch-${num}.md`,md+'\n');
  index.push({batchId:batch.batchId,json:`review/encyclopedia-visuals/batch-${num}.json`,markdown:`review/encyclopedia-visuals/batch-${num}.md`,itemCount:rows.length});
}
const producedRows=(pre.candidates||[]).filter(item=>item.candidateAssetPresent===true&&!covered.has(reviewKey(item))).map(item=>{
  const ev=evidenceById.get(item.lessonId)||{};
  const promotion=promoById.get(reviewKey(item))||{};
  return {
    lessonId:item.lessonId,visualTaskId:reviewKey(item),visualRole:item.visualRole,visualOrdinal:item.visualOrdinal,title:item.title,visualFamily:item.visualFamily,purpose:item.productionBrief||item.purpose,
    targetRepositoryPath:item.targetRepositoryPath,candidateSha256:candidateHash(item),candidateAssetPaths:[item.targetRepositoryPath],candidateCount:1,
    machineChecks:item.machineChecks||{},machinePreflightPassed:Boolean(item.machinePreflightPassed),
    teachingIntent:item.teachingIntent,altTextDraft:item.altTextDraft,captionDraft:item.captionDraft,requiredLabels:item.requiredLabels,accuracyRequirements:item.accuracyRequirements,misconceptionGuards:item.misconceptionGuards,sourceAnchors:item.sourceAnchors,
    evidence:{claimEvidenceCount:Number(ev.evidence?.claimEvidenceCount||0),authoritativeSourceIds:ev.evidence?.authoritativeSourceIds||[],claimEvidenceIds:ev.evidence?.claimEvidenceIds||[],reviewState:ev.evidence?.reviewState||null},
    reviewInput:preservedReviewInputByTask.get(reviewKey(item))||{decision:null,reviewedSha256:null,reviewerId:null,reviewerName:null,reviewedAt:null,reviewNotes:null,scienceAccuracy:null,labelingAccuracy:null,misconceptionSafety:null,accessibilityQuality:null,provenanceRights:null,responsiveLegibility:null},
    currentPromotionEligible:Boolean(promotion.promotionEligible)
  };
});
const reviewBatchSize=24;
for(let start=0;start<producedRows.length;start+=reviewBatchSize){
  const items=producedRows.slice(start,start+reviewBatchSize);
  const num=String(Math.floor(start/reviewBatchSize)+1).padStart(3,'0');
  const packet={schemaVersion:'1.0.0',batchId:'ENC-VIS-PRODUCED-REVIEW-'+num,packetType:'existing-raster-independent-review-input',boundary:'These existing rasters remain unapproved. A real independent reviewer must enter identity, timestamp, decision, notes and controlled checks.',decisionValues:['approved','changes_requested','rejected'],booleanReviewFields:['scienceAccuracy','labelingAccuracy','misconceptionSafety','accessibilityQuality','provenanceRights','responsiveLegibility'],items};
  const filename='produced-review-'+num;
  stage(filename+'.json',JSON.stringify(packet,null,2)+'\n');
  const md=['# Existing Raster Candidates — Independent Review Packet '+num,'','These assets are not publication-approved. Review each exact raster independently.','',...items.flatMap((row,i)=>[
    '## '+(i+1)+'. '+row.visualTaskId+' — '+row.title,'',
    '- Candidate: '+row.targetRepositoryPath,
    '- Candidate SHA-256: '+(row.candidateSha256||'(not available)'),
    'Reviewer must explicitly record the reviewed SHA-256 in reviewInput.reviewedSha256.',
    '- Machine preflight: '+(row.machinePreflightPassed?'PASS':'FAIL'),
    '- Teaching intent: '+(row.teachingIntent||''),
    '- Alt text: '+(row.altTextDraft||''),
    '- Caption: '+(row.captionDraft||''),
    '- Source anchors: '+(row.sourceAnchors||[]).join(' | '),
    '- Claim evidence records: '+row.evidence.claimEvidenceCount,
    '', 'Decision: approved / changes_requested / rejected','Reviewer ID:','Reviewer name:','Reviewed at (ISO 8601):','Review notes:',''
  ])].join('\n');
  stage(filename+'.md',md.trimEnd()+'\n');
  index.push({batchId:packet.batchId,json:'review/encyclopedia-visuals/'+filename+'.json',markdown:'review/encyclopedia-visuals/'+filename+'.md',itemCount:items.length});
}
const total=index.reduce((n,x)=>n+x.itemCount,0);
if(total!==(pre.candidates||[]).length)throw new Error('Review packet coverage differs from canonical preflight: '+total+' vs '+(pre.candidates||[]).length);
// Plan every packet before replacing existing reviewer records. A malformed
// input or missing task must never erase previously recorded review evidence.
const uniqueTasks=new Set([...covered,...producedRows.map(reviewKey)]);
if(uniqueTasks.size!==total||uniqueTasks.size!==preById.size)throw new Error('Review packet identities do not match canonical preflight');
for(const key of preservedReviewInputByTask.keys())if(!uniqueTasks.has(key))throw new Error('Reviewer input would be lost: '+key);
stage('index.json',JSON.stringify({schemaVersion:'1.0.0',batchCount:index.length,candidateCount:total,existingRasterReviewCount:producedRows.length,productionBriefReviewCount:total-producedRows.length,batches:index},null,2)+'\n');
for(const [name,bytes] of plannedFiles)fs.writeFileSync(path.join(outDir,name+'.tmp'),bytes);
for(const name of plannedFiles.keys())fs.renameSync(path.join(outDir,name+'.tmp'),path.join(outDir,name));
for(const name of priorFiles)if(!plannedFiles.has(name))fs.unlinkSync(path.join(outDir,name));
console.log(`Built ${index.length} independent-review packets covering ${total} visual candidates/briefs, including ${producedRows.length} existing raster candidates; preserved reviewer input for ${preservedReviewInputByTask.size} visual task(s).`);
