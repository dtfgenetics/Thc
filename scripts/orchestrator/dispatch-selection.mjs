// Preserve scheduler eligibility/capacity: selection only narrows its existing plan.
export function selectDispatchClaims(plannedClaims, requestedIssue) {
  if (requestedIssue === undefined) return plannedClaims
  const number = Number(requestedIssue)
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('--issue must be a positive integer')
  const selected = plannedClaims.filter(claim => Number(claim.issueNumber) === number)
  if (selected.length !== 1) throw new Error(`Issue #${number} is not uniquely eligible in the current scheduler plan; inspect capacity, dependencies, resources, ownership and readiness`)
  return selected
}
