const fields = [
  ['exists', 'missing_source', 100],
  ['individualCanonical', 'noncanonical_source', 80],
  ['sourceCopyIssue', 'malformed_source_reference', 75, true],
  ['placeholderIssue', 'generic_placeholder', 75, true],
  ['publicationAuthorizationConflict', 'publication_authorization_conflict', 100, true],
  ['objective', 'missing_objective', 35],
  ['approvedVisual', 'missing_approved_visual', 55],
  ['visualBriefReady', 'missing_visual_brief', 25],
];
export function buildProductionQueue(audit, substantiveAudit = null) {
  const substantiveById = new Map();
  if (substantiveAudit !== null) {
    if (!Array.isArray(substantiveAudit.lessons)) throw new Error('Invalid substantive audit lessons.');
    for (const row of substantiveAudit.lessons) {
      if (!row?.id || substantiveById.has(row.id)) throw new Error('Invalid or duplicate substantive lesson identity.');
      substantiveById.set(row.id, row);
    }
  }
  if (!audit || !Array.isArray(audit.lessons) || !audit.lessons.length) {
    throw new Error('A non-empty encyclopedia learning-quality audit is required.');
  }
  const seenIds = new Set();
  for (const row of audit.lessons) {
    if (!row || typeof row.id !== 'string' || !/^THC-ENC-\d{3,}$/.test(row.id)) {
      throw new Error('Every lesson must have a canonical THC-ENC-### ID.');
    }
    if (seenIds.has(row.id)) throw new Error('Duplicate encyclopedia lesson ID: ' + row.id);
    seenIds.add(row.id);
  }
  if (substantiveAudit !== null && (substantiveById.size !== seenIds.size || [...seenIds].some(id => !substantiveById.has(id)))) {
    throw new Error('Substantive audit and learning-quality audit identities disagree.');
  }
  const visualLedgerStatus = audit.summary?.visualLedgerStatus ?? 'unreported';
  if (!['available','missing','invalid','unreported'].includes(visualLedgerStatus)) throw new Error('Invalid visual ledger status.');
  const rows = audit.lessons.map(row => {
    const gaps = fields.filter(([field, , , whenTrue]) => whenTrue ? row[field] === true : row[field] !== true)
      .map(([, code, weight]) => ({code, weight}));
    const verifiedCurated = row.approvedVisual === true && row.curatedVisual === true;
    if (!verifiedCurated && (visualLedgerStatus === 'missing' || visualLedgerStatus === 'invalid')) {
      const index = gaps.findIndex(gap => gap.code === 'missing_approved_visual');
      if (index >= 0) gaps.splice(index, 1);
      gaps.push({code:'visual_verification_unavailable',weight:55});
    }
    if (Array.isArray(row.crossLinkErrors) && row.crossLinkErrors.length) gaps.push({code:'invalid_crosslinks',weight:70});
    if ((row.terms ?? 0) < 3) gaps.push({code:'missing_glossary_terms',weight:30});
    if ((row.coreScience ?? 0) < 2) gaps.push({code:'insufficient_core_science',weight:60});
    if ((row.measurements ?? 0) < 2) gaps.push({code:'missing_measurements',weight:40});
    if ((row.pairedMisconceptions ?? 0) < 2) gaps.push({code:'missing_explained_misconceptions',weight:30});
    if ((row.crossLinks ?? 0) < 2) gaps.push({code:'missing_crosslinks',weight:25});
    if ((row.sources ?? 0) < 2) gaps.push({code:'insufficient_source_references',weight:65});
    // A missing visual brief is actionable but does not undo an already approved visual.
    if (row.approvedVisual === true && (verifiedCurated || (visualLedgerStatus !== 'missing' && visualLedgerStatus !== 'invalid'))) {
      const briefIndex = gaps.findIndex(gap => gap.code === 'missing_visual_brief');
      if (briefIndex >= 0) gaps.splice(briefIndex, 1);
    }
    // General lessons are assessed for educational substance, not certification exams or external approvals.
    const substantive = substantiveById.get(row.id);
    const editorialCandidates = Array.isArray(substantive?.qualityCandidates) ? [...new Set(substantive.qualityCandidates)] : [];
    for (const code of editorialCandidates) {
      if (code === 'low-unique-instructional-depth') gaps.push({code,weight:45});
      if (code === 'reused-core-science-passage') gaps.push({code,weight:20});
    }
    for (const code of new Set(Array.isArray(substantive?.issues) ? substantive.issues : [])) {
      if (code === 'invalid-cross-links' && gaps.some(gap=>gap.code==='invalid_crosslinks')) continue;
      if (typeof code === 'string' && code.trim()) gaps.push({code:'substantive:'+code,weight:35});
    }
    const score = gaps.reduce((total, gap) => total + gap.weight, 0);
    return {lessonId:row.id, number:row.number, title:row.title, part:row.part,
      sourceFile:row.sourceFile ?? null, authorized:row.publicationAuthorized === true && row.publicationAuthorizationConflict !== true,
      completionRecorded:row.complete === true, priorityScore:score,
      editorialCandidates,
      status:gaps.length ? 'needs_work' : 'audit_criteria_met',
      gaps:gaps.map(({code}) => code)};
  }).sort((a,b) => b.priorityScore-a.priorityScore ||
    (a.number??Infinity)-(b.number??Infinity) || String(a.lessonId).localeCompare(String(b.lessonId)));
  const gapTotals = {};
  for (const row of rows) for (const code of row.gaps) gapTotals[code]=(gapTotals[code]??0)+1;
  return {schemaVersion:1, source:'data/encyclopedia-learning-quality-audit.json',
    warning:'Production queue prioritizes educational content, source accuracy and assets. No separate scientific-review approval or general-lesson assessment is required. Rubric coverage alone does not prove scientific claims or deployment.',
    summary:{total:rows.length,visualLedgerStatus,needsWork:rows.filter(r=>r.gaps.length).length,
      auditCriteriaMet:rows.filter(r=>!r.gaps.length).length,
      gapTotals},
    items:rows};
}
