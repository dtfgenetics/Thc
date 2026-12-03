#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCycle, parseCycleOptions } from './run-orchestrator-cycle.mjs';
import { runCommand } from './run-orchestrator-codex.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export function parseReadyOptions(argv, config) {
  const local = {}, cycleArgs = [];
  for (let i = 0; i < argv.length; i++) {
    const match = argv[i].match(/^--(runtime-path|status-file|evidence-file)(?:=(.*))?$/);
    if (!match) { cycleArgs.push(argv[i]); continue; }
    if (match[1] in local) throw new Error(`Repeated option: --${match[1]}`);
    const value = match[2] ?? argv[++i];
    if (!value || value.startsWith('--') || /[\r\n\0]/.test(value)) throw new Error(`Invalid --${match[1]}`);
    local[match[1]] = value;
  }
  if (argv.some(value => /^--(?:issue|resume|all)(?:=|$)/.test(value))) throw new Error('Ready runner selects exactly one existing eligible issue; issue/resume/all overrides are not supported');
  const hasBudget = argv.some(value => /^--timeout-minutes(?:=|$)/.test(value));
  const options = parseCycleOptions(['--issue=1', `--repo=${config.controlRepository}`, ...(hasBudget ? [] : ['--timeout-minutes=45']), ...cycleArgs]);
  if (options.help) return options;
  if (options.repository !== config.controlRepository) throw new Error('Runner repository must match configured controlRepository');
  delete options.issue;
  return { ...options, runtimePath: local['runtime-path'], statusFile: local['status-file'] && path.resolve(local['status-file']), evidenceFile: local['evidence-file'] && path.resolve(local['evidence-file']) };
}

export function redactRunnerError(error, environment = process.env) {
  let message = String(error?.message || error || 'Unknown runner failure');
  for (const [name, value] of Object.entries(environment)) {
    if (/token|secret|password|api.?key|credential/i.test(name) && typeof value === 'string' && value.length >= 8) message = message.split(value).join('[REDACTED]');
  }
  return message.replace(/(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]+/g, '[REDACTED]').replace(/(Bearer\s+)[^\s"']+/gi, '$1[REDACTED]').slice(0,4000);
}

export async function observeReadyJob(options, { writeStatus = () => {}, writeEvidence = () => {}, job = runReadyJob, now = () => new Date().toISOString() } = {}) {
  const startedAt = now();
  let phase = 'starting', selectedIssue = null;
  const record = state => ({ schemaVersion: 1, state, startedAt, updatedAt: now(), repository: options.repository, executionRequested: Boolean(options.execute), executed: options.execute ? null : false });
  const onPhase = (next, details = {}) => {
    if (typeof next !== 'string' || !/^[a-z][a-z-]{0,63}$/.test(next)) throw new Error('Invalid runner phase');
    phase = next;
    if (Number.isSafeInteger(details.selectedIssue) && details.selectedIssue > 0) selectedIssue = details.selectedIssue;
    writeEvidence({ ...record('running'), phase, selectedIssue });
  };
  try {
    writeStatus(record('running'));
    onPhase('starting');
    const result = await job(options, { onPhase });
    const publication = result.outcome?.publication;
    const state = result.state === 'idle' ? 'idle' : !options.execute ? 'preview' : ['ready-for-verification','already-verifying'].includes(result.outcome?.state) ? 'ready-for-verification' : 'cycle-returned';
    const executed = !options.execute || result.state === 'idle' ? false : typeof result.executed === 'boolean' ? result.executed : null;
    const receipt = { ...record(state), executed, selectedIssue: result.selectedIssue || selectedIssue, head: publication?.head || null, prNumber: publication?.prNumber || null, prUrl: publication?.prUrl || null };
    writeEvidence({ ...receipt, phase });
    writeStatus(receipt);
    return receipt;
  } catch (error) {
    // Diagnostics belong only in the private evidence file, never in the receipt.
    const receipt = { ...record('failed'), selectedIssue, reason: 'Ready job did not complete; inspect private runner/job evidence before resuming.' };
    try { writeEvidence({ ...receipt, phase, diagnostic: redactRunnerError(error) }); } catch {}
    try { writeStatus(receipt); } catch {}
    throw error;
  }
}

export async function runReadyJob(options, { run = runCommand, cycle = runCycle, controlRoot = root, onPhase = () => {} } = {}) {
  onPhase('planning');
  const result = await run(process.execPath, [path.join(controlRoot, 'scripts/orchestrator.mjs'), 'plan'], { cwd: controlRoot, env: { ...process.env, GITHUB_REPOSITORY: options.repository }, timeoutMs: 120000 });
  if (result.code !== 0 || result.stopReason) throw new Error(`Existing scheduler plan failed: ${result.stderr || result.stopReason || result.code}`);
  const plan = JSON.parse(result.stdout);
  if (plan.ok !== true || plan.repo !== options.repository || !Array.isArray(plan.plannedClaims)) throw new Error('Existing scheduler returned an invalid plan; no job dispatched');
  if (!plan.plannedClaims.length) return { state: 'idle', repository: options.repository, reason: 'Existing scheduler has no eligible ready job', executed: false };
  const issue = plan.plannedClaims[0].issueNumber;
  if (!Number.isSafeInteger(issue) || issue < 1 || plan.plannedClaims.filter(claim => claim.issueNumber === issue).length !== 1) throw new Error('Existing scheduler first candidate is not uniquely identifiable; no job dispatched');
  // Preserve scheduler order. runCycle rechecks acceptance, current eligibility,
  // credentials, capacity and immutable assignment before any targeted dispatch.
  onPhase('selected', { selectedIssue: issue });
  const outcome = await cycle({ ...options, issue }, { onPhase });
  return { state: options.execute ? 'cycle-returned' : 'preview', repository: options.repository, selectedIssue: issue, executed: !options.execute ? false : typeof outcome.executed === 'boolean' ? outcome.executed : null, outcome };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(root, 'data/worker-orchestrator.json'), 'utf8'));
    const options = parseReadyOptions(process.argv.slice(2), config);
    if (options.help) console.log('node scripts/run-ready-orchestrator-job.mjs [--execute] [--timeout-minutes 45] [--work-root /isolated/root] [--runtime-path directories] [--status-file status.json] [--evidence-file private.json]');
    else {
      if (options.runtimePath) process.env.PATH = options.runtimePath + path.delimiter + (process.env.PATH || '');
      const writeStatus = value => { if (options.statusFile) { fs.mkdirSync(path.dirname(options.statusFile), { recursive: true }); fs.writeFileSync(options.statusFile, JSON.stringify(value, null, 2) + '\n'); } };
      const evidenceFile = options.evidenceFile || (options.statusFile && options.statusFile + '.private.json');
      if (evidenceFile && options.statusFile && path.resolve(evidenceFile) === path.resolve(options.statusFile)) throw new Error('Private evidence must use a different file from the status receipt');
      const writeEvidence = value => { if (evidenceFile) { fs.mkdirSync(path.dirname(evidenceFile), { recursive: true }); fs.writeFileSync(evidenceFile, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); } };
      console.log(JSON.stringify(await observeReadyJob(options, { writeStatus, writeEvidence }), null, 2));
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
