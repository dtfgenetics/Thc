import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForExactRun } from '../wait-for-public-suite-fixture.mjs';

const sha = 'a'.repeat(40);
const base = { id: 42, head_sha: sha, event: 'workflow_dispatch' };
const success = { ...base, status: 'completed', conclusion: 'success' };
async function expectRun(sequence, attempts = 5) {
  let reads = 0;
  await waitForExactRun({
    runId: '42', expectedSha: sha, attempts, sleep: async () => {},
    readRun: async () => {
      const r = sequence[reads++];
      if (r instanceof Error) throw r;
      return r;
    }
  });
  return reads;
}
test('tolerates transient discovery 404, then waits for exact green build', async () => {
  assert.equal(await expectRun([new Error('gh: HTTP 404: Not Found'), { ...base, status: 'queued' }, success]), 3);
});
test('retries GitHub CLI status printed in parentheses on stderr', async () => {
  const error = Object.assign(new Error('Command failed'), { stderr: 'gh: Not Found (HTTP 404)\n' });
  assert.equal(await expectRun([error, success]), 2);
  await assert.rejects(expectRun([Object.assign(new Error('Command failed'), {
    stderr: 'gh: Forbidden (HTTP 403)\n'
  }), success]), /Command failed/);
});
test('fails closed on wrong SHA, wrong run identity, or failed builds', async () => {
  await assert.rejects(expectRun([{...success, head_sha: 'b'.repeat(40)}]), /revision mismatch/);
  await assert.rejects(expectRun([{...success, event: 'push'}]), /identity mismatch/);
  await assert.rejects(expectRun([{...success, id: 43}]), /identity mismatch/);
  await assert.rejects(expectRun([{...success, conclusion: 'failure'}, success]), /concluded failure/);
});
test('does not hide permission errors or wait past the poll budget', async () => {
  await assert.rejects(expectRun([new Error('gh: HTTP 403: Forbidden'), success]), /403/);
  await assert.rejects(expectRun([{...base, status: 'in_progress'}], 1), /Timed out/);
  await assert.rejects(expectRun([new Error('gh: HTTP 404: Not Found')], 1), /404/);
});
