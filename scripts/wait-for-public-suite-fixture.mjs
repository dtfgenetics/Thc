import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';

const exec = promisify(execFile);
const transient = error => /HTTP (?:404|429|5[0-9]{2})(?:[:\s]|$)/.test(String(error?.stderr ?? error?.message ?? ''));

export async function waitForExactRun({ runId, expectedSha, readRun, attempts = 120, sleep = () => setTimeout(10_000) }) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let run;
    try {
      run = await readRun();
    } catch (error) {
      if (!transient(error) || attempt === attempts) throw error;
      await sleep();
      continue;
    }
    if (String(run?.id) !== runId || run.event !== 'workflow_dispatch') throw new Error('Fixture run identity mismatch');
    if (run.head_sha !== expectedSha) throw new Error('Fixture revision mismatch: expected ' + expectedSha + ', got ' + run.head_sha);
    if (run.status === 'completed') {
      if (run.conclusion !== 'success') throw new Error('Fixture build concluded ' + run.conclusion);
      return;
    }
    if (attempt < attempts) await sleep();
  }
  throw new Error('Timed out waiting for exact fixture build ' + runId);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [repo, runId, expectedSha] = process.argv.slice(2);
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo || '') ||
      !/^\d+$/.test(runId || '') || !/^[a-f0-9]{40}$/.test(expectedSha || '')) {
    throw new Error('Expected repository, numeric run ID, and exact Git commit SHA');
  }
  // Poll metadata directly. The CLI watch endpoint can briefly return 404
  // even after the freshly dispatched run has been assigned an ID.
  const endpoint = 'repos/' + repo + '/actions/runs/' + runId;
  await waitForExactRun({ runId, expectedSha, readRun: async () => {
    const { stdout } = await exec('gh', ['api', '--method', 'GET', endpoint], { timeout: 15_000 });
    return JSON.parse(stdout);
  } });
  console.log('Verified successful fixture build ' + runId + ' at ' + expectedSha);
}
