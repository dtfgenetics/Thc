#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';

const root = process.cwd();
const outPath = path.join(root,'data','encyclopedia-production-readiness.json');
const registryState = loadEncyclopediaRegistry(root);

const read = p => JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const arr = v => Array.isArray(v) ? v : [];

const scorecard = read('data/encyclopedia-completion-scorecard.json');
const evidence = read('data/encyclopedia-evidence-tracking.json');
const rationales = read('data/encyclopedia-assessment-rationale-package.json');
const visuals = read('content/encyclopedia/visual-production-queue-v1.json');
const approvedVisuals = fs.existsSync(path.join(root,'data','encyclopedia-visual-approved-assets.json'))
  ? read('data/encyclopedia-visual-approved-assets.json')
  : { assets: [] };
const sourceQueue = read('data/encyclopedia-source-resolution-queue.json');
const evidencePriority = fs.existsSync(path.join(root,'data','encyclopedia-evidence-priority.json'))
  ? read('data/encyclopedia-evidence-priority.json')
  : { lessons: [] };
const practicalRegistry = fs.existsSync(path.join(root,'content','encyclopedia','downloads','registry.json'))
  ? read('content/encyclopedia/downloads/registry.json')
  : { resources: [] };

const byId = rows => new Map(arr(rows).map(row => [row.id || row.lessonId, row]));
const scoreById = byId(scorecard.lessons);
const evidenceById = byId(evidence.lessons);
const rationaleById = byId(rationales.lessons);
const visualById = byId(visuals.items);
const approvedVisualById = new Map();
for (const asset of arr(approvedVisuals.assets)) {
  const id = asset.lessonId || asset.id;
  if (!approvedVisualById.has(id)) approvedVisualById.set(id, []);
  approvedVisualById.get(id).push(asset);
}
function inspectVisual(asset) {
  const relative = String(asset.repositoryPath || '');
  const absolute = path.resolve(root, relative);
  const inside = relative && absolute.startsWith(root + path.sep);
  const exists = Boolean(inside && fs.existsSync(absolute) && fs.statSync(absolute).isFile() && fs.realpathSync(absolute).startsWith(fs.realpathSync(root) + path.sep));
  const digest = exists ? crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex') : null;
  const integrity = exists && /^[a-f0-9]{64}$/i.test(String(asset.sha256 || '')) && digest === String(asset.sha256).toLowerCase();
  return {...asset, exists, digest, integrity, approved: Boolean(asset.approvedAssetId) && asset.assetQaStatus === 'approved' && asset.publicationAuthorized === false && integrity};
}
const sourceById = byId(sourceQueue.lessons || sourceQueue.items || []);
const priorityById = byId(evidencePriority.lessons || []);

const practicalCounts = new Map();
for (const resource of arr(practicalRegistry.resources)) {
  for (const id of arr(resource.lessonIds)) {
    practicalCounts.set(id,(practicalCounts.get(id)||0)+1);
  }
}

const ids = [...scoreById.keys()].sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0]));

const lessons = ids.map(id => {
  const s = scoreById.get(id) || {};
  const e = evidenceById.get(id) || {};
  const r = rationaleById.get(id) || {};
  const v = visualById.get(id) || {};
  const visualAssets = (approvedVisualById.get(id) || []).map(inspectVisual);
  const validAssets = visualAssets.filter(asset => asset.approved);
  const uniqueAssets = [...new Map(validAssets.map(asset => [asset.repositoryPath, asset])).values()];
  const av = uniqueAssets[0] || visualAssets[0] || {};
  const q = sourceById.get(id) || {};
  const p = priorityById.get(id) || {};

  const contentComplete = s.contentContractComplete === true;
  const claimEvidenceMapped = Number(e?.evidence?.claimEvidenceCount || 0) > 0;
  const claimEvidenceReviewState = String(e?.evidence?.reviewState || '');
  const claimEvidenceReviewed = ['independent_science_review_complete','approved'].includes(claimEvidenceReviewState);
  const claimEvidenceComplete = claimEvidenceMapped && claimEvidenceReviewed;
  const sourcesResolved = q.resolutionState === 'authority_links_available_claim_review_pending' || q.resolutionState === 'source_traceable_authority_review_pending';
  const approvedAssetExists = av.exists === true;
  const approvedAssetSha256 = av.digest || null;
  const approvedAssetIntegrity = av.integrity === true;
  const visualApproved = uniqueAssets.length > 0;
  const rationaleReviewed = r.reviewState === 'approved' || r.reviewState === 'independent_review_complete';
  const authorizationRecords = [s.publicationAuthorized, e?.publicationState?.publicationAuthorized].filter(x => typeof x === 'boolean');
  const authorizationConflict = authorizationRecords.includes(true) && authorizationRecords.includes(false);
  const publicationAuthorized = !authorizationConflict && authorizationRecords.includes(true);

  const blockers = [];
  if(!contentComplete) blockers.push('content_contract_incomplete');
  if(!claimEvidenceComplete) blockers.push('claim_evidence_incomplete');
  if(!sourcesResolved) blockers.push('source_resolution_incomplete');
  if(!visualApproved) blockers.push('teaching_visual_not_approved');
  if(authorizationConflict) blockers.push('publication_authorization_conflict');
  if(!publicationAuthorized) blockers.push('publication_not_authorized');

  const nextActions = [];
  if(!contentComplete) nextActions.push('repair_lesson_content_contract');
  if(!claimEvidenceMapped) nextActions.push('map_atomic_claim_evidence');
  else if(!claimEvidenceReviewed) nextActions.push('independent_claim_evidence_review');
  if(!sourcesResolved) nextActions.push('resolve_source_authority_and_exact_locator');
  if(!visualApproved) nextActions.push('produce_and_review_teaching_visual');
  if(authorizationConflict) nextActions.push('reconcile_publication_authorization_records');
  if(!publicationAuthorized) nextActions.push('complete_release_review_before_authorization');

  let state = 'blocked';
  if(blockers.length === 0) state = 'release_ready';
  else if(contentComplete && sourcesResolved) state = 'review_pipeline';
  else state = 'production_incomplete';

  return {
    id,
    number:s.number,
    part:s.part,
    topic:s.topic,
    title:s.title,
    canonicalFile:s.file,
    state,
    readinessScore:Number(s.score || 0),
    contentScore:Number(s.contentScore || 0),
    contentMaxScore:Number(s.contentMaxScore || 0),
    content:{
      complete:contentComplete,
      missing:arr(s.missing)
    },
    evidence:{
      claimEvidenceCount:Number(e?.evidence?.claimEvidenceCount || 0),
      claimEvidenceMapped,
      claimEvidenceReviewState:claimEvidenceReviewState||null,
      claimEvidenceReviewed,
      claimEvidenceComplete,
      authoritativeSourceCount:arr(e?.evidence?.authoritativeSourceIds).length,
      unresolvedSourceRefs:arr(e?.sourceNotes?.unresolvedRefs),
      sourceTraceabilityState:q.resolutionState || null,
      sourcesResolved
    },
    visual:{
      briefReady:Boolean(v.queueId),
      approved:visualApproved,
      approvedAssetCount:uniqueAssets.length,
      assetRecordCount:visualAssets.length,
      approvedAssetIds:uniqueAssets.map(asset => asset.approvedAssetId),
      approvedAssetId:av.approvedAssetId || null,
      approvedRepositoryPath:av.repositoryPath || null,
      approvedAssetExists,
      approvedAssetIntegrity,
      approvedAssetSha256:av.sha256 ? String(av.sha256).toLowerCase() : null,
      currentAssetSha256:approvedAssetSha256,
      approvedAssetBytes:Number(av.bytes || 0) || null,
      accuracyReview:v.accuracyReview || null,
      accessibilityReview:v.accessibilityReview || null,
      assetQaStatus:av.assetQaStatus || v.assetQaStatus || null
    },
    assessment:{
      promptCount:arr(r.prompts).length,
      rationaleCount:arr(r.rationales).length,
      reviewState:r.reviewState || null,
      reviewed:rationaleReviewed,
      requiredForRelease:false
    },
    practicalResources:{
      count:practicalCounts.get(id) || 0,
      requiredForRelease:false,
      note:'Practical resources are optional unless a lesson-specific production requirement marks them required.'
    },
    publication:{
      authorized:publicationAuthorized,
      authorizationConflict,
      websiteAction:e?.publicationState?.websiteAction ?? null,
      externalReview:e?.publicationState?.externalReview ?? null
    },
    blockers,
    workPriority:{
      evidenceRiskScore:Number(p.riskScore || 0),
      evidencePriorityScore:Number(p.priorityScore || 0),
      riskFlags:p.riskFlags || {},
      nextActions
    },
    sourceResolutionState:q.resolutionState || null,
    optionalLinks:{
      coursesRequired:false,
      note:'Academy/Course membership is intentionally not an Encyclopedia completion or release criterion.'
    }
  };
});

const count = fn => lessons.filter(fn).length;
const blockerCounts = {};
for(const lesson of lessons){
  for(const blocker of lesson.blockers) blockerCounts[blocker]=(blockerCounts[blocker]||0)+1;
}
const byPart = [...new Set(lessons.map(x=>x.part))].sort((a,b)=>a-b).map(part=>{
  const rows=lessons.filter(x=>x.part===part);
  return {
    part,
    lessonCount:rows.length,
    contentComplete:rows.filter(x=>x.content.complete).length,
    evidenceComplete:rows.filter(x=>x.evidence.claimEvidenceComplete && x.evidence.sourcesResolved).length,
    visualApproved:rows.filter(x=>x.visual.approved).length,
    rationaleReviewed:rows.filter(x=>x.assessment.reviewed).length,
    publicationAuthorized:rows.filter(x=>x.publication.authorized).length,
    releaseReady:rows.filter(x=>x.state==='release_ready').length
  };
});

const workQueue = [...lessons]
  .filter(x=>x.state!=='release_ready')
  .sort((a,b)=>
    b.workPriority.evidencePriorityScore-a.workPriority.evidencePriorityScore ||
    b.workPriority.evidenceRiskScore-a.workPriority.evidenceRiskScore ||
    b.blockers.length-a.blockers.length ||
    a.number-b.number
  )
  .map((x,index)=>({
    rank:index+1,
    lessonId:x.id,
    part:x.part,
    title:x.title,
    state:x.state,
    blockers:x.blockers,
    nextActions:x.workPriority.nextActions,
    evidencePriorityScore:x.workPriority.evidencePriorityScore,
    evidenceRiskScore:x.workPriority.evidenceRiskScore
  }));

const output = {
  schemaVersion:'1.0.0',
  artifactId:'thc-encyclopedia-production-readiness',
  generatedBy:'scripts/build-encyclopedia-production-readiness.mjs',
  scope:'All controlled THC-ENC lessons. Encyclopedia readiness is independent of Academy/Course membership.',
  releaseRule:'A lesson is release_ready only when its content contract, claim evidence/source resolution, teaching visual QA, and consistent publication authorization are complete. Assessment rationale review is informational.',
  summary:{
    lessonCount:lessons.length,
    contentComplete:count(x=>x.content.complete),
    evidenceMapped:count(x=>x.evidence.claimEvidenceMapped),
    evidenceReviewed:count(x=>x.evidence.claimEvidenceReviewed),
    evidenceComplete:count(x=>x.evidence.claimEvidenceComplete && x.evidence.sourcesResolved),
    visualApproved:count(x=>x.visual.approved),
    rationaleReviewed:count(x=>x.assessment.reviewed),
    publicationAuthorized:count(x=>x.publication.authorized),
    releaseReady:count(x=>x.state==='release_ready'),
    productionIncomplete:count(x=>x.state==='production_incomplete'),
    reviewPipeline:count(x=>x.state==='review_pipeline'),
    blockerCounts
  },
  byPart,
  workQueue,
  lessons
};

fs.writeFileSync(outPath,JSON.stringify(output,null,2)+'\n');
console.log('Encyclopedia production readiness');
console.log(JSON.stringify(output.summary,null,2));
console.log('Wrote data/encyclopedia-production-readiness.json');

if(lessons.length !== registryState.totalCount){
  console.error(`Expected ${registryState.totalCount} readiness rows; found ${lessons.length}`);
  process.exit(1);
}
