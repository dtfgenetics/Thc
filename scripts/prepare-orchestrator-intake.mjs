#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { resolveProject } from './project-context.mjs';
import { validateAgentContract, inspectContractScope } from './orchestrator/repo-contract.mjs';
import { workerSpec, loadWorkerRegistry } from './orchestrator/executor.mjs';

const list = value => [...new Set(String(value || '').split('|').map(item => item.trim()).filter(Boolean))];
export function readRepositoryContract(repository) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('Invalid canonical repository identity.');
  // Omitting ref intentionally reads the canonical repository's current default branch.
  return JSON.parse(execFileSync('gh', ['api', `repos/${repository}/contents/dtf-agent-contract.json`, '-H', 'Accept: application/vnd.github.raw+json'], { encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
}
export function prepareIntake({ options, issue, execution, registry, games = {}, config, profiles, root, readContract = readRepositoryContract, workerRegistry }) {
  const number = Number(options.issue);
  if (!Number.isInteger(number) || number < 1 || number !== issue.number) throw new Error('A matching positive --issue is required.');
  if (options.repo !== config.controlRepository) throw new Error('Existing planner adopts issues in the control repository only. Preserve external issue provenance and resolve its existing control job explicitly; no duplicate issue is created.');
  if (issue.pull_request || issue.state !== 'open') throw new Error('Intake requires an open issue, not a pull request.');
  if (/<!--\s*worker-(?:orchestrator|plan):/.test(issue.body || '')) throw new Error('Issue already has a managed job or plan; resume/review it instead of importing again.');
  const labels = (issue.labels || []).map(label => typeof label === 'string' ? label : label.name);
  if (labels.some(label => Object.values(config.labels || {}).includes(label))) throw new Error('Issue already has worker state labels; reconcile before intake.');
  const project = resolveProject(options.project, execution, registry, games);
  const repository = project.canonicalRepo || project.repo;
  if (!repository) throw new Error('Project has no canonical GitHub repository.');
  if (!list(options.acceptance).length || !list(options.resources).length) throw new Error('Explicit acceptance criteria and resources are required.');
  const profile = options['verification-profile'];
  if (!profile) throw new Error('An existing explicit verification profile is required.');
  const kind = options['worker-kind'] || 'code';
  if (!config.workerKinds?.[kind]) throw new Error('Unknown worker kind.');
  const impact = options['production-impact'];
  if (!['true', 'false'].includes(impact)) throw new Error('Explicit --production-impact=true or false is required.');
  if (impact === 'false' && list(options['production-targets']).length) throw new Error('Production targets conflict with production-impact=false.');
  let contractEvidence;
  if (repository === config.controlRepository) {
    if (!profiles.profiles?.[profile]) throw new Error('An existing explicit verification profile is required.');
  } else {
    const allowedPaths = list(options['allowed-paths']);
    if (!allowedPaths.length) throw new Error('External intake requires explicit non-empty allowed paths.');
    for (const rule of allowedPaths) {
      const segments = rule.replace(/\/$/, '').split('/');
      if (/^\/|[\\\x00-\x1f\x7f:]/.test(rule) || segments.some(segment => !segment || segment === '.' || segment === '..' || segment.toLowerCase() === '.git')) throw new Error(`Invalid external allowed path: ${rule}`);
    }
    const worker = workerSpec(kind, workerRegistry || loadWorkerRegistry(fileURLToPath(new URL('../configuration/orchestrator/workers.json', import.meta.url))));
    if (worker.productionAccess || worker.requiresProtectedEnvironment) throw new Error('Production workers require the protected release controller; implementation intake cannot authorize them.');
    const contract = validateAgentContract(readContract(repository), { expectedRepository: repository, expectedControlRepository: config.controlRepository });
    if (!Object.hasOwn(contract.verificationProfiles, profile)) throw new Error(`External repository contract rejected intake: verification-profile-not-owned: ${profile}`);
    const gate = inspectContractScope({ repository, baseBranch: config.baseBranch || 'main', workerKind: kind, allowedPaths, verificationProfile: profile }, contract);
    if (!gate.ok) throw new Error(`External repository contract rejected intake: ${gate.violations.map(item => `${item.code}: ${item.detail}`).join('; ')}`);
    if (gate.verificationProfile.commands.some(command => typeof command !== 'string' || !command.trim())) throw new Error('External verification profile must declare executable commands.');
    contractEvidence = { repository, url: `https://github.com/${repository}/blob/${contract.defaultBranch}/dtf-agent-contract.json`, defaultBranch: contract.defaultBranch, verificationProfile: gate.verificationProfile };
  }
  const args = [path.join(root, 'scripts/orchestrator-plan-job.mjs'), `--issue=${number}`, `--project=${project.id}`, `--target-repository=${repository}`, `--worker-kind=${kind}`, `--acceptance=${list(options.acceptance).join('|')}`, `--resources=${list(options.resources).join('|')}`, `--verification-profile=${profile}`, `--production-impact=${impact}`];
  for (const key of ['allowed-paths', 'dependencies', 'production-targets', 'priority']) if (options[key]) args.push(`--${key}=${options[key]}`);
  return { schemaVersion: 1, status: 'prepared-not-applied', source: { repository: options.repo, issue: number, url: issue.html_url, updatedAt: issue.updated_at }, project: project.id, canonicalRepo: repository, ...(contractEvidence ? { agentContract: contractEvidence } : {}),
    preview: { executable: 'node', args, cwd: root, env: { GITHUB_REPOSITORY: options.repo } },
    adoption: { executable: 'node', args: [...args, '--apply=true'], cwd: root, env: { GITHUB_REPOSITORY: options.repo } },
    readyArgument: '--ready=true',
    instructions: ['Run preview using the argument array without shell interpolation. Review its resolved repository, branch, paths, profile and acceptance criteria.', 'Adoption updates the existing issue through orchestrator-plan-job.mjs and preserves its human body. It creates no issue and does not mark ready by default.', 'Re-read the issue immediately before adoption. If it changed, regenerate this packet. Review overlapping PRs and jobs and dependency completion before deliberately adding --ready=true.', 'The existing planner owns all mutation. This helper never executes its adoption command, claims a lease, dispatches work or deploys.'] };
}

function main() {
  const options = {};
  const allowed = new Set(['issue','repo','project','acceptance','resources','verification-profile','worker-kind','production-impact','production-targets','allowed-paths','dependencies','priority']);
  for (const argument of process.argv.slice(2)) {
    const match = argument.match(/^--([^=]+)=(.*)$/);
    if (!match || !allowed.has(match[1])) throw new Error(`Unsupported argument: ${argument}`);
    options[match[1]] = match[2];
  }
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(options.repo || '') || !/^[1-9]\d*$/.test(options.issue || '')) throw new Error('Provide --repo=owner/repository and --issue=number.');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
  const config = read('data/worker-orchestrator.json');
  if (options.repo !== config.controlRepository) throw new Error('Select an existing issue in the configured control repository; external issue adoption is not supported by the existing planner.');
  const issue = JSON.parse(execFileSync('gh', ['api', `repos/${options.repo}/issues/${options.issue}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, stdio: ['ignore','pipe','pipe'] }));
  console.log(JSON.stringify(prepareIntake({ options, issue, execution: read('data/project-execution-registry.json'), registry: read('data/project-registry.json'), games: read('data/game-registry-v2.json'), config, profiles: read('configuration/orchestrator/verification-profiles.json'), root }), null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(`prepare-orchestrator-intake: ${error.message}`); process.exitCode = 1; }
}
