import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareIntake } from './prepare-orchestrator-intake.mjs';
const fixture = () => ({ options: { issue: '7', repo: 'dtfgenetics/Thc', project: 'tools', acceptance: 'Actual regression reproduced|Regression fixed', resources: 'tool.example', 'verification-profile': 'tool-checks', 'production-impact': 'false' }, issue: { number: 7, state: 'open', body: 'Keep human requirements.', labels: [], html_url: 'https://github.com/dtfgenetics/Thc/issues/7', updated_at: '2026-12-01T12:00:00Z' }, execution: { projects: [{ id: 'tools', canonicalRepo: 'dtfgenetics/Tools' }] }, registry: {}, config: { controlRepository: 'dtfgenetics/Thc', workerKinds: { code: { label: 'worker:code' } }, labels: { ready: 'worker:ready' } }, profiles: { profiles: { 'tool-checks': {} } }, root: '/control' });
test('existing issue adoption delegates to planner without ready or duplicate creation', () => {
  const data = fixture();
  const before = JSON.stringify(data.issue);
  const packet = prepareIntake(data);
  assert.equal(packet.status, 'prepared-not-applied');
  assert.equal(packet.preview.env.GITHUB_REPOSITORY, 'dtfgenetics/Thc');
  assert.ok(packet.preview.args.includes('--target-repository=dtfgenetics/Tools'));
  assert.ok(!packet.adoption.args.includes('--ready=true'));
  assert.ok(packet.adoption.args.includes('--apply=true'));
  assert.equal(JSON.stringify(data.issue), before);
});
test('managed plans, active jobs and labels cannot be blindly reimported', () => {
  for (const body of ['<!-- worker-plan:{} -->', '<!-- worker-orchestrator:{} -->']) {
    const data = fixture(); data.issue.body = body;
    assert.throws(() => prepareIntake(data), /already/);
  }
  const data = fixture(); data.issue.labels = [{ name: 'worker:ready' }];
  assert.throws(() => prepareIntake(data), /reconcile/);
});
test('missing explicit readiness criteria and unsupported external issues fail', () => {
  for (const key of ['acceptance','resources','verification-profile','production-impact']) {
    const data = fixture(); delete data.options[key];
    assert.throws(() => prepareIntake(data));
  }
  const external = fixture(); external.options.repo = 'dtfgenetics/Tools';
  assert.throws(() => prepareIntake(external), /control repository/);
  const pr = fixture(); pr.issue.pull_request = {};
  assert.throws(() => prepareIntake(pr), /not a pull request/);
});
