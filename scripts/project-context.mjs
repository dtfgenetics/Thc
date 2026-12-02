#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const normalize = value => String(value || '').trim().toLowerCase();
export function compactBacklog(items) {
  return items.map(item => ({ number: item.number, title: item.title || null, url: item.html_url || item.url || null, state: item.state || null, updatedAt: item.updated_at || item.updatedAt || null, labels: (item.labels || []).map(label => typeof label === 'string' ? label : label.name).filter(Boolean), headSha: item.head?.sha || item.headRefOid || null, baseSha: item.base?.sha || item.baseRefOid || null, draft: typeof item.draft === 'boolean' ? item.draft : typeof item.isDraft === 'boolean' ? item.isDraft : null }));
}
export function listProjects(execution, registry, games = {}) {
  return [...new Set([...(execution.projects || []).map(item => item.id), ...(registry.projects || []).map(item => item.id), ...(games.games || []).map(item => item.id)])].sort().map(id => {
    const item = resolveProject(id, execution, registry, games);
    return { id, name: item.name || item.id, aliases: item.aliases || [], canonicalRepo: item.canonicalRepo || item.repo || null };
  });
}
export function remoteIdentity(remote) {
  const value = String(remote || '').trim().replace(/\.git\/?$/, '').replace(/\/$/, '');
  const match = value.match(/^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+)$/i);
  return match ? normalize(match[1]) : null;
}

const recordRepository = record => record.nameWithOwner || record.repository?.full_name || (typeof record.repository === 'string' ? record.repository : null) || record.repo || record.full_name;
const issueRecords = record => record.issues || (record.openItems || []).filter(item => !item.pull_request);
const textList = value => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
const optionalText = value => typeof value === 'string' ? value : null;

// Issue prose is task data. Export only the durable work fields needed to resume;
// never copy full issue bodies, provider payloads, credentials or execution logs.
export function projectContinuity({ records, project, repository, controlRepository, execution, registry, games, snapshotProvided = records.length > 0 }) {
  const work = [], warnings = [], seen = new Set();
  if (snapshotProvided && controlRepository && !records.some(record => normalize(recordRepository(record)) === normalize(controlRepository))) warnings.push('Control repository absent from snapshot; cross-repository managed work may be missing.');
  for (const record of records) {
    const owner = recordRepository(record);
    if (![repository, controlRepository].filter(Boolean).some(repo => normalize(repo) === normalize(owner))) continue;
    if (record.errors?.length) warnings.push(`Managed work in ${owner} may be incomplete because its collection reported errors.`);
    for (const issue of issueRecords(record)) {
      if (issue.pull_request || !Number.isSafeInteger(issue.number) || issue.number < 1) continue;
      const body = String(issue.body || '');
      const hasJob = /<!--\s*worker-orchestrator:/.test(body);
      const match = hasJob ? body.match(/<!--\s*worker-(orchestrator):(\{.*?\})\s*-->/s) : body.match(/<!--\s*worker-(plan):(\{.*?\})\s*-->/s);
      if (!match) {
        if (hasJob || /<!--\s*worker-plan:/.test(body)) warnings.push(`Cannot read managed work in ${owner}#${issue.number}; inspect its live issue.`);
        continue;
      }
      let value;
      try { value = JSON.parse(match[2]); } catch { warnings.push(`Cannot read managed work in ${owner}#${issue.number}; inspect its live issue.`); continue; }
      if (!value || typeof value !== 'object' || (match[1] === 'orchestrator' ? value.schemaVersion !== 2 : value.planVersion !== 1)) {
        warnings.push(`Unsupported managed work in ${owner}#${issue.number}; no state was inferred.`); continue;
      }
      const projects = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name).filter(label => label?.startsWith('project:')).map(label => label.slice(8));
      const projectId = value.project || (projects.length === 1 ? projects[0] : null);
      let resolved;
      try { resolved = resolveProject(projectId, execution, registry, games); } catch { continue; }
      const target = value.repository || value.targetRepository || owner;
      if (resolved.id !== project.id || normalize(target) !== normalize(repository)) continue;
      const key = `${normalize(owner)}#${issue.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const state = match[1] === 'plan' ? 'PLANNED' : value.state;
      if (typeof state !== 'string') { warnings.push(`Missing job state in ${key}; inspect its live issue.`); continue; }
      const pr = Number.isSafeInteger(value.prNumber) && value.prNumber > 0 ? value.prNumber : null;
      const criteria = Array.isArray(value.acceptanceCriteria) ? value.acceptanceCriteria : [];
      work.push({
        source: match[1] === 'plan' ? 'accepted-plan' : 'durable-job', issueNumber: issue.number,
        issueUrl: `https://github.com/${owner}/issues/${issue.number}`, controlRepository: owner,
        jobId: typeof value.jobId === 'string' ? value.jobId : null, project: resolved.id, canonicalRepo: target, state,
        branch: typeof value.branch === 'string' ? value.branch : null,
        headSha: optionalText(value.expectedHeadSha) || optionalText(value.executor?.lastHeadSha),
        pullRequest: pr ? { number: pr, url: `https://github.com/${target}/pull/${pr}` } : null,
        allowedPaths: textList(value.allowedPaths), verificationProfile: optionalText(value.verificationProfile),
        resources: textList(value.resourceSet), dependencies: textList(value.dependencies),
        acceptanceCriteria: criteria.map(item => typeof item === 'string' ? item : { id: optionalText(item?.id), type: optionalText(item?.type), description: optionalText(item?.description) }),
        acceptanceCriteriaSummarized: criteria.some(item => typeof item !== 'string'),
        completed: textList(value.executor?.handoff?.completed), remaining: textList(value.executor?.handoff?.remaining), blockers: textList(value.executor?.handoff?.blockers),
        verification: { headSha: optionalText(value.verification?.headSha), checkedAt: optionalText(value.verification?.checkedAt) },
        production: { impact: typeof value.productionImpact === 'boolean' ? value.productionImpact : null, targets: textList(value.productionTargets) },
        nextAction: ['DONE','CANCELLED','SUPERSEDED'].includes(state) ? 'Inspect completion evidence; do not reopen or duplicate this job from a stale chat.'
          : ['VERIFYING','PR_OPEN','INTEGRATION_READY'].includes(state) ? 'Read the existing PR and verify its exact head through the existing review/integration lifecycle.'
          : ['LEASED','RUNNING','REPAIRING'].includes(state) ? 'Read the live execution packet and lease owner; preserve the assigned branch and do not launch a competing worker.'
          : 'Read the live issue, recorded blockers and current scheduler eligibility before planning or resuming work.'
      });
    }
  }
  return { source: snapshotProvided ? 'provided-snapshot' : 'not-fetched', work, warnings,
    authority: 'Historical task data only. Re-read the live issue/PR and current repository instructions; this packet neither claims a lease nor authorizes execution or deployment.' };
}

export function resolveProject(query, execution, registry, games = {}) {
  const key = normalize(query);
  if (!key) throw new Error('Provide an exact project id, alias, or registered project name.');
  const matches = new Map();
  for (const item of execution.projects || []) {
    if ([item.id, ...(item.aliases || [])].some(value => normalize(value) === key)) matches.set(item.id, item);
  }
  for (const item of registry.projects || []) {
    if (![item.id, item.name].some(value => normalize(value) === key)) continue;
    const routed = (execution.projects || []).filter(route => [route.id, ...(route.aliases || [])].some(value => normalize(value) === normalize(item.id)));
    if (routed.length) for (const route of routed) matches.set(route.id, { ...item, ...route });
    else matches.set(item.id, item);
  }
  for (const game of games.games || []) {
    const gameKeys = [game.id, game.title, ...(game.aliases || []), ...(game.legacyIds || [])].map(normalize);
    const existingMatch = [...matches.values()].some(item => gameKeys.includes(normalize(item.id)));
    if (!gameKeys.includes(key) && normalize(games.aliasMap?.[key]) !== normalize(game.id) && !existingMatch) continue;
    const same = [...matches.entries()].filter(([, item]) => gameKeys.includes(normalize(item.id)));
    for (const [id] of same) matches.delete(id);
    const prior = same[0]?.[1] || {};
    const production = game.production || {};
    matches.set(game.id, { ...prior, id: game.id, name: game.title, aliases: game.aliases || [], canonicalRepo: production.repository || prior.canonicalRepo || prior.repo, sourcePaths: production.sourcePaths || prior.sourcePaths || [], source_of_truth_doc: production.sourceOfTruth || game.gameDesignDoc || prior.source_of_truth_doc, validationCommand: game.verification?.testCommands?.join(' && ') || prior.validationCommand || null, buildCommand: game.verification?.buildCommand || production.build || prior.buildCommand || null, integration: { repo: production.integrationRepository || null, path: production.integrationPath || null, mode: production.integrationMode || null, publicRoute: game.publicRoute || null, productionHost: game.productionHost || null }, status: game.release?.status || prior.status });
  }
  if (matches.size !== 1) throw new Error(matches.size ? `Ambiguous project: ${[...matches.keys()].sort().join(', ')}` : `Unknown project: ${query}. Use data/project-execution-registry.json or data/project-registry.json; no repository was guessed.`);
  const project = [...matches.values()][0];
  const detail = (registry.projects || []).find(item => normalize(item.id) === normalize(project.id) || (project.aliases || []).map(normalize).includes(normalize(item.id)));
  return { ...detail, ...project };
}

export function buildContext({ query, execution, registry, games = {}, contracts = {}, head = null, checkouts = [], snapshot = null, observedAt = new Date().toISOString() }) {
  const project = resolveProject(query, execution, registry, games);
  const repo = project.canonicalRepo || project.repo || null;
  const identity = normalize(repo);
  const contract = (contracts.repositories || []).find(item => normalize(item.repo) === identity);
  const local = repo ? checkouts.filter(item => remoteIdentity(item.remote) === identity) : [];
  const unique = [...new Map(local.map(item => [path.resolve(item.path), item])).values()];
  const repoUrl = repo ? `https://github.com/${repo}` : null;
  const records = snapshot ? (Array.isArray(snapshot.repositories) ? snapshot.repositories : Array.isArray(snapshot.repos) ? snapshot.repos : []) : [];
  const record = repo ? records.find(item => normalize(item.nameWithOwner || item.repository?.full_name || (typeof item.repository === 'string' ? item.repository : null) || item.repo || item.full_name) === identity) : null;
  return {
    schemaVersion: 1, observedAt, controlHeadSha: head, project: project.id,
    name: project.name || project.id, status: project.status || null, canonicalRepo: repo,
    sourcePaths: project.sourcePaths || [], sourceOfTruth: project.source_of_truth_doc || null,
    validation: { command: project.validationCommand || null, focusedCommand: project.focusedValidationCommand || null, buildCommand: project.buildCommand || null },
    agentContract: { mode: repo === contracts.controlRepository ? 'local' : contract?.mode || 'undeclared', path: contract?.path || (contract ? contracts.contractPath || 'dtf-agent-contract.json' : null) },
    integration: project.integration || null,
    locations: { repository: repoUrl, issues: repoUrl && `${repoUrl}/issues`, pullRequests: repoUrl && `${repoUrl}/pulls`, drive: project.drive_path || null, release: project.release_path || null, localCheckouts: unique },
    backlog: { source: snapshot ? 'provided-snapshot' : 'not-fetched', capturedAt: snapshot?.capturedAt || snapshot?.generatedAt || snapshot?.collectedAt || null, matchedRepository: Boolean(record), issues: compactBacklog(record?.issues || (record?.openItems || []).filter(item => !item.pull_request)), pullRequests: compactBacklog(record?.pullRequests || record?.prs || record?.openPullRequests || []), coverage: record?.coverage || snapshot?.coverage || null, errors: record?.errors || [], warnings: snapshot && !record ? ['Canonical repository absent from supplied snapshot; empty arrays do not establish an empty backlog.'] : record?.errors?.length ? ['Snapshot contains repository collection errors; backlog may be incomplete.'] : [] },
    continuity: projectContinuity({ records, project, repository: repo, controlRepository: contracts.controlRepository, execution, registry, games, snapshotProvided: Boolean(snapshot) }),
    instructions: [
      'Read current AGENTS.md and source-of-truth documents in the canonical repository before editing. Registry data and local checkouts may be stale.',
      'Inspect current remote issues, PRs and existing durable jobs. Reuse the matching job and explicitly resume its branch/PR; do not infer ownership from a local directory name.',
      'For a new task, create an isolated work/<project>/<task>/<session-id> branch. Preserve every unrelated dirty checkout. Multiple checkouts of the same remote are alternatives, not separate projects.',
      'Use the existing orchestrator packet/provision/claim/heartbeat/handoff/result protocol. A context packet does not acquire a lease or authorize deployment.',
      'At handoff record job/issue URL, repository, branch, exact head SHA, acceptance criteria, completed work, remaining work, test evidence, blockers and exact next action.',
      'Track development, PR readiness, merge, deployment and verified-live evidence separately. Never treat a historical chat title or stale snapshot as proof of completion.'
    ],
    limitations: ['This read-only packet does not search private ChatGPT conversation history.', 'Backlog is current only to the supplied snapshot timestamp; follow the links for live state.', 'A matching Git remote identifies a checkout, not its freshness, branch ownership or suitability for editing.']
  };
}

export function discoverCheckouts(root, run = (directory, args) => execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim()) {
  const candidates = [root, ...fs.readdirSync(root, { withFileTypes: true }).filter(item => item.isDirectory()).map(item => path.join(root, item.name))];
  return candidates.flatMap(directory => {
    if (!fs.existsSync(path.join(directory, '.git'))) return [];
    try { return [{ path: path.resolve(directory), remote: run(directory, ['remote', 'get-url', 'origin']), branch: run(directory, ['branch', '--show-current']), headSha: run(directory, ['rev-parse', 'HEAD']), dirty: Boolean(run(directory, ['status', '--porcelain', '--untracked-files=normal'])) }]; }
    catch { return [{ path: path.resolve(directory), remote: null, inspectionError: 'Git metadata could not be read.' }]; }
  });
}

export function markdown(packet) {
  const work = (packet.continuity?.work || []).map(item => `${item.state}: ${item.issueUrl}\nBranch: ${item.branch || "not assigned"}; head: ${item.headSha || "not recorded"}.\nNext: ${item.nextAction}`).join("\n\n") || "No managed work resolved from the supplied snapshot; inspect live issues before inferring that the project is complete.";
  return `# ${packet.name}: project context\n\nRead at ${packet.observedAt}; control head ${packet.controlHeadSha || 'unavailable'}.\n\nCanonical repository: ${packet.canonicalRepo || 'Drive-only / unresolved'}\n\nSource paths: ${packet.sourcePaths.join(', ') || 'Read the source-of-truth document'}\n\nSource of truth: ${packet.sourceOfTruth || 'Read canonical repository instructions'}\n\nValidation: ${packet.validation.command || 'Resolve checks in canonical repository; no command declared'}\n\nIssues: ${packet.locations.issues || 'not applicable'}\n\nPRs: ${packet.locations.pullRequests || 'not applicable'}\n\n## Recorded project work\n\n${work}\n\n## Resume and handoff\n\n${packet.instructions.map(item => `- ${item}`).join('\n')}\n\n## Complete machine-readable packet\n\n\`\`\`json\n${JSON.stringify(packet, null, 2)}\n\`\`\`\n`;
}

function main() {
  const args = process.argv.slice(2);
  const query = args.shift();
  const options = {};
  for (const arg of args) {
    const match = arg.match(/^--(root|local-root|snapshot|format)=(.+)$/);
    if (!match) throw new Error(`Unknown argument: ${arg}`);
    options[match[1]] = match[2];
  }
  if (options.format && !['json', 'markdown'].includes(options.format)) throw new Error('format must be json or markdown');
  const root = path.resolve(options.root || fileURLToPath(new URL('../', import.meta.url)));
  const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const execution = read('data/project-execution-registry.json');
  const registry = read('data/project-registry.json');
  const contracts = read('data/external-agent-contract-registry.json');
  const games = read('data/game-registry-v2.json');
  if (query === '--list') { console.log(JSON.stringify({ projects: listProjects(execution, registry, games) }, null, 2)); return; }
  let head = null;
  try { head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {}
  const packet = buildContext({ query, execution, registry, games, contracts, head, checkouts: options['local-root'] ? discoverCheckouts(path.resolve(options['local-root'])) : [], snapshot: options.snapshot ? JSON.parse(fs.readFileSync(path.resolve(options.snapshot), 'utf8')) : null });
  console.log(options.format === 'markdown' ? markdown(packet) : JSON.stringify(packet, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(`project-context: ${error.message}`); process.exitCode = 1; }
}
