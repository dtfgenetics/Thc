#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { readFileSync, appendFileSync, writeFileSync, mkdirSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const normalized = arg.replace(/^--/, '');
  const separator = normalized.indexOf('=');
  if (separator === -1) return [normalized, 'true'];
  return [normalized.slice(0, separator), normalized.slice(separator + 1)];
}));

const configPath = args.config || 'site/deployment/release-lanes.json';
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const mode = args.mode || process.env.RELEASE_MODE || 'auto';
const automatic = mode === 'auto';
const manualFull = mode === 'full';
if (!automatic && !manualFull && !Object.hasOwn(config.lanes, mode)) {
  console.error(`Unknown release mode: ${mode}`);
  process.exit(2);
}
const head = args.head || process.env.GITHUB_SHA || 'HEAD';
const requestedBase = args.base || process.env.RELEASE_BASE || '';
const fallbackBase = args['fallback-base'] || process.env.RELEASE_FALLBACK_BASE || '';

function gitText(commandArgs) {
  try {
    return execFileSync('git', commandArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function gitOk(commandArgs) {
  try {
    execFileSync('git', commandArgs, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function resolveCheckpoint() {
  // An explicitly supplied base is an exact caller contract used by CI,
  // integration previews, and controlled release comparisons. Production
  // automatic releases omit that exact base so the last successful production
  // checkpoint can accumulate every not-yet-deployed parallel merge.
  if (!automatic || requestedBase || !config.productionCheckpointTag) return null;
  const ref = `refs/tags/${config.productionCheckpointTag}`;
  const sha = gitText(['rev-parse', '--verify', ref]);
  if (!sha) return null;
  if (!gitOk(['merge-base', '--is-ancestor', sha, head])) return null;
  return { tag: config.productionCheckpointTag, sha };
}

const checkpoint = resolveCheckpoint();
const base = requestedBase || checkpoint?.sha || fallbackBase;

function changedFiles() {
  if (manualFull) return ['<manual-full-release>'];
  try {
    if (base && !/^0+$/.test(base)) {
      return execFileSync('git', ['diff', '--name-only', base, head], { encoding: 'utf8' })
        .split('\n').map((line) => line.trim()).filter(Boolean);
    }
    return execFileSync('git', ['show', '--pretty=', '--name-only', head], { encoding: 'utf8' })
      .split('\n').map((line) => line.trim()).filter(Boolean);
  } catch (error) {
    console.error(`Unable to calculate release diff: ${error.message}`);
    process.exit(2);
  }
}

function matches(path, rule) {
  return rule.prefixes.some((prefix) => path === prefix || path.startsWith(prefix));
}

const files = changedFiles();
const forceFull = manualFull || (automatic && files.some((file) => config.fullReleasePaths.includes(file)));
const lanes = {};
for (const [name, rule] of Object.entries(config.lanes)) {
  // An operator-selected lane is an allowlist of one, not an addition to automatic routing.
  lanes[name] = forceFull || mode === name || (automatic && files.some((file) => matches(file, rule)));
}

// Approved education assets can affect both the learning pages and WordPress media shell.
if (automatic && files.some((file) => file.startsWith('site/wordpress/assets/infographics/'))) {
  lanes.wordpress = true;
  lanes.education = true;
}

// The public Learn infographic library is WordPress-owned content even though its source package lives under the public-route tree.
if (automatic && files.some((file) => file.startsWith('site/public-route-patch/learn/infographics/'))) {
  lanes.wordpress = true;
  lanes.education = true;
}

// Other public-route education files remain WordPress-owned and must never be deployed by the game/static worker.
if (automatic && files.some((file) => file.startsWith('site/public-route-patch/learn/'))) {
  lanes.education = true;
}

const deploy = Object.values(lanes).some(Boolean);
const plan = {
  schemaVersion: config.schemaVersion,
  site: config.site,
  mode,
  requestedBase: requestedBase || null,
  fallbackBase: fallbackBase || null,
  base: base || null,
  checkpoint,
  head,
  forceFull,
  deploy,
  lanes,
  changedFiles: files
};

const compact = JSON.stringify(plan);
const planFile = args['plan-file'] || process.env.RELEASE_PLAN_FILE || '';
if (planFile) {
  const parent = planFile.includes('/') ? planFile.slice(0, planFile.lastIndexOf('/')) : '';
  if (parent) mkdirSync(parent, { recursive: true });
  writeFileSync(planFile, `${JSON.stringify(plan, null, 2)}\n`);
}
console.log(JSON.stringify(plan, null, 2));

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${deploy}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `public_suite=${lanes.publicSuite}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `wordpress=${lanes.wordpress}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `education=${lanes.education}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `harvest_outdoor=${lanes.harvestOutdoor}\n`);
  // Keep the full changed-file plan out of step outputs: large visual releases can
  // exceed the OS process environment limit when Actions expands this output.
  appendFileSync(process.env.GITHUB_OUTPUT, `plan_file=${planFile}\n`);
}
