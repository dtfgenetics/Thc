import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createLease, isLeaseExpired } from './leases.mjs'
import { transitionJob } from './state.mjs'
import { buildClaim, planClaims, leaseTtlMinutes } from './core.mjs'

export const setupIssueDigest = issue => createHash('sha256').update(JSON.stringify([issue.number, issue.title, issue.body, issue.labels, issue.updated_at])).digest('hex')
export function setupAssignment(job) {
  return [job.jobId, job.issueId, job.title, job.project, job.repository, job.canonicalDomain || null, job.dispatchMode || 'local', job.workerKind, job.branch, job.baseBranch, job.baseSha || null, job.branchProvisioned !== false, job.resourceSet, job.allowedPaths, job.verificationProfile, job.acceptanceCriteria, job.dependencies || [], Boolean(job.productionImpact), job.productionTargets || []]
}
export const setupAssignmentDigest = job => createHash('sha256').update(JSON.stringify(setupAssignment(job))).digest('hex')
export function prBlocksSetup(pr, { repository, issueNumber, branch }) {
  if (typeof pr.head?.ref !== 'string' || (pr.body !== null && typeof pr.body !== 'string')) throw new Error('PR recovery evidence is incomplete')
  const escaped = repository.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const reference = new RegExp('(?:https?://github\\.com/' + escaped + '/issues/|(?:^|[^\\w.-])' + escaped + '#)' + issueNumber + '(?!\\d)', 'i')
  return pr.head.ref === branch || reference.test(pr.body || '')
}
export function assertSetupOnly(job, { now = new Date(), limit = 3 } = {}) {
  if (job?.schemaVersion !== 2 || !['READY', 'LEASED'].includes(job.state)) throw new Error('Only interrupted READY/LEASED setup can recover')
  if (job.lease && (typeof job.lease.leaseId !== 'string' || !job.lease.leaseId.trim() || typeof job.lease.workerId !== 'string' || !job.lease.workerId.trim() || typeof job.lease.expiresAt !== 'string' || !Number.isFinite(Date.parse(job.lease.expiresAt)))) throw new Error('Setup lease owner or expiry is ambiguous')
  if ((job.lease && !isLeaseExpired(job.lease, now)) || (job.state === 'LEASED' && !job.lease)) throw new Error('Setup has a live or ambiguous lease owner')
  if (job.executor || job.prNumber || job.expectedHeadSha || job.verification || job.mergeSha || job.repair || job.lastFailure) throw new Error('Existing executor/candidate/verification requires supervised recovery')
  const history = job.history || []
  if (!history.some(item => item.event === 'dispatch') || history.some(item => /executor|handoff|verif|publish|^start$/i.test(item.event || '') || ['RUNNING','VERIFYING','PR_OPEN','MERGED','DEPLOYING','REPAIRING'].includes(item.to))) throw new Error('Setup execution history is missing or contains candidate work')
  if (!job.branch || !job.baseBranch || job.branch === job.baseBranch || !/^[\w][\w./-]+$/.test(job.branch) || job.branch.includes('..')) throw new Error('Assigned setup branch is unsafe or unresolved')
  if (job.branchProvisioned === false ? job.baseSha != null : !/^[a-f\d]{40}$/i.test(job.baseSha || '')) throw new Error('Setup branch/base provenance is ambiguous')
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(job.maxAttempts) || job.maxAttempts < 1 || !Number.isSafeInteger(job.attempt ?? 0) || (job.attempt ?? 0) < 0 || (job.attempt ?? 0) + 1 >= limit) throw new Error('Setup retry budget is invalid or exhausted')
}
function jobFrom(issue) {
  if (issue.state !== 'open' || issue.pull_request) throw new Error('Setup issue is not open work')
  const matches = [...String(issue.body || '').matchAll(/<!-- worker-orchestrator:(\{.*?\}) -->/gs)]
  if (matches.length !== 1) throw new Error('Setup job marker is missing or ambiguous')
  return JSON.parse(matches[0][1])
}
function assertClaim(job, claim) {
  const fresh = { ...job, title: claim.title, project: claim.project, repository: claim.repository, canonicalDomain: claim.canonicalDomain || null, dispatchMode: claim.dispatchMode, workerKind: claim.kind, branch: claim.branch, baseBranch: claim.base, resourceSet: claim.resourceSet, allowedPaths: claim.allowedPaths, verificationProfile: claim.verificationProfile, acceptanceCriteria: claim.acceptanceCriteria, dependencies: claim.dependencies, productionImpact: claim.productionImpact, productionTargets: claim.productionTargets }
  if (!isDeepStrictEqual(setupAssignment(job), setupAssignment(fresh))) throw new Error('Accepted setup assignment changed; preserve the branch')
}

/** Uses the existing scheduler/lease/state machine. All remote operations are
 * injected, allowing proof failures and ownership races to be tested offline. */
export function recoverSetup({ issueNumber, expectedDigest, config, workerId, apply = false }, io) {
  const issue = io.readIssue(issueNumber), job = jobFrom(issue)
  if (job.issueId !== issueNumber || typeof job.jobId !== 'string' || !job.jobId) throw new Error('Setup marker belongs to another or ambiguous job')
  if (!expectedDigest || setupIssueDigest(issue) !== expectedDigest) throw new Error('Setup issue changed since preflight')
  const labels = new Set((issue.labels || []).map(label => typeof label === 'string' ? label : label.name))
  if ([config.labels.blocked, config.labels.running, config.labels.verifying, config.labels.failed, config.labels.quarantined, config.labels.done, config.labels.integrationReady, config.labels.retry].filter(Boolean).some(label => labels.has(label)) || (job.state === 'READY' && (!labels.has(config.labels.ready) || labels.has(config.labels.claimed)))) throw new Error('Setup lifecycle labels block or contradict recovery')
  const retry = io.retryPolicies.policies?.[job.retryPolicy || io.retryPolicies.defaultPolicy]
  const limits = [job.maxAttempts, config.lease?.maxAttempts, retry?.maxAttempts]
  if (limits.some(limit => !Number.isSafeInteger(limit) || limit < 1)) throw new Error('Setup retry budget is invalid')
  const limit = Math.min(...limits)
  assertSetupOnly(job, { now: io.now(), limit })
  assertClaim(job, buildClaim(issue, config))
  const assertRemote = () => {
    const branches = io.listBranches(job.repository)
    if (!Array.isArray(branches) || branches.some(item => typeof item.name !== 'string' || !/^[a-f\d]{40}$/i.test(item.commit?.sha || ''))) throw new Error('Branch evidence is incomplete')
    const matches = branches.filter(item => item.name === job.branch)
    if (job.branchProvisioned === false ? matches.length !== 0 : matches.length !== 1 || matches[0].commit.sha !== job.baseSha) throw new Error('Assigned remote branch moved, disappeared or contains unique work')
    const prs = io.listPrs(job.repository, job.branch)
    if (!Array.isArray(prs) || prs.length) throw new Error('Prior or current PR/candidate blocks setup recovery')
  }
  const assertEligible = () => {
    const stateLabels = new Set(Object.values(config.labels || {}))
    const synthetic = { ...issue, labels: [...(issue.labels || []).filter(label => !stateLabels.has(typeof label === 'string' ? label : label.name)), { name: config.labels.ready }] }
    const ready = [...io.listReady().filter(item => item.number !== issueNumber), synthetic]
    const active = io.listActive().filter(item => Number(item.issueNumber || item.issueId) !== issueNumber)
    if (active.some(item => item.malformed || item.expired)) throw new Error('Other lease ownership is ambiguous; reconcile before setup recovery')
    const claims = planClaims(ready, active, config, io.satisfiedDependencies(ready))
    const matches = claims.filter(item => item.issueNumber === issueNumber)
    if (matches.length !== 1) throw new Error('Setup is not scheduler eligible: capacity, resources, priority or dependencies')
    assertClaim(job, matches[0])
  }
  assertRemote(); assertEligible()
  if (!apply) return { ok: true, mode: 'recover-setup-dry-run', job }
  const fresh = io.readIssue(issueNumber)
  if (setupIssueDigest(fresh) !== expectedDigest) throw new Error('Setup owner or assignment changed before lease renewal')
  assertRemote(); assertEligible()
  // Check the issue again after the remote/scheduler reads, immediately before write.
  if (setupIssueDigest(io.readIssue(issueNumber)) !== expectedDigest) throw new Error('Setup owner changed during recovery proof')
  const now = io.now().toISOString()
  let next = job.state === 'LEASED' ? transitionJob(job, 'LEASE_EXPIRED', { now, event: 'setup-lease-expired' }) : job
  if (next.state !== 'READY') next = transitionJob({ ...next, lease: null }, 'READY', { now, event: 'setup-recovery-ready' })
  const lease = createLease({ workerId, workerKind: job.workerKind, ttlMinutes: leaseTtlMinutes(config), now })
  next = transitionJob({ ...next, lease, attempt: Number(job.attempt || 0) + 1 }, 'LEASED', { now, event: 'setup-recovery-leased' })
  io.save(fresh, next)
  const readback = jobFrom(io.readIssue(issueNumber))
  if (!isDeepStrictEqual(readback, next)) throw new Error('Recovery lease readback differs; reconcile without launching an executor')
  io.syncLabels(fresh)
  return { ok: true, mode: 'recover-setup', job: next }
}

export function assertEmptySetupCheckout(evidence, { job, checkout, names, index, head, branch }) {
  if (!evidence || evidence.schemaVersion !== 1 || evidence.runner !== 'dtf-orchestrator-cycle' || evidence.checkout !== checkout || evidence.assignment !== setupAssignmentDigest(job) || !['cloned-no-checkout','fetched'].includes(evidence.lastSafePhase)) throw new Error('Partial checkout lacks matching runner-created setup evidence; supervised selection required')
  if (job.branchProvisioned === false || head !== job.baseSha || branch !== job.baseBranch || names.length !== 1 || names[0] !== '.git' || index) throw new Error('Partial materialization or human work is ambiguous; checkout preserved for supervised recovery')
}
