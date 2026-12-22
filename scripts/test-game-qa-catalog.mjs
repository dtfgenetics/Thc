import assert from 'node:assert/strict';
import path from 'node:path';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadGameQaCatalog } from './lib/game-qa-catalog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const state = loadGameQaCatalog(root);

assert.ok(state.catalog.length >= 25, `expected at least 25 game routes, found ${state.catalog.length}`);
assert.ok(state.site.startsWith('https://'), `expected an https site URL, found ${state.site}`);

const ids = new Set();
const routes = new Set();
for (const game of state.catalog) {
  assert.ok(game.id, 'game id is required');
  assert.ok(game.title, `${game.id}: title is required`);
  assert.ok(game.route.startsWith('/games/'), `${game.id}: route must live under /games/`);
  assert.ok(game.route.endsWith('/'), `${game.id}: route must end with /`);
  assert.ok(game.canonicalRepository, `${game.id}: canonical repository is required`);
  assert.ok(Array.isArray(game.canonicalSourcePaths) && game.canonicalSourcePaths.length > 0, `${game.id}: canonical source paths are required`);
  assert.ok(!ids.has(game.id), `duplicate game id ${game.id}`);
  assert.ok(!routes.has(game.route), `duplicate game route ${game.route}`);
  ids.add(game.id);
  routes.add(game.route);
}

const deploymentBacked = state.catalog.filter((game) => game.deployment);
assert.ok(deploymentBacked.length >= 25, `expected at least 25 deployment-backed games, found ${deploymentBacked.length}`);

const localStatic = state.catalog.filter((game) => game.integrationMode === 'local-static');
assert.ok(localStatic.length > 0, 'expected at least one local-static game integration');
for (const game of localStatic) {
  assert.ok(game.integrationPath, `${game.id}: local-static integration must declare an integration path`);
}

console.log(`game QA catalog OK: ${state.catalog.length} routes, ${deploymentBacked.length} deployment-backed, ${localStatic.length} local-static`);
if (state.warnings.length) {
  console.log('catalog warnings:');
  for (const warning of state.warnings) console.log(`- ${warning}`);
}


// Exercise the real CLI against a disposable checkout; never hide files in the working tree.
const fixture = mkdtempSync(path.join(tmpdir(), 'dtf-game-qa-'));
try {
  const copy = name => {
    const target = path.join(fixture, name);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(path.join(root, name), target);
  };
  const write = (name, data) => {
    const target = path.join(fixture, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(data));
  };
  copy('scripts/game-portfolio-browser-qa.mjs');
  copy('scripts/lib/game-qa-catalog.mjs');
  copy('configuration/game-qa/browser-contracts.json');
  write('site/deployment/public-apps.json', { apps: [] });
  write('data/game-source-map.json', { games: [
    { id: 'missing-index', title: 'Missing index', route: '/games/missing-index/', integration: { mode: 'local-static', path: 'site/public-route-patch/games/missing-index' } },
    { id: 'missing-path', title: 'Missing path', route: '/games/missing-path/', integration: { mode: 'local-static' } },
    { id: 'build-backed', title: 'Build backed', route: '/games/build-backed/', integration: { mode: 'external-build' } },
  ] });
  const run = (output, ...args) => spawnSync(process.execPath,
    [path.join(fixture, 'scripts/game-portfolio-browser-qa.mjs'), '--local', '--strict', '--output', output, ...args],
    { encoding: 'utf8', timeout: 10_000 });
  const output = path.join(fixture, 'output');
  const missing = run(output);
  assert.ifError(missing.error);
  assert.equal(missing.status, 1, missing.stdout + missing.stderr);
  const reportDir = path.join(output, readdirSync(output)[0]);
  const report = JSON.parse(readFileSync(path.join(reportDir, 'results.json'), 'utf8'));
  assert.deepEqual(report.results.map(({ id, status }) => ({ id, status })), [
    { id: 'missing-index', status: 'FAIL' }, { id: 'missing-path', status: 'FAIL' },
  ]);
  assert.deepEqual(report.skipped.map(({ id }) => id), ['build-backed']);
  const expectedSkip = run(path.join(fixture, 'skip-only'), '--game', 'build-backed');
  assert.ifError(expectedSkip.error);
  assert.equal(expectedSkip.status, 0, expectedSkip.stdout + expectedSkip.stderr);
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
console.log('Game QA CLI blocks missing local releases without blocking expected build-backed skips.');
