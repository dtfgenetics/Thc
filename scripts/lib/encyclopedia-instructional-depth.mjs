// Measure instructional prose, not JSON field names or repeated paragraphs.
export function prose(value) {
  if (typeof value === 'string') return value.normalize('NFKC').replace(/\s+/g,' ').trim();
  if (Array.isArray(value)) return value.map(prose).filter(Boolean).join(' ');
  if (value && typeof value === 'object') return Object.values(value).map(prose).filter(Boolean).join(' ');
  return '';
}
export const wordCount = value => (prose(value).match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[]).length;
const key = value => prose(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function uniqueInstructionalWords(rows) {
  const seen=new Set();
  let count=0;
  for(const row of rows) {
    const normalized=key(row);
    if(!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    count+=wordCount(row);
  }
  return count;
}
export function repeatedCoreScience(lessons, minimumWords=20) {
  const occurrences=new Map();
  for(const lesson of lessons) {
    for(const paragraph of Array.isArray(lesson.coreScience)?lesson.coreScience:[]) {
      if(wordCount(paragraph)<minimumWords) continue;
      const normalized=key(paragraph);
      if(!occurrences.has(normalized)) occurrences.set(normalized,new Set());
      occurrences.get(normalized).add(lesson.id);
    }
  }
  const groups=[...occurrences].filter(([,ids])=>ids.size>1).map(([paragraph,ids])=>({paragraph,lessonIds:[...ids].sort()}));
  groups.sort((a,b)=>b.lessonIds.length-a.lessonIds.length||a.paragraph.localeCompare(b.paragraph));
  return groups;
}
