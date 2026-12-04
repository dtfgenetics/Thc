#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const gateway = readFileSync('.github/workflows/dtfseeds-production-gateway.yml', 'utf8');
const integrator = readFileSync('scripts/studio/integrate-generated-change.mjs', 'utf8');
const plannerPath = resolve('scripts/plan-dtfseeds-release.mjs');
const configPath = resolve('site/deployment/release-lanes.json');
const { productionCheckpointTag } = JSON.parse(readFileSync(configPath, 'utf8'));

function requireText(name, text, needle) {
  if (!text.includes(needle)) {
    throw new Error(`${name} is missing required contract: ${needle}`);
  }
}

function forbidText(name, text, needle) {
  if (text.includes(needle)) {
    throw new Error(`${name} contains forbidden stale contract: ${needle}`);
  }
}

requireText('production gateway', gateway, '          - auto\n');
requireText('production gateway', gateway, "AUTO_RELEASE: ${{ github.event_name == 'push' || (github.event_name == 'workflow_dispatch' && inputs.mode == 'auto') }}");
requireText('production gateway', gateway, "RELEASE_BASE: ''");
requireText('production gateway', gateway, "RELEASE_FALLBACK_BASE: ${{ github.event_name == 'push' && github.event.before || '' }}");
requireText('production gateway', gateway, '--fallback-base="$RELEASE_FALLBACK_BASE"');
requireText('production gateway', gateway, 'if [[ "$AUTO_RELEASE" != \'true\' ]]; then');
requireText('production gateway', gateway, "inputs.mode == 'auto'");
requireText('production gateway', gateway, 'plan cumulatively from the last successful production checkpoint');
forbidText('production gateway', gateway, 'if [[ "${GITHUB_EVENT_NAME}" != "push" ]]; then');
forbidText('production gateway', gateway, 'concurrency:\n  group: dtfseeds-production-gateway');
requireText('production gateway', gateway, '  deploy:\n    name: Publish planned lanes through one coordinator\n    needs: plan\n    if: needs.plan.outputs.deploy == \'true\'\n    concurrency:\n      group: dtfseeds-production-publish\n      cancel-in-progress: false');


requireText('generated integrator', integrator, "'workflow', 'run', 'dtfseeds-production-gateway.yml'");
requireText('generated integrator', integrator, "'-f', 'mode=auto'");
requireText('generated integrator', integrator, "args['dispatch-production'] !== 'false'");
requireText('generated integrator', integrator, 'sourceIntegrated: true');

// Protect the checkpoint contract without requiring a particular spelling of the planner.
const fixture = mkdtempSync(resolve(tmpdir(), 'dtf-studio-handoff-'));
try {
  const git = (...args) => execFileSync('git', args, { cwd: fixture, encoding: 'utf8' }).trim();
  const commit = (message) => {
    git('add', '.');
    git('-c', 'user.name=DTF Studio CI', '-c', 'user.email=studio@localhost',
      '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', message);
    return git('rev-parse', 'HEAD');
  };

  git('init', '--quiet');
  writeFileSync(resolve(fixture, 'README.md'), 'Checkpoint fixture\n');
  const checkpointSha = commit('last verified production');
  mkdirSync(resolve(fixture, 'site/public-route-patch/tools'), { recursive: true });
  writeFileSync(resolve(fixture, 'site/public-route-patch/tools/fixture.txt'), 'pending public-suite change\n');
  const previousSha = commit('earlier merge awaiting release');
  writeFileSync(resolve(fixture, 'README.md'), 'Unrelated latest change\n');
  const head = commit('latest unrelated merge');

  const env = { ...process.env };
  for (const key of ['GITHUB_OUTPUT', 'RELEASE_MODE', 'RELEASE_BASE', 'RELEASE_FALLBACK_BASE', 'RELEASE_PLAN_FILE']) {
    delete env[key];
  }
  const plan = (mode, ...args) => JSON.parse(execFileSync(process.execPath,
    [plannerPath, `--config=${configPath}`, `--head=${head}`, `--mode=${mode}`, ...args],
    { cwd: fixture, env, encoding: 'utf8' }));
  const pushFallback = `--fallback-base=${previousSha}`;
  const withoutCheckpoint = plan('auto', pushFallback);
  assert.equal(withoutCheckpoint.base, previousSha);
  assert.equal(withoutCheckpoint.checkpoint, null);
  assert.equal(withoutCheckpoint.deploy, false);

  git('-c', 'tag.gpgsign=false', 'tag', productionCheckpointTag, checkpointSha);
  const cumulative = plan('auto', pushFallback);
  assert.equal(cumulative.base, checkpointSha);
  assert.equal(cumulative.checkpoint?.sha, checkpointSha);
  assert.deepEqual(cumulative.lanes, { publicSuite: true, wordpress: false, education: false, harvestOutdoor: false });
  assert.equal(cumulative.deploy, true);

  const exact = plan('auto', `--base=${previousSha}`, pushFallback);
  assert.equal(exact.base, previousSha);
  assert.equal(exact.checkpoint, null);
  assert.equal(exact.deploy, false);

  const manual = plan('education', pushFallback);
  assert.equal(manual.base, previousSha);
  assert.equal(manual.checkpoint, null);
  assert.deepEqual(manual.lanes, { publicSuite: false, wordpress: false, education: true, harvestOutdoor: false });
  assert.equal(manual.deploy, true);
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

console.log('automatic cumulative production handoff contract: PASS');
