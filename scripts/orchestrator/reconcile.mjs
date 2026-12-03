import { isLeaseExpired, recoveryDisposition } from './leases.mjs'
import { isDeepStrictEqual } from 'node:util'

export function classifyReconciliation({ job, branchExists = false, uniqueCommits = 0, openPr = null, mergedPr = null, deploymentInProgress = false, now = new Date() }) {
  if (!job) return { action: branchExists ? 'ORPHAN_BRANCH' : 'NOOP', reason: branchExists ? 'branch-without-job' : 'no-job-no-branch' }

  if (mergedPr) {
    return { action: 'MARK_MERGED', reason: 'merged-pr-found', prNumber: mergedPr.number, mergeSha: mergedPr.merge_commit_sha || mergedPr.mergeSha || null }
  }

  if (openPr) {
    return { action: 'PRESERVE_PR', reason: 'open-pr-found', prNumber: openPr.number, branch: job.branch || null }
  }

  if (!job.lease) {
    if (branchExists && Number(uniqueCommits) > 0) return { action: 'RECOVER_BRANCH', reason: 'unique-work-without-lease', branch: job.branch || null }
    return { action: 'REQUEUE', reason: branchExists ? 'branch-no-active-lease-no-unique-work' : 'missing-lease-and-branch' }
  }

  if (!isLeaseExpired(job.lease, now)) return { action: 'ACTIVE', reason: 'lease-valid', leaseId: job.lease.leaseId }

  const disposition = recoveryDisposition({
    job,
    hasBranch: branchExists,
    uniqueCommits: Number(uniqueCommits) > 0,
    openPr: false,
    deploymentInProgress,
    now,
  })

  if (disposition.action === 'requeue') return { action: 'REQUEUE', reason: 'expired-lease-no-unique-work' }
  if (disposition.action === 'repair-same-branch') return { action: 'RECOVER_BRANCH', reason: 'expired-lease-unique-work', branch: job.branch || null }
  if (disposition.action === 'block-release-reconcile') return { action: 'BLOCK_RELEASE', reason: 'deployment-in-progress', branch: job.branch || null }
  return { action: 'BLOCK', reason: 'expired-lease-ambiguous-state' }
}

export function reconciliationNeedsMutation(result) {
  return !['NOOP', 'ACTIVE'].includes(result?.action)
}

/** Read-only eligibility check. A caller must still acquire exclusive ownership,
 * recheck remote evidence, and use the existing dispatcher before any mutation. */
export function inspectSetupRecovery({ job, assignment, remoteHead, pullRequests, ownerStopped, resourcesAvailable, now = new Date() } = {}) {
  const reasons = []
  if (!job || job.state !== 'LEASED') return { ok: false, reasons: ['not-leased-setup'] }
  if (!job.lease?.leaseId || !job.lease?.workerId || !job.lease?.expiresAt) reasons.push('missing-lease-identity')
  else {
    try { if (!isLeaseExpired(job.lease, now)) reasons.push('active-lease') }
    catch { reasons.push('invalid-lease-time') }
  }
  if (ownerStopped !== true) reasons.push('owner-not-confirmed-stopped')
  if (resourcesAvailable !== true) reasons.push('resource-availability-unconfirmed')
  if (job.executor || job.prNumber != null || job.expectedHeadSha || job.mergeSha) reasons.push('candidate-or-executor-exists')
  if (!Array.isArray(job.history) || job.history.length !== 1 || job.history[0]?.from !== 'READY' || job.history[0]?.to !== 'LEASED' || job.history[0]?.event !== 'dispatch') reasons.push('setup-only-history-unproven')
  if (job.branchProvisioned !== true || !job.branch || !/^[a-f0-9]{40}$/i.test(job.baseSha || '') || remoteHead !== job.baseSha) reasons.push('original-branch-head-unconfirmed')
  if (!Array.isArray(pullRequests) || pullRequests.length !== 0) reasons.push('pr-absence-unconfirmed')
  if (!Number.isSafeInteger(job.attempt) || job.attempt < 0 || !Number.isSafeInteger(job.maxAttempts) || job.attempt >= job.maxAttempts) reasons.push('retry-budget-exhausted-or-invalid')
  if (job.productionImpact !== false || !Array.isArray(job.productionTargets) || job.productionTargets.length || !['code','repo-maintenance'].includes(job.workerKind)) reasons.push('unsupported-production-or-worker-scope')
  const keys = ['jobId','issueId','repository','project','canonicalDomain','dispatchMode','workerKind','branch','baseBranch','baseSha','resourceSet','allowedPaths','verificationProfile','dependencies','acceptanceCriteria','productionImpact','productionTargets']
  if (!assignment || keys.some(key => !Object.hasOwn(assignment,key) || !Object.hasOwn(job,key) || !isDeepStrictEqual(assignment[key],job[key]))) reasons.push('assignment-changed-or-unconfirmed')
  if (!Array.isArray(job.resourceSet) || !job.resourceSet.length || !Array.isArray(job.allowedPaths) || !job.allowedPaths.length || !Array.isArray(job.acceptanceCriteria) || !job.acceptanceCriteria.length || !job.verificationProfile) reasons.push('explicit-scope-required')
  return { ok: reasons.length === 0, reasons }
}
