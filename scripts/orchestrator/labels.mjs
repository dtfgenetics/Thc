/** Ensure label existence without rewriting human-managed labels or issuing
 * repeated create requests for labels that already exist. capture must throw
 * on API failure; a partial list must never be mistaken for an empty repo. */
export function ensureOrchestratorLabels(repo, config, capture) {
  const definitions = [
    [config.labels.ready, '0E8A16', 'Ready for worker orchestration'],
    [config.labels.claimed, 'FBCA04', 'Claimed by worker orchestrator'],
    [config.labels.running, 'D4C5F9', 'Worker is actively running'],
    [config.labels.verifying, 'BFDADC', 'Worker output is being verified'],
    [config.labels.retry, 'FEF2C0', 'Worker task waiting to retry'],
    [config.labels.stale, 'E4E669', 'Worker lease expired or state is stale'],
    [config.labels.blocked, 'B60205', 'Worker cannot proceed safely'],
    [config.labels.failed, 'D93F0B', 'Worker attempt failed'],
    [config.labels.quarantined, '5319E7', 'Worker task quarantined after bounded retries'],
    [config.labels.integrationReady, '0E8A16', 'Verified and ready for integration'],
    [config.labels.done, '5319E7', 'Worker task completed and integrated'],
    ...Object.entries(config.workerKinds || {}).map(([kind, entry]) => [entry.label, '1D76DB', `Worker kind: ${kind}`]),
  ].filter(([name]) => name);
  const pages = JSON.parse(capture(['api', '--paginate', '--slurp', `repos/${repo}/labels?per_page=100`]));
  if (!Array.isArray(pages) || pages.length === 0 || pages.some(page => !Array.isArray(page) || page.some(label => typeof label?.name !== 'string' || !label.name))) throw new Error('Label listing returned incomplete or invalid data; no labels created');
  const existing = new Set(pages.flat().map(label => label.name.toLowerCase()));
  const created = [];
  for (const [name, color, description] of definitions) {
    if (existing.has(name.toLowerCase())) continue;
    capture(['label', 'create', name, '--repo', repo, '--color', color, '--description', description]);
    existing.add(name.toLowerCase());
    created.push(name);
  }
  return { created, labelsEnsured: true };
}
