export class JournalTransitionError extends Error {
  constructor(message) { super(message); this.name = 'JournalTransitionError'; }
}
const transitions = Object.freeze({
  PREPARED: ['PUBLISHING','ABANDONED'],
  PUBLISHING: ['VERIFYING','SUSPENDED','NEEDS_REVIEW'],
  VERIFYING: ['PUBLISHING','COMMIT_PENDING','SUSPENDED','NEEDS_REVIEW'],
  SUSPENDED: ['RECONCILING','NEEDS_REVIEW'],
  RECONCILING: ['COMMIT_PENDING','SUSPENDED','NEEDS_REVIEW','ABANDONED'],
  COMMIT_PENDING: ['COMMITTED','NEEDS_REVIEW'],
  COMMITTED: ['COMPLETED','NEEDS_REVIEW'],
  NEEDS_REVIEW: ['RECONCILING'],
  COMPLETED: [],
  ABANDONED: []
});
export function assertJournalTransition(from, to) {
  if (!Object.hasOwn(transitions,from) || !transitions[from].includes(to)) throw new JournalTransitionError('Invalid transaction transition: '+from+' -> '+to);
}
export function isTerminalJournalState(state) {
  return state === 'COMPLETED' || state === 'ABANDONED';
}
const attempts = Object.freeze({
  INTENT_RECORDED: ['TRANSPORT_CONFIRMED','DEFINITIVE_FAILURE','UNCERTAIN'],
  TRANSPORT_CONFIRMED: ['VERIFIED','UNCERTAIN'],
  UNCERTAIN: ['VERIFIED','NEEDS_REVIEW'],
  NEEDS_REVIEW: ['VERIFIED'],
  DEFINITIVE_FAILURE: [],
  VERIFIED: []
});
export function assertAttemptTransition(from,to) {
  if (!Object.hasOwn(attempts,from) || !attempts[from].includes(to)) throw new JournalTransitionError('Invalid attempt transition: '+from+' -> '+to);
}
// State transitions are necessary, not sufficient authorization.
// The journal store must also enforce ownership, revision and evidence checks.
