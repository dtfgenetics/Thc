/** Scientific ratios such as R:FR and THC:CBD belong to the claim text. */
export function splitMisconceptionPair(value) {
  const separator = /:\s+/u.exec(value);
  if (!separator) return null;
  return {
    claim: value.slice(0, separator.index).trim(),
    correction: value.slice(separator.index + separator[0].length).trim(),
  };
}

/** Detect labels, rather than the noun in a claim such as "after correction". */
export function hasEmbeddedMisconceptionLabel(value) {
  // Sentence/entry labels may be lower case. Capitalized inline labels also
  // catch accidentally joined fragments with no sentence punctuation.
  return /(?:^|[.!?]\s*)(?:Claim|Correction|Misconception)\s*:/iu.test(value) ||
    /\s+(?:Claim|Correction|Misconception)\s*:/u.test(value);
}
