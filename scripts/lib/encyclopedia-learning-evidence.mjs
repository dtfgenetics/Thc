import { splitMisconceptionPair, hasEmbeddedMisconceptionLabel } from './encyclopedia-copy-pair.mjs';

const text = value => typeof value === 'string' ? value.trim() : '';
const fingerprint = value => value.toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function explainedMisconceptionCount(rows) {
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const pair = typeof row === 'string' ? splitMisconceptionPair(row) :
      row && typeof row === 'object' && !Array.isArray(row) ?
        { claim: text(row.claim || row.misconception), correction: text(row.correction || row.explanation) } : null;
    if (!pair || pair.claim.length < 12 || pair.correction.length < 25) continue;
    if (/^(?:see|refer to|consult|review) (?:the )?(?:lesson|evidence|context)\b/i.test(pair.correction)) continue;
    if ([pair.claim, pair.correction].some(value => hasEmbeddedMisconceptionLabel(value) || /\S(?:Claim|Correction|Misconception)\s*:/i.test(value))) continue;
    const key = fingerprint(pair.claim);
    if (key && key !== fingerprint(pair.correction)) seen.add(key);
  }
  return seen.size;
}

export function indexLearningLessons(entries, lessons) {
  const registered = new Set(entries.map(entry => entry.id));
  const indexed = new Map();
  for (const lesson of lessons) {
    if (!registered.has(lesson.id)) throw new Error(`Unregistered canonical lesson: ${lesson.id}`);
    if (indexed.has(lesson.id)) throw new Error(`Duplicate canonical lesson: ${lesson.id}`);
    indexed.set(lesson.id, lesson);
  }
  return indexed;
}

export function publicationState(lesson) {
  const flags = [lesson?.publicationAuthorized, lesson?.reviewControl?.publicationAuthorized].filter(value => typeof value === 'boolean');
  const conflict = flags.includes(true) && flags.includes(false);
  return { authorized: flags.includes(true) && !conflict, conflict };
}
