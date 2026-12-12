export function projectVisualReviews(ledger, registeredIds) {
  if (!Array.isArray(ledger?.visualTasks)) {
    if (Array.isArray(ledger?.lessons) && ledger.lessons.length===0) return new Map();
    throw new Error('Expected exact visual-task ledger, not lesson-level decisions');
  }
  const groups=new Map(), seen=new Set();
  for (const row of ledger.visualTasks) {
    if(!registeredIds.has(row?.lessonId)) throw new Error('Unknown visual review lesson');
    if(!/^[a-z0-9][a-z0-9_-]*$/i.test(row.visualRole||'')||!Number.isInteger(row.visualOrdinal)||row.visualOrdinal<1||row.visualOrdinal>10) throw new Error('Invalid visual review role');
    const key=`${row.lessonId}:${row.visualRole}:${row.visualOrdinal}`;
    const target=`site/wordpress/assets/infographics/${row.lessonId}_${String(row.visualOrdinal).padStart(2,'0')}_${row.visualRole}.png`;
    if(row.visualTaskId!==key||seen.has(key)||row.targetRepositoryPath!==target) throw new Error('Invalid or duplicate visual task '+key);
    seen.add(key);
    if(row.decision==null)continue;
    if(!['approved','rejected','changes_requested'].includes(row.decision))throw new Error('Invalid visual decision '+key);
    if(!row.reviewerId||!row.reviewerName||!row.reviewedAt||String(row.reviewNotes||'').trim().length<40)throw new Error('Incomplete visual review '+key);
    const fields=['scienceAccuracy','labelingAccuracy','misconceptionSafety','accessibilityQuality','provenanceRights','responsiveLegibility'];
    if(!fields.every(k=>typeof row.checks?.[k]==='boolean'))throw new Error('Incomplete visual checks '+key);
    if(row.decision==='approved'&&(!/^[a-f0-9]{64}$/.test(row.reviewedSha256||'')||!fields.every(k=>row.checks[k]===true)))throw new Error('Unbound or incomplete visual approval '+key);
    const group=groups.get(row.lessonId)||{};
    group[key]={visualTaskId:key,visualRole:row.visualRole,visualOrdinal:row.visualOrdinal,targetRepositoryPath:target,decision:row.decision,reviewerId:row.reviewerId,reviewerName:row.reviewerName,reviewedAt:row.reviewedAt,reviewNotes:row.reviewNotes,reviewedSha256:row.reviewedSha256??null,reviewChecks:row.checks,reviewSourcePacket:row.sourcePacket??null};
    groups.set(row.lessonId,group);
  }
  return groups;
}

export function visualQueueAction(candidate,promotion){
  const blockers=[];
  if(candidate.machinePreflightPassed!==true)blockers.push('machine_visual_preflight_failed');
  if(candidate.evidenceMappingRequired||!(Number(candidate.claimEvidenceCount)>0))blockers.push('claim_evidence_mapping_required');
  if(!promotion?.candidateAssetPresent)blockers.push('raster_artwork_needed');
  const review=promotion?.independentVisualReview||{};
  if(review.decision!=='approved'||review.evidenceComplete!==true||review.hashMatched!==true)blockers.push('independent_visual_review_pending');
  if(!review.reviewerId)blockers.push('reviewer_identity_missing');
  if(!review.reviewedAt)blockers.push('review_timestamp_missing');
  if(!review.reviewNotes)blockers.push('review_notes_missing');
  if(promotion?.promotionEligible!==true)blockers.push('promotion_not_verified');
  const nextAction=blockers.includes('machine_visual_preflight_failed')?'repair_visual_candidate':blockers.includes('claim_evidence_mapping_required')?'complete_claim_evidence_mapping':blockers.includes('raster_artwork_needed')?'produce_raster_artwork':blockers.length?'perform_independent_visual_review':'eligible_for_controlled_promotion_check';
  return {blockers,nextAction};
}
