export function readinessErrors(row) {
  const errors = [];
  const blockers = row.blockers;
  if (!Array.isArray(blockers)) return ['blockers must be an array'];
  if (new Set(blockers).size !== blockers.length) errors.push('duplicate blockers');
  const expected = [
    [row.content?.complete !== true, 'content_contract_incomplete'],
    [row.evidence?.claimEvidenceComplete !== true, 'claim_evidence_incomplete'],
    [row.evidence?.sourcesResolved !== true, 'source_resolution_incomplete'],
    [row.visual?.approved !== true, 'teaching_visual_not_approved'],
    [row.publication?.authorizationConflict === true, 'publication_authorization_conflict'],
    [row.publication?.authorized !== true, 'publication_not_authorized']
  ];
  for (const [required, code] of expected) if (required !== blockers.includes(code)) errors.push('blocker inconsistent: '+code);
  if (row.state === 'release_ready' && (blockers.length || expected.some(([required]) => required))) errors.push('release_ready without complete prerequisites');
  if (row.state !== 'release_ready' && blockers.length === 0) errors.push('non-ready lesson has no blockers');
  if (!['release_ready','review_pipeline','production_incomplete'].includes(row.state)) errors.push('unknown readiness state');
  if (row.publication?.authorizationConflict && row.publication?.authorized) errors.push('conflicting publication authorization');
  if (row.evidence?.claimEvidenceComplete === true && (row.evidence.claimEvidenceMapped !== true || row.evidence.claimEvidenceReviewed !== true)) errors.push('claim evidence completeness inconsistent');
  return errors;
}

export function indexArtifact(rows, entries, label, requireAll = false) {
  if (!Array.isArray(rows)) throw new Error(label+': expected rows array');
  const valid = new Set(entries.map(entry => entry.id));
  const result = new Map();
  for (const row of rows) {
    const id = row?.id || row?.lessonId;
    if (!valid.has(id)) throw new Error(label+': unknown lesson '+id);
    if (result.has(id)) throw new Error(label+': duplicate lesson '+id);
    result.set(id, row);
  }
  if (requireAll && result.size !== valid.size) throw new Error(label+': missing registered lessons');
  return result;
}

export function queueErrors(rows, queue) {
  const errors=[];
  const required = new Map(rows.filter(row=>row.state!=='release_ready').map(row=>[row.id,row]));
  const seen = new Set();
  for (const [i,item] of queue.entries()) {
    if (!item || !required.has(item.lessonId)) {errors.push('unexpected work queue lesson at rank '+(i+1));continue;}
    if (seen.has(item.lessonId)) errors.push('duplicate queued lesson '+item.lessonId);
    seen.add(item.lessonId);
    const row = required.get(item.lessonId);
    if (item.rank!==i+1) errors.push('incorrect queue rank '+item.lessonId);
    if (item.state!==row.state || JSON.stringify(item.blockers)!==JSON.stringify(row.blockers)) errors.push('stale queue state '+item.lessonId);
    if (item.evidencePriorityScore!==row.workPriority?.evidencePriorityScore || item.evidenceRiskScore!==row.workPriority?.evidenceRiskScore) errors.push('stale queue score '+item.lessonId);
  }
  for (const id of required.keys()) if (!seen.has(id)) errors.push('missing queued lesson '+id);
  return errors;
}
