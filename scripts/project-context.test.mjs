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

test('external project resumes control-repository jobs without exposing full issue payloads', () => {
  const job = { schemaVersion: 2, jobId: 'issue-2711', project: 'tools', repository: 'dtfgenetics/Tools', state: 'RUNNING', branch: 'work/tools/vpd-i2711-abcdef0', expectedHeadSha: 'a'.repeat(40), allowedPaths: ['site/tool.mjs'], verificationProfile: 'public', acceptanceCriteria: ['Count a single excursion'], executor: { executorId: 'private-worker-id', handoff: { completed: ['Reproduced failure'], remaining: ['Implement regression'], blockers: [] }, rawLog: 'PRIVATE_LOG' }, lease: { leaseId: 'PRIVATE_LEASE' } };
  const body = `PRIVATE_PROSE\n<!-- worker-plan:${JSON.stringify({ planVersion: 1 })} -->\n<!-- worker-orchestrator:${JSON.stringify(job)} -->`;
  const packet = buildContext({ query: 'tools', execution: { projects: [...execution.projects, { id: 'other', canonicalRepo: 'dtfgenetics/Tools' }] }, registry, contracts: { controlRepository: 'dtfgenetics/Thc' }, snapshot: { repositories: [
    { repository: { full_name: 'dtfgenetics/Thc' }, openItems: [{ number: 2711, body, user: { token: 'PRIVATE_TOKEN' } }, { number: 2712, body: `<!-- worker-orchestrator:${JSON.stringify({ ...job, project: 'other' })} -->` }] },
    { repository: { full_name: 'dtfgenetics/Tools' }, openItems: [] },
    { repository: { full_name: 'outside/unknown' }, openItems: [{ number: 99, body }] }
  ] } });
  assert.equal(packet.continuity.work.length, 1);
  const work = packet.continuity.work[0];
  assert.equal(work.source, 'durable-job');
  assert.equal(work.state, 'RUNNING');
  assert.equal(work.issueUrl, 'https://github.com/dtfgenetics/Thc/issues/2711');
  assert.equal(work.canonicalRepo, 'dtfgenetics/Tools');
  assert.deepEqual(work.remaining, ['Implement regression']);
  assert.deepEqual(work.acceptanceCriteria, ['Count a single excursion']);
  assert.match(work.nextAction, /do not launch a competing worker/);
  assert.equal(work.production.impact, null);
  assert.match(markdown(packet), /Recorded project work/);
  assert.ok(markdown(packet).includes(work.issueUrl));
  assert.doesNotMatch(JSON.stringify(packet), /PRIVATE_|private-worker-id|rawLog|leaseId/);
});

test('accepted plans retain project aliases and completion evidence stays distinct from release', () => {
  const plan = { planVersion: 1, targetRepository: 'dtfgenetics/Tools', verificationProfile: 'default', allowedPaths: ['scripts/test.mjs'], acceptanceCriteria: ['Preserve scope'] };
  const done = { schemaVersion: 2, project: 'tools', repository: 'dtfgenetics/Tools', state: 'DONE', prNumber: 42, productionImpact: false, verification: { headSha: 'b'.repeat(40), checkedAt: '2026-12-02T10:00:00Z' } };
  const packet = buildContext({ query: 'cultivation', execution, registry, contracts: { controlRepository: 'dtfgenetics/Thc' }, snapshot: { repos: [{ nameWithOwner: 'dtfgenetics/Thc', issues: [
    { number: 1, labels: ['project:cultivation'], body: `<!-- worker-plan:${JSON.stringify(plan)} -->` },
    { number: 2, body: `<!-- worker-orchestrator:${JSON.stringify(done)} -->` },
    { number: 3, body: '<!-- worker-orchestrator:{broken} -->' },
    { number: 4, body: '<!-- worker-orchestrator:{"schemaVersion":99} -->' }
  ] }] } });
  assert.equal(packet.continuity.work[0].state, 'PLANNED');
  assert.equal(packet.continuity.work[0].branch, null);
  assert.equal(packet.continuity.work[1].pullRequest.url, 'https://github.com/dtfgenetics/Tools/pull/42');
  assert.match(packet.continuity.work[1].nextAction, /do not reopen/);
  assert.equal(packet.continuity.work[1].production.impact, false);
  assert.equal(packet.continuity.warnings.length, 2);
});

test('missing snapshots and missing control coverage never imply no unfinished work', () => {
  const base = { query: 'tools', execution, registry, contracts: { controlRepository: 'dtfgenetics/Thc' } };
  assert.equal(buildContext(base).continuity.source, 'not-fetched');
  const packet = buildContext({ ...base, snapshot: { repositories: [{ nameWithOwner: 'dtfgenetics/Tools', issues: [] }] } });
  assert.equal(packet.continuity.source, 'provided-snapshot');
  assert.match(packet.continuity.warnings[0], /Control repository absent/);
  assert.deepEqual(packet.continuity.work, []);
});

test('an unreadable durable marker never falls back to an older accepted plan', () => {
  const plan = '<!-- worker-plan:{"planVersion":1,"project":"tools","targetRepository":"dtfgenetics/Tools"} -->';
  for (const broken of ['<!-- worker-orchestrator:{"schemaVersion":2,"state":"RUNNING" -->', '<!-- worker-orchestrator:{"schemaVersion":2}', '<!-- worker-orchestrator:broken -->']) {
    const packet = buildContext({ query: 'tools', execution, registry, snapshot: { repositories: [{ nameWithOwner: 'dtfgenetics/Tools', issues: [{ number: 99, body: plan + broken }] }] } });
    assert.deepEqual(packet.continuity.work, []);
    assert.equal(packet.continuity.warnings.length, 1);
    assert.match(packet.continuity.warnings[0], /Cannot read managed work/);
  }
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
