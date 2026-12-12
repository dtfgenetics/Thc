import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const planPath = new URL('./authorize-dtfseeds-release.mjs', import.meta.url);
const head = 'a'.repeat(40);
const lanes = (enabled = []) => Object.fromEntries(
  ['publicSuite','wordpress','education','harvestOutdoor'].map(name => [name, enabled.includes(name)]));
const all = Object.keys(lanes());
function check({ event = 'push', request = 'auto', mode = 'auto', forceFull = false,
  paths = ['publicSuite'], revision = head, deploy = paths.length > 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dtf-admission-'));
  try {
    const plan = join(dir, 'plan.json'), output = join(dir, 'output');
    writeFileSync(plan, JSON.stringify({ mode, head: revision, forceFull, deploy, lanes: lanes(paths) }));
    execFileSync(process.execPath, [planPath.pathname,plan,event,request,head],
      { env: { ...process.env, GITHUB_OUTPUT: output }, stdio: 'pipe' });
    return Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').map(line => line.split('=')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('review-only preview never opens the production deployment job', () => {
  assert.deepEqual(check({ event:'workflow_dispatch', request:'preview', forceFull:true, paths:all }),
    { deploy:'false', decision:'preview' });
});
test('automatic full reconciliation is held even if all lanes are valid', () => {
  for (const event of ['push','workflow_dispatch']) {
    assert.deepEqual(check({ event, forceFull:true, paths:all }),
      { deploy:'false', decision:'full-review-required' });
  }
});
test('normal auto, explicit full and exact manual lane remain available', () => {
  assert.equal(check().deploy,'true');
  assert.equal(check({ event:'workflow_dispatch',request:'full',mode:'full',forceFull:true,paths:all }).deploy,'true');
  assert.equal(check({ event:'workflow_dispatch',request:'publicSuite',mode:'publicSuite' }).deploy,'true');
  assert.equal(check({ paths:[] }).decision,'no-changes');
});
test('never admit a mismatched revision, event or widened manual lane', () => {
  for (const args of [
    { revision:'b'.repeat(40) },
    { event:'pull_request' },
    { event:'push',request:'full',mode:'full',forceFull:true,paths:all },
    { event:'workflow_dispatch',request:'publicSuite',mode:'publicSuite',paths:['publicSuite','wordpress'] },
    { deploy:false }
  ]) assert.throws(() => check(args), /release admission/i);
});
