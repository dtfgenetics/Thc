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
  return `# ${packet.name}: project context\n\nRead at ${packet.observedAt}; control head ${packet.controlHeadSha || 'unavailable'}.\n\nCanonical repository: ${packet.canonicalRepo || 'Drive-only / unresolved'}\n\nSource paths: ${packet.sourcePaths.join(', ') || 'Read the source-of-truth document'}\n\nSource of truth: ${packet.sourceOfTruth || 'Read canonical repository instructions'}\n\nValidation: ${packet.validation.command || 'Resolve checks in canonical repository; no command declared'}\n\nIssues: ${packet.locations.issues || 'not applicable'}\n\nPRs: ${packet.locations.pullRequests || 'not applicable'}\n\n## Resume and handoff\n\n${packet.instructions.map(item => `- ${item}`).join('\n')}\n\n## Complete machine-readable packet\n\n\`\`\`json\n${JSON.stringify(packet, null, 2)}\n\`\`\`\n`;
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
