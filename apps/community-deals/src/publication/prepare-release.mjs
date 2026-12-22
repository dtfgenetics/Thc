import {buildSnapshot} from './snapshot.mjs';
import {stageSnapshot} from './stage.mjs';

// No side effects. The caller must resolve trusted contexts from private authenticated storage.
// Only release.body is a public artifact; rejected diagnostics are private.
export function prepareRelease(candidates, trustedContexts, now, previous = null) {
  const {snapshot,rejected} = buildSnapshot(candidates,trustedContexts,now);
  return {release:stageSnapshot(snapshot,previous),rejected};
}
