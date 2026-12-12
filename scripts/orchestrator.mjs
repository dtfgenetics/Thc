#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { recoverSetup, prBlocksSetup } from './orchestrator/setup-recovery.mjs'
import { ensureOrchestratorLabels } from './orchestrator/labels.mjs'
import { dependencyBlockers, dependencyIssueNumber, loadConfig, planClaims, planMetadataFromIssue, leaseTtlMinutes, maxAttempts } from './orchestrator/core.mjs'
import { createLease, heartbeatLease, isLeaseExpired } from './orchestrator/leases.mjs'
import { newJob, transitionJob } from './orchestrator/state.mjs'
import { buildOperatorStatus } from './orchestrator/operator-status.mjs'
import { selectDispatchClaims } from './orchestrator/dispatch-selection.mjs'
import { openIssuesWithLabel } from './orchestrator/github-issues.mjs'

const MARKER_RE = /<!-- worker-orchestrator:(\{.*?\}) -->/s

function capture(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim()
  } catch (error) {
    if (allowFailure) return ''
    throw error
  }
}

function json(args, fallback = null) {
  const text = capture(args, { allowFailure: fallback !== null })
  return text ? JSON.parse(text) : fallback
}

function parseArgs(argv) {
  const [command = 'plan', ...rest] = argv
  const options = Object.fromEntries(rest.filter((arg) => arg.startsWith('--')).map((arg) => {
    const raw = arg.slice(2)
    const at = raw.indexOf('=')
    return at === -1 ? [raw, 'true'] : [raw.slice(0, at), raw.slice(at + 1)]
  }))
  return { command, options }
}

function repoFromEnvOrGh() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY
  return capture(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])
}

function listReadyIssues(repo, config) {
  return openIssuesWithLabel(repo, config.labels.ready, capture)
}

function resolveSatisfiedDependencies(repo, readyIssues, config) {
  const dependencyNumbers = [...new Set(readyIssues.flatMap((issue) =>
    planMetadataFromIssue(issue).dependencies
      .map(dependencyIssueNumber)
      .filter((value) => Number.isInteger(value) && value > 0)
  ))].sort((a, b) => a - b)

  const satisfied = []
  const states = []
  for (const number of dependencyNumbers) {
    const dependencyIssue = json(['api', `repos/${repo}/issues/${number}`], {})
    if (!dependencyIssue?.number || dependencyIssue.pull_request) {
      states.push({ issueNumber: number, satisfied: false, reason: 'missing-or-not-job-issue' })
      continue
    }
    const labels = new Set((dependencyIssue.labels || []).map((label) => label.name))
    const marker = parseMarker(dependencyIssue)
    const done = labels.has(config.labels.done) || marker?.state === 'DONE'
    if (done) satisfied.push(String(number))
    states.push({
      issueNumber: number,
      satisfied: done,
      reason: done ? 'done' : `state:${marker?.state || dependencyIssue.state || 'unknown'}`,
    })
  }
  return { satisfied, states }
}

function parseMarker(issue) {
  const marker = String(issue?.body || '').match(MARKER_RE)
  if (!marker) return null
  try {
    return JSON.parse(marker[1])
  } catch {
    return null
  }
}

function replaceMarker(body, payload) {
  const marker = `<!-- worker-orchestrator:${JSON.stringify(payload)} -->`
  return `${String(body || '').replace(/\n?<!-- worker-orchestrator:\{.*?\} -->/s, '').trim()}\n\n${marker}`.trim()
}

function editIssueBody(repo, issue, payload) {
  const body = replaceMarker(issue.body, payload)
  capture(['issue', 'edit', String(issue.number), '--repo', repo, '--body', body])
}

function listActiveClaims(repo, config) {
  const issues = openIssuesWithLabel(repo, config.labels.claimed, capture)
  return issues.map((issue) => {
    const payload = parseMarker(issue)
    if (!payload) return { issueNumber: issue.number, project: 'general', active: true, malformed: true }
    const expired = payload.lease ? isLeaseExpired(payload.lease) : false
    const active = payload.schemaVersion === 2
      ? Boolean(payload.lease && !expired)
      : true
    return {
      issueNumber: issue.number,
      project: payload.project || 'general',
      active,
      expired,
      ...payload,
    }
  })
}

function ensureLabels(repo, config) {
  return ensureOrchestratorLabels(repo, config, capture)
}

function branchExists(repo, branch) {
  return Boolean(capture(['api', `repos/${repo}/git/ref/heads/${branch}`, '--jq', '.ref'], { allowFailure: true }))
}

function createBranch(repo, claim) {
  if (branchExists(repo, claim.branch)) throw new Error(`Refusing to reuse existing branch ${claim.branch}`)
  const baseSha = capture(['api', `repos/${repo}/git/ref/heads/${claim.base}`, '--jq', '.object.sha'])
  capture(['api', '--method', 'POST', `repos/${repo}/git/refs`, '-f', `ref=refs/heads/${claim.branch}`, '-f', `sha=${baseSha}`])
  return baseSha
}

function claimIssue(repo, claim, config, workerId) {
  const issue = json(['api', `repos/${repo}/issues/${claim.issueNumber}`])
  const labels = new Set((issue.labels || []).map((label) => label.name))
  if (!labels.has(config.labels.ready) || labels.has(config.labels.claimed)) throw new Error(`Issue #${claim.issueNumber} is no longer claimable`)

  const baseSha = claim.externalRepository ? null : createBranch(repo, claim)
  const lease = createLease({ workerId, workerKind: claim.kind, ttlMinutes: leaseTtlMinutes(config) })
  let job = newJob({
    jobId: `issue-${claim.issueNumber}`,
    issueId: claim.issueNumber,
    title: claim.title,
    state: 'READY',
    project: claim.project,
    repository: claim.repository || repo,
    canonicalDomain: claim.canonicalDomain || null,
    dispatchMode: claim.dispatchMode || 'local',
    branchProvisioned: !claim.externalRepository,
    workerKind: claim.kind,
    branch: claim.branch,
    baseBranch: claim.base,
    baseSha,
    resourceSet: claim.resourceSet,
    allowedPaths: claim.allowedPaths,
    verificationProfile: claim.verificationProfile,
    productionTargets: claim.productionTargets,
    productionImpact: claim.productionImpact,
    dependencies: claim.dependencies,
    acceptanceCriteria: claim.acceptanceCriteria,
    maxAttempts: maxAttempts(config),
  })
  job = transitionJob({ ...job, lease }, 'LEASED', { event: 'dispatch' })
  const payload = { ...job, runId: process.env.GITHUB_RUN_ID || null }
  editIssueBody(repo, issue, payload)

  capture([
    'issue', 'edit', String(claim.issueNumber), '--repo', repo,
    '--remove-label', config.labels.ready,
    '--add-label', config.labels.claimed,
  ])
  capture(['issue', 'comment', String(claim.issueNumber), '--repo', repo, '--body', [
    `Worker leased this task as **${claim.kind}** work.`,
    '',
    `- Target repository: \`${claim.repository || repo}\``,
    `- Branch: \`${claim.branch}\``,
    `- Base: \`${claim.base}\`${baseSha ? ` at \`${baseSha}\`` : ' (external branch must be provisioned by an authorized executor)'}`,
    `- Project lane: \`${claim.project}\``,
    `- Resources: \`${claim.resourceSet.length ? claim.resourceSet.join(', ') : 'legacy/unscoped'}\``,
    `- Allowed paths: \`${claim.allowedPaths.length ? claim.allowedPaths.join(', ') : 'legacy/unscoped'}\``,
    `- Verification: \`${claim.verificationProfile || 'repo-control'}\``,
    `- Worker: \`${workerId}\``,
    `- Lease: \`${lease.leaseId}\` until \`${lease.expiresAt}\``,
    '',
    'Completion must return through a pull request and the existing integration gate; direct writes to `main` are not permitted by orchestrator policy.'
  ].join('\n')])

  return payload
}

function requireIssueOption(options) {
  const value = Number(options.issue)
  if (!Number.isInteger(value) || value <= 0) throw new Error('--issue=<number> is required')
  return value
}

function lifecycleIssue(repo, options) {
  const issueNumber = requireIssueOption(options)
  const issue = json(['api', `repos/${repo}/issues/${issueNumber}`])
  const job = parseMarker(issue)
  if (!job || job.schemaVersion !== 2) throw new Error(`Issue #${issueNumber} has no V2 orchestrator job marker`)
  return { issue, job }
}

function startJob(repo, options, config) {
  const { issue, job } = lifecycleIssue(repo, options)
  const workerId = options.worker || process.env.GITHUB_RUN_ID || 'manual-worker'
  const leaseId = options['lease-id']
  if (!leaseId) throw new Error('--lease-id=<id> is required')
  if (!job.lease) throw new Error('Job has no active lease')
  if (job.lease.leaseId !== leaseId || job.lease.workerId !== workerId) throw new Error('Lease ownership does not match')
  if (isLeaseExpired(job.lease)) throw new Error('Lease has expired; reconcile before starting')
  const next = transitionJob(job, 'RUNNING', { event: 'start' })
  editIssueBody(repo, issue, next)
  if (config.labels.running) capture(['issue', 'edit', String(issue.number), '--repo', repo, '--add-label', config.labels.running])
  return next
}

function heartbeatJob(repo, options, config) {
  const { issue, job } = lifecycleIssue(repo, options)
  const workerId = options.worker || process.env.GITHUB_RUN_ID || 'manual-worker'
  const leaseId = options['lease-id']
  if (!leaseId) throw new Error('--lease-id=<id> is required')
  const lease = heartbeatLease(job.lease, { leaseId, workerId, ttlMinutes: leaseTtlMinutes(config) })
  const next = { ...job, lease, updatedAt: new Date().toISOString() }
  editIssueBody(repo, issue, next)
  return next
}

const { command, options } = parseArgs(process.argv.slice(2))
const repo = repoFromEnvOrGh()
const config = loadConfig(options.config || 'data/worker-orchestrator.json')

if (command === 'labels') {
  ensureLabels(repo, config)
  console.log(JSON.stringify({ ok: true, repo, labelsEnsured: true }, null, 2))
  process.exit(0)
}

if (command === 'recover-setup') {
  try {
    const flatten = endpoint => {
      const pages = json(['api', '--paginate', '--slurp', endpoint]);
      if (!Array.isArray(pages) || !pages.length || pages.some(page => !Array.isArray(page))) throw new Error('Remote recovery evidence pagination is incomplete');
      return pages.flat();
    };
    const result = recoverSetup({ issueNumber: requireIssueOption(options), expectedDigest: options['expected-setup'], config, workerId: options.worker || 'setup-recovery', apply: options.apply === 'true' }, {
      now: () => new Date(),
      retryPolicies: JSON.parse(readFileSync(config.policyFiles?.retryPolicies || 'configuration/orchestrator/retry-policies.json', 'utf8')),
      readIssue: number => json(['api', 'repos/'+repo+'/issues/'+number]),
      listBranches: target => flatten('repos/'+target+'/branches?per_page=100'),
      listPrs: (target, branch) => flatten('repos/'+target+'/pulls?state=all&per_page=100').filter(pr => prBlocksSetup(pr, { repository: repo, issueNumber: requireIssueOption(options), branch })),
      listReady: () => listReadyIssues(repo, config),
      listActive: () => flatten('repos/'+repo+'/issues?state=open&per_page=100').filter(issue => !issue.pull_request && String(issue.body || '').includes('<!-- worker-orchestrator:')).map(issue => {
        const payload = parseMarker(issue);
        const malformed = !payload || payload.schemaVersion !== 2 || (payload.lease && (!payload.lease.leaseId || !payload.lease.workerId || !Number.isFinite(Date.parse(payload.lease.expiresAt)))) || (!payload.lease && ['LEASED','RUNNING','VERIFYING','REPAIRING','DEPLOYING','LIVE_VERIFYING'].includes(payload.state));
        const expired = Boolean(payload?.lease && Number.isFinite(Date.parse(payload.lease.expiresAt)) && isLeaseExpired(payload.lease));
        return { ...payload, issueNumber: issue.number, malformed, expired, active: Boolean(malformed || (payload?.lease && !expired)) };
      }),
      satisfiedDependencies: ready => resolveSatisfiedDependencies(repo, ready, config).satisfied,
      save: (issue, job) => editIssueBody(repo, issue, job),
      syncLabels: issue => capture(['issue', 'edit', String(issue.number), '--repo', repo, '--remove-label', config.labels.ready, '--add-label', config.labels.claimed]),
    });
    console.log(JSON.stringify(result, null, 2)); process.exit(0);
  } catch (error) { console.error(JSON.stringify({ ok: false, repo, error: error.message })); process.exit(1); }
}

if (command === 'start') {
  try {
    const job = startJob(repo, options, config)
    console.log(JSON.stringify({ ok: true, repo, mode: 'start', job }, null, 2))
    process.exit(0)
  } catch (error) {
    console.error(JSON.stringify({ ok: false, repo, mode: 'start', error: error.message }, null, 2))
    process.exit(1)
  }
}

if (command === 'heartbeat') {
  try {
    const job = heartbeatJob(repo, options, config)
    console.log(JSON.stringify({ ok: true, repo, mode: 'heartbeat', job }, null, 2))
    process.exit(0)
  } catch (error) {
    console.error(JSON.stringify({ ok: false, repo, mode: 'heartbeat', error: error.message }, null, 2))
    process.exit(1)
  }
}

const ready = listReadyIssues(repo, config)
const active = listActiveClaims(repo, config)
const liveActive = active.filter((claim) => claim.active !== false)
const expired = active.filter((claim) => claim.expired)
const dependencyState = resolveSatisfiedDependencies(repo, ready, config)
const plan = planClaims(ready, liveActive, config, dependencyState.satisfied)
const dependencyBlocked = ready.map((issue) => {
  const metadata = planMetadataFromIssue(issue)
  const blockers = dependencyBlockers(metadata.dependencies, dependencyState.satisfied)
  return blockers.length ? { issueNumber: Number(issue.number), blockers } : null
}).filter(Boolean)

if (command === 'status' || command === 'plan') {
  const operatorStatus = buildOperatorStatus({ activeClaims: active, readyIssues: ready, plannedClaims: plan, dependencyBlocked })
  console.log(JSON.stringify({
    ok: true,
    repo,
    mode: command,
    configVersion: config.version,
    maxWorkers: config.maxWorkers,
    maxWorkersPerProject: config.maxWorkersPerProject,
    maxScopedWorkersPerProject: config.maxScopedWorkersPerProject || config.maxWorkersPerProject,
    activeWorkers: liveActive.length,
    expiredClaims: expired.length,
    availableWorkers: Math.max(0, config.maxWorkers - liveActive.length),
    readyIssues: ready.length,
    dependencyState: dependencyState.states,
    dependencyBlocked,
    plannedClaims: plan,
    activeClaims: active,
    operatorStatus,
  }, null, 2))
  process.exit(0)
}

if (command === 'dispatch') {
  const apply = options.apply === 'true'
  let selected
  try { selected = selectDispatchClaims(plan, options.issue) }
  catch (error) {
    console.error(JSON.stringify({ ok: false, repo, mode: 'dispatch', error: error.message }, null, 2))
    process.exit(1)
  }
  if (!apply) {
    console.log(JSON.stringify({ ok: true, repo, mode: 'dispatch-dry-run', plannedClaims: selected, dependencyBlocked, expiredClaims: expired }, null, 2))
    process.exit(0)
  }

  if (config.safety?.reconcileBeforeDispatch && expired.length > 0) {
    console.error(JSON.stringify({
      ok: false,
      repo,
      mode: 'dispatch',
      error: 'Expired worker leases require reconciliation before dispatch',
      expiredClaims: expired.map((item) => ({ issueNumber: item.issueNumber, branch: item.branch, lease: item.lease })),
    }, null, 2))
    process.exit(1)
  }

  ensureLabels(repo, config)
  const workerId = options.worker || (process.env.GITHUB_RUN_ID ? `github-run:${process.env.GITHUB_RUN_ID}` : 'manual-worker')
  const claimed = []
  const failures = []
  for (const claim of selected) {
    try {
      claimed.push(claimIssue(repo, claim, config, workerId))
    } catch (error) {
      failures.push({ issueNumber: claim.issueNumber, error: error.message })
    }
  }
  console.log(JSON.stringify({ ok: failures.length === 0, repo, mode: 'dispatch', workerId, claimed, failures }, null, 2))
  process.exit(failures.length ? 1 : 0)
}

console.error('Usage: node scripts/orchestrator.mjs <plan|status|labels|dispatch|start|heartbeat> [--apply=true] [--issue=N] [--worker=id] [--lease-id=id] [--config=path]')
process.exit(2)
