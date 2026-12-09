// Interpret only lesson-reference fields; tool, SOP and download IDs are separate.
function linkText(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(linkText);
  if (value && typeof value === 'object') return [
    ...linkText(value.prerequisiteLessonIds), ...linkText(value.relatedLessonIds)
  ];
  return [];
}

export function inspectLessonCrossLinks(value, registry, selfId = '') {
  const explicit = new Set(), ranged = new Set(), errors = new Set();
  for (const text of linkText(value)) {
    for (const match of text.matchAll(/THC-ENC-(\d{3,})(?:\s*[–—-]\s*(?:THC-ENC-)?(\d{3,}))?/g)) {
      const first = `THC-ENC-${match[1]}`;
      if (!match[2]) {
        if (first === selfId) errors.add(`cross-links to itself: ${first}`);
        else if (!registry.has(first)) errors.add(`cross-links to unknown lesson ${first}`);
        else explicit.add(first);
        continue;
      }
      const last = `THC-ENC-${match[2]}`;
      const start = Number(match[1]), end = Number(match[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end - start > 10000) {
        errors.add(`invalid lesson range ${first}–${last}`);
        continue;
      }
      if (!registry.has(first) || !registry.has(last)) {
        errors.add(`unregistered range endpoint ${first}–${last}`);
        continue;
      }
      // A section range can contain the current lesson, but never link to itself.
      for (let n = start; n <= end; n++) {
        const id = n === start ? first : n === end ? last : `THC-ENC-${String(n).padStart(3,'0')}`;
        if (!registry.has(id)) errors.add(`cross-links to unknown lesson ${id} in range`);
        else if (id !== selfId) ranged.add(id);
      }
    }
  }
  // Prioritize specifically chosen links ahead of broad topical ranges.
  return { ids: [...new Set([...explicit, ...ranged])], errors: [...errors] };
}
