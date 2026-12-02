import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildContext, resolveProject, remoteIdentity, markdown, compactBacklog, listProjects } from './project-context.mjs';
const execution = { projects: [{ id: 'tools', aliases: ['cultivation'], canonicalRepo: 'dtfgenetics/Tools', sourcePaths: ['tools/'], validationCommand: 'npm test' }] };
const registry = { projects: [{ id: 'tools', name: 'Cultivation Tools', repo: 'dtfgenetics/Tools', source_of_truth_doc: 'README.md' }] };
test('aliases and exact names preserve source of truth and validation', () => {
  for (const query of ['tools', 'CULTIVATION', 'Cultivation Tools']) {
    const packet = buildContext({ query, execution, registry });
    assert.equal(packet.canonicalRepo, 'dtfgenetics/Tools');
    assert.equal(packet.sourceOfTruth, 'README.md');
    assert.equal(packet.validation.command, 'npm test');
  }
});
test('ambiguous alias and unknown input never guess repositories', () => {
  assert.throws(() => resolveProject('cultivation', { projects: [...execution.projects, { id: 'other', aliases: ['cultivation'] }] }, registry), /Ambiguous/);
  assert.throws(() => resolveProject('grow something', execution, registry), /Unknown/);
});
test('canonical remote filters mirrors and preserves multiple checkout states', () => {
  const packet = buildContext({ query: 'tools', execution, registry, checkouts: [
    { path: '/work/Tools', remote: 'git@github.com:dtfgenetics/Tools.git', dirty: true },
    { path: '/work/Tools', remote: 'https://github.com/dtfgenetics/Tools.git', dirty: true },
    { path: '/work/alternate', remote: 'https://github.com/dtfgenetics/Tools', dirty: false },
    { path: '/work/mirror', remote: 'https://github.com/dtfgenetics/Thc.git' }
  ] });
  assert.equal(packet.locations.localCheckouts.length, 2);
  assert.equal(packet.locations.localCheckouts[0].dirty, true);
  assert.equal(remoteIdentity('https://evil.example/dtfgenetics/Tools'), null);
});
test('snapshot provenance and backlog links are explicit', () => {
  const packet = buildContext({ query: 'tools', execution, registry, snapshot: { generatedAt: '2026-12-01T12:00:00Z', repositories: [{ nameWithOwner: 'dtfgenetics/Tools', issues: [{ number: 1, url: 'https://github.com/dtfgenetics/Tools/issues/1' }], prs: [{ number: 2 }] }] } });
  assert.equal(packet.backlog.issues.length, 1);
  assert.equal(packet.backlog.pullRequests.length, 1);
  assert.equal(packet.backlog.capturedAt, '2026-12-01T12:00:00Z');
  assert.equal(packet.locations.pullRequests, 'https://github.com/dtfgenetics/Tools/pulls');
  assert.ok(markdown(packet).includes(packet.locations.pullRequests));
});
test('missing optional project data stays unresolved instead of fabricated', () => {
  const packet = buildContext({ query: 'private', execution: {}, registry: { projects: [{ id: 'private' }] }, checkouts: [{ path: '/unknown', remote: null }] });
  assert.equal(packet.canonicalRepo, null);
  assert.equal(packet.validation.command, null);
  assert.equal(packet.backlog.source, 'not-fetched');
  assert.deepEqual(packet.locations.localCheckouts, []);
});
test('collector REST snapshot preserves coverage, errors and separates PRs', () => {
  const packet = buildContext({ query: 'tools', execution, registry, snapshot: { collectedAt: '2026-12-01T12:00:00Z', repositories: [{ repository: { full_name: 'dtfgenetics/Tools' }, openItems: [{ number: 1 }, { number: 2, pull_request: {} }], openPullRequests: [{ number: 2 }], coverage: { issues: 'complete' }, errors: ['workflow fetch unavailable'] }] } });
  assert.deepEqual(packet.backlog.issues.map(item => item.number), [1]);
  assert.deepEqual(packet.backlog.pullRequests.map(item => item.number), [2]);
  assert.equal(packet.backlog.capturedAt, '2026-12-01T12:00:00Z');
  assert.equal(packet.backlog.coverage.issues, 'complete');
  assert.equal(packet.backlog.errors.length, 1);
  assert.equal(packet.backlog.warnings.length, 1);
});

test('compact backlog excludes bodies and provider metadata', () => {
  const result = compactBacklog([{ number: 3, body: 'private body', user: { token: 'secret' }, performed_via_github_app: { metadata: 'no' }, html_url: 'https://github.com/o/r/issues/3', url: 'https://api.github.com/no', labels: [{ name: 'bug' }], head: { sha: 'abc' }, draft: true }]);
  assert.equal(result[0].url, 'https://github.com/o/r/issues/3');
  assert.deepEqual(result[0].labels, ['bug']);
  assert.equal(result[0].headSha, 'abc');
  assert.equal(result[0].draft, true);
  assert.doesNotMatch(JSON.stringify(result), /private body|secret|metadata|github_app/);
});
test('project list exposes declared names and aliases', () => {
  assert.deepEqual(listProjects(execution, registry), [{ id: 'tools', name: 'Cultivation Tools', aliases: ['cultivation'], canonicalRepo: 'dtfgenetics/Tools' }]);
});
test('real game registry supplies High Land paths and checks plus game aliases', () => {
  const read = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
  const execution = read('project-execution-registry.json');
  const registry = read('project-registry.json');
  const games = read('game-registry-v2.json');
  const high = buildContext({ query: 'high-land', execution, registry, games });
  assert.ok(high.sourcePaths.includes('apps/high-land-web'));
  assert.match(high.validation.command, /test:high-land/);
  assert.equal(high.integration.publicRoute, '/games/high-land/');
  for (const [query, repo] of [['crossword','dtfgenetics/Thc-crossword-'], ['burn-buds','dtfgenetics/Thc'], ['kush-kings','dtfgenetics/Thc-chess-git']]) {
    const packet = buildContext({ query, execution, registry, games });
    assert.equal(packet.canonicalRepo, repo);
    assert.ok(packet.sourcePaths.length);
    assert.ok(packet.validation.command);
  }
});
