export function collectVisualPreflightCandidates(queue, batches) {
  if (!Array.isArray(queue?.items) || queue.items.length === 0) throw new Error('Missing canonical visual queue items.');
  const batchByTask = new Map();
  for (const batch of batches) for (const item of batch.items || []) {
    const id = `${item.lessonId}:${item.visualRole}:${item.visualOrdinal}`;
    if (batchByTask.has(id)) throw new Error('Duplicate production task '+id);
    batchByTask.set(id, {batchId:batch.batchId,item});
  }
  const seen = new Set(), rows = [];
  for (const lesson of queue.items) {
    if (!Array.isArray(lesson.visualRoles) || !lesson.visualRoles.length) throw new Error('No controlled visual roles for '+lesson.lessonId);
    for (const role of lesson.visualRoles) {
      const id = `${lesson.lessonId}:${role.role}:${role.ordinal}`;
      if (seen.has(id)) throw new Error('Duplicate visual role '+id);
      seen.add(id);
      const target = `site/wordpress/assets/infographics/${lesson.lessonId}_${String(role.ordinal).padStart(2,'0')}_${role.role}.png`;
      const produced = role.status === 'raster_artwork_produced_review_pending';
      if (!produced && role.status !== 'brief_ready_raster_artwork_needed') throw new Error('Unknown visual status '+id);
      const batch = batchByTask.get(id);
      if (!produced && !batch) throw new Error('Missing production batch for '+id);
      if (produced && batch) throw new Error('Produced visual incorrectly remains in artwork batch '+id);
      if (batch && batch.item.targetRepositoryPath !== target) throw new Error('Production target differs from canonical role '+id);
      if (produced && role.canonicalAssetPath !== target) throw new Error('Existing raster needs controlled PNG path reconciliation '+id);
      rows.push({...lesson,visualTaskId:id,visualRole:role.role,visualOrdinal:role.ordinal,
        batchId:batch?.batchId??null,visualStatus:role.status,candidateAssetPresent:produced,
        targetRepositoryPath:target,teachingIntent:role.teachingIntent,productionBrief:role.productionBrief,
        altTextDraft:role.altTextDraft,captionDraft:role.captionDraft,
        requiredReviews:{science:'pending',accessibility:'pending',provenance:'pending',responsive:'pending',finalAssetQa:'pending'}});
      if(batch)batchByTask.delete(id);
    }
  }
  if(batchByTask.size)throw new Error('Unregistered production batch tasks: '+[...batchByTask.keys()].slice(0,5).join(', '));
  return rows;
}
