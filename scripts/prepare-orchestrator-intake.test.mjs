import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import { prepareIntake } from './prepare-orchestrator-intake.mjs';
const fixture = () => ({ options: { issue: '7', repo: 'dtfgenetics/Thc', project: 'tools', acceptance: 'Actual regression reproduced|Regression fixed', resources: 'tool.example', 'verification-profile': 'tool-checks', 'production-impact': 'false' }, issue: { number: 7, state: 'open', body: 'Keep human requirements.', labels: [], html_url: 'https://github.com/dtfgenetics/Thc/issues/7', updated_at: '2026-12-01T12:00:00Z' }, execution: { projects: [{ id: 'tools', canonicalRepo: 'dtfgenetics/Thc' }] }, registry: {}, config: { controlRepository: 'dtfgenetics/Thc', workerKinds: { code: { label: 'worker:code' } }, labels: { ready: 'worker:ready' } }, profiles: { profiles: { 'tool-checks': {} } }, root: '/control', readContract() { throw Error('Local intake must not fetch external contracts'); } });
test('existing issue adoption delegates to planner without ready or duplicate creation', () => {
  const data = fixture();
  const before = JSON.stringify(data.issue);
  const packet = prepareIntake(data);
  assert.equal(packet.status, 'prepared-not-applied');
  assert.equal(packet.preview.env.GITHUB_REPOSITORY, 'dtfgenetics/Thc');
  assert.ok(packet.preview.args.includes('--target-repository=dtfgenetics/Thc'));
  assert.ok(!packet.adoption.args.includes('--ready=true'));
  assert.ok(packet.adoption.args.includes('--apply=true'));
  assert.equal(JSON.stringify(data.issue), before);
});

const contractFixture = repository => ({ schemaVersion: 1, repository, controlRepository: 'dtfgenetics/Thc', defaultBranch: 'main', canonicalDomains: ['tools'], sourceRoots: ['scripts/', 'content/'], protectedPaths: ['scripts/release/**'], verificationProfiles: { default: { commands: ['npm test'] }, math: { commands: ['npm test', 'npm run test:math'] } }, production: { directMutation: false, integrationOwner: 'dtfgenetics/Thc' } });
function externalFixture() {
  const data = fixture();
  data.execution.projects[0].canonicalRepo = 'dtfgenetics/Tools';
  data.options['verification-profile'] = 'default';
  data.options['allowed-paths'] = 'scripts/tool.mjs|scripts/tool.test.mjs';
  data.config.baseBranch = 'main';
  data.workerRegistry = { workers: { code: { productionAccess: false }, 'repo-maintenance': { productionAccess: false }, release: { productionAccess: true, requiresProtectedEnvironment: true } } };
  data.readContract = repository => contractFixture(repository);
  return data;
}
test('external contract-owned profile works without control profile and preserves read-only provenance', () => {
  const data = externalFixture();
  let reads = 0;
  data.readContract = repository => { reads++; assert.equal(repository, 'dtfgenetics/Tools'); return contractFixture(repository); };
  const before = JSON.stringify(data.issue);
  const packet = prepareIntake(data);
  assert.equal(reads, 1);
  assert.equal(packet.agentContract.verificationProfile.name, 'default');
  assert.deepEqual(packet.agentContract.verificationProfile.commands, ['npm test']);
  assert.equal(packet.source.url, data.issue.html_url);
  assert.equal(packet.agentContract.defaultBranch, 'main');
  assert.ok(packet.preview.args.includes('--target-repository=dtfgenetics/Tools'));
  assert.ok(packet.preview.args.includes('--allowed-paths=scripts/tool.mjs|scripts/tool.test.mjs'));
  assert.ok(!packet.adoption.args.includes('--ready=true'));
  assert.equal(JSON.stringify(data.issue), before);
});
test('external profiles must be owned by canonical contract, not control registry', () => {
  for (const profile of ['tool-checks', 'unknown', 'constructor', '__proto__']) {
    const data = externalFixture(); data.options['verification-profile'] = profile;
    assert.throws(() => prepareIntake(data), /verification-profile-not-owned/);
  }
  const data = externalFixture(); data.options['verification-profile'] = 'math';
  assert.equal(prepareIntake(data).agentContract.verificationProfile.commands.length, 2);
});
test('external missing/mismatched contracts and default branches fail closed', () => {
  for (const alter of [contract => null, contract => ({ ...contract, repository: 'other/repo' }), contract => ({ ...contract, controlRepository: 'other/control' }), contract => ({ ...contract, defaultBranch: 'develop' }), contract => ({ ...contract, verificationProfiles: {} }), contract => ({ ...contract, verificationProfiles: { default: { commands: [''] } } })]) {
    const data = externalFixture(); data.readContract = repo => alter(contractFixture(repo));
    assert.throws(() => prepareIntake(data));
  }
  const data = externalFixture(); data.readContract = () => { throw Error('Contract unavailable'); };
  assert.throws(() => prepareIntake(data), /Contract unavailable/);
});
test('external explicit paths reject missing, unsafe, outside and protected scope', () => {
  for (const scope of [undefined, '', ' | ', '../secret', '/scripts/tool.mjs', 'C:/scripts/tool.mjs', 'scripts/../secret', 'scripts\\tool.mjs', 'scripts//tool.mjs', 'scripts/.git/config', 'scripts/.GIT/config', 'scripts/tool:stream', 'site/mirror.mjs', 'scripts/release/publish.mjs']) {
    const data = externalFixture(); data.options['allowed-paths'] = scope;
    assert.throws(() => prepareIntake(data), undefined, `must reject ${scope}`);
  }
  const maintenance = externalFixture(); maintenance.config.workerKinds['repo-maintenance'] = {}; maintenance.options['worker-kind'] = 'repo-maintenance'; maintenance.options['allowed-paths'] = 'scripts/release/publish.mjs';
  assert.equal(prepareIntake(maintenance).status, 'prepared-not-applied');
});
test('external worker kind and protected production execution are not implicitly authorized', () => {
  const unknown = externalFixture(); unknown.options['worker-kind'] = 'unknown';
  assert.throws(() => prepareIntake(unknown), /Unknown worker/);
  const release = externalFixture(); release.options['worker-kind'] = 'release'; release.config.workerKinds.release = {};
  assert.throws(() => prepareIntake(release), /protected release controller/);
});
test('local profile mismatch still fails without external contract fallback', () => {
  const data = fixture(); data.options['verification-profile'] = 'default';
  assert.throws(() => prepareIntake(data), /explicit verification profile/);
});
test('external worker policy is module-rooted when caller cwd is unrelated', () => {
  const previous = process.cwd();
  try {
    process.chdir(os.tmpdir());
    const data = externalFixture();
    delete data.workerRegistry;
    assert.equal(prepareIntake(data).agentContract.verificationProfile.name, 'default');
    assert.equal(prepareIntake(fixture()).status, 'prepared-not-applied');
  } finally { process.chdir(previous); }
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
