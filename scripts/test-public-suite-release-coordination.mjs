import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';

const workflow = name => readFileSync(`.github/workflows/${name}.yml`, 'utf8');
const guard = resolve('scripts/verify-public-suite-release-source.sh');

test('the ordinary Public Suite publisher has no independent push trigger', () => {
  const suite = workflow('deploy-public-suite-wordpress-v2');
  const events = suite.match(/^on:\n([\s\S]*?)^permissions:/m)[1];
  assert.deepEqual([...events.matchAll(/^  (\w+):/gm)].map(m => m[1]), ['workflow_dispatch']);
  assert.match(suite, /ref: \$\{\{ github\.sha \}\}/);
  assert.match(suite, /artifact_sha.*gh run view/);
  assert.match(suite, /\.master !== process\.env\.GITHUB_SHA/);
  const beforeWrite = suite.indexOf('Recheck exact source before any production mutation');
  assert.ok(beforeWrite > 0 && beforeWrite < suite.indexOf('Recover stale transaction'));
  assert.ok(suite.indexOf('Validate dispatch source before build') < suite.indexOf('Reuse or build current public suite artifact'));
  assert.match(suite, /environment: production/);
  assert.match(suite, /group: dtf-wordpress-temporary-code-snippets-bridge/);
});

test('Gateway dispatches the admitted SHA and header pushes only validate', () => {
  const gateway = workflow('dtfseeds-production-gateway');
  const lane = gateway.split('id: public_publish')[1].split('\n\n')[0];
  assert.match(lane, /needs\.plan\.outputs\.public_suite == 'true'/);
  assert.doesNotMatch(lane, /--join-existing|NORMAL_PUSH/);
  assert.equal(lane.match(/run-workflow-and-wait\.sh/g).length, 1);
  assert.match(lane, /deploy-public-suite-wordpress-v2\.yml -f "release_sha=\$EXPECTED_SOURCE_SHA"/);
  const header = workflow('deploy-sitewide-header-static-surfaces').split('  dispatch-production:')[1];
  assert.match(header, /github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'/);
  assert.match(header, /-f "release_sha=\$GITHUB_SHA"/);
  assert.match(gateway, /full-review-required\) message='The cumulative plan requires full reconciliation/);
});

test('Atlas, root calculators and static header source still route to Public Suite', () => {
  const contract = JSON.parse(readFileSync('site/deployment/release-lanes.json', 'utf8'));
  const routes = contract.lanes.publicSuite.prefixes;
  for (const path of ['site/public-route-patch/atlas/atlas-runtime.js',
    'site/public-route-patch/terpene-atlas/index.html', 'site/public-route-patch/dilution-calculator/index.html',
    'apps/thc-giveaway/index.html', 'site/public-route-patch/giveaway/index.html',
    'scripts/lib/sitewide-header-template-v6.mjs', 'data/project-os/acceptance-manifests.json']) {
    assert.ok(routes.some(prefix => path.startsWith(prefix)), path);
  }
  assert.ok(!routes.some(prefix => 'site/public-route-patch/learn/infographics/example.svg'.startsWith(prefix)));
  assert.ok(contract.fullReleasePaths.includes('.github/workflows/deploy-public-suite-wordpress-v2.yml'));
});

test('the checked-in release guard refuses stale, wrong-ref, wrong-SHA and unreachable sources', t => {
  const dir = mkdtempSync(resolve(tmpdir(), 'suite-release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main', 'origin');
  git('-C', 'origin', '-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-m', 'first');
  git('clone', 'origin', 'checkout');
  const sha = git('-C', 'checkout', 'rev-parse', 'HEAD');
  const different = 'a'.repeat(40);
  const check = overrides => spawnSync('bash', [guard], {
    cwd: resolve(dir, 'checkout'), encoding: 'utf8',
    env: { ...process.env, GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: sha, REQUESTED_RELEASE_SHA: sha, ...overrides },
  });
  assert.equal(check({}).status, 0);
  assert.equal(check({ REQUESTED_RELEASE_SHA: '' }).status, 0, 'explicit recovery can select its current dispatch SHA');
  for (const [env, reason] of [
    [{ GITHUB_EVENT_NAME: 'push' }, /deliberate dispatch/],
    [{ GITHUB_REF: 'refs/heads/feature' }, /deliberate dispatch/],
    [{ REQUESTED_RELEASE_SHA: different }, /admitted commit differs/],
    [{ GITHUB_SHA: different, REQUESTED_RELEASE_SHA: different }, /checkout differs/],
  ]) {
    const result = check(env);
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
  }
  git('-C', 'origin', '-c', 'user.name=Fixture', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-m', 'second');
  assert.match(check({}).stderr, /main advanced.*refused before WordPress writes/);
  git('-C', 'checkout', 'remote', 'set-url', 'origin', '../missing');
  assert.match(check({}).stderr, /could not verify current main/);
});

test('legacy game recovery validates pushes but only mutates on an exact manual main dispatch', () => {
  const recovery = workflow('deploy-games-suite-lock-recovery');
  assert.match(recovery, /^  push:/m);
  assert.match(recovery, /^  validate-hardened-publisher:/m);
  const deploy = recovery.split('  deploy-current-games-suite:')[1];
  assert.match(deploy, /if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'/);
  assert.match(deploy, /ref: \$\{\{ github\.sha \}\}/);
  assert.match(deploy, /artifact_sha.*gh run view/);
  assert.match(deploy, /\.master !== process\.env\.GITHUB_SHA/);
  assert.equal(deploy.match(/bash scripts\/verify-public-suite-release-source\.sh/g).length, 2);
  assert.ok(deploy.indexOf('Recheck exact recovery source before any WordPress mutation') <
    deploy.indexOf('Recover stale transactions and temporary bridges'));
});


test('gateway preserves its admitted plan, including a blocked full reconciliation, before deployment', () => {
  const gateway = workflow('dtfseeds-production-gateway');
  const plan = gateway.split('  plan:')[1].split('  atlas_runtime:')[0];
  const deploy = gateway.split('  deploy:\n    name: Publish planned lanes')[1];
  assert.ok(deploy, 'deployment job missing');
  assert.match(plan, /Preserve the exact admitted release plan[\s\S]*?uses: actions\/upload-artifact@v4/);
  assert.ok(plan.indexOf('Admit only qualified production plans') < plan.indexOf('Preserve the exact admitted release plan'));
  assert.match(deploy, /Download the original admitted release plan[\s\S]*?uses: actions\/download-artifact@v4/);
  // A failed-jobs-only retry keeps the completed plan job's outputs. Deriving
  // the download name from the new run_attempt loses that admitted artifact.
  assert.match(plan, /artifact_name: \$\{\{ steps.plan.outputs.artifact_name \}\}/);
  assert.match(plan, /name: \$\{\{ steps.plan.outputs.artifact_name \}\}/);
  assert.match(deploy, /name: \$\{\{ needs.plan.outputs.artifact_name \}\}/);
  assert.doesNotMatch(deploy, /name: dtf-release-plan-\$\{\{ github.run_id \}\}-\$\{\{ github.run_attempt \}\}/);
  assert.ok(deploy.indexOf('Verify preserved plan before publication') < deploy.indexOf('Stage canonical WordPress lane'));
  assert.match(deploy, /GITHUB_OUTPUT="\$proof" node scripts\/authorize-dtfseeds-release\.mjs/);
  assert.match(deploy, /Admitted plan lane mismatch/);
  assert.doesNotMatch(deploy, /Rebuild release plan file for observability|node scripts\/plan-dtfseeds-release\.mjs/);
  assert.match(deploy, /RELEASE_PLAN_FILE: \$\{\{ runner.temp \}\}\/dtfseeds-release-plan\.json/);
});
