// Stable source identity shared by the publisher and its independent verification tools.
// Keep the existing field order and assessment-derived identity to avoid false drift
// or unnecessary WordPress writes across already-published lessons.
import { createHash } from 'node:crypto';
import { effectiveLessonAssessment } from './encyclopedia-assessment-v2.mjs';

export function fingerprintOf(a){
  return createHash('sha256').update(JSON.stringify({
    id:a.id,title:a.title,objective:a.objective,terms:a.terms,
    coreScience:a.coreScience,cultivationRelevance:a.cultivationRelevance,
    measureAndRecord:a.measureAndRecord,misconceptions:a.misconceptions,
    evidenceLimits:a.evidenceLimits,crossLinks:a.crossLinks,
    sourceNotes:a.sourceNotes,assessment:effectiveLessonAssessment(a).prompts,
    article:a.article // omitted by JSON.stringify when a lesson has no article
  })).digest('hex').slice(0,24);
}
