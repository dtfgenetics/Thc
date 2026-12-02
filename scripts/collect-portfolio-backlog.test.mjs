import test from 'node:test';
import assert from 'node:assert/strict';
import { github, allPages, collectPortfolio, summarize, renderSummary } from './collect-portfolio-backlog.mjs';

const repo = (name, privateRepo = false) => ({ full_name: `dtfgenetics/${name}`, owner: { login: 'dtfgenetics' }, private: privateRepo, default_branch: 'main' });
test('transient TLS failures retry within a bound; access failures do not loop', async () => {
  let attempts = 0;
  const pauses = [];
  const result = await github(['api', 'endpoint'], { run: async () => { if (++attempts < 3) throw new Error('TLS handshake timeout'); return { stdout: '[1]' }; }, sleep: async ms => pauses.push(ms) });
  assert.deepEqual(result, [1]);
  assert.deepEqual(pauses, [1000, 2000]);
  attempts = 0;
  await assert.rejects(github([], { run: async () => { attempts++; throw new Error('HTTP 403: access denied'); }, sleep: async () => assert.fail('must not retry policy denial') }), /access denied/);
  assert.equal(attempts, 1);
  attempts = 0;
  await assert.rejects(github([], { run: async () => { attempts++; throw new Error('TLS handshake timeout'); }, sleep: async () => {} }), /timeout/);
  assert.equal(attempts, 3);
});
test('allPages preserves every page and rejects unexpected shapes', async () => {
  assert.deepEqual(await allPages('endpoint', async () => [[1], [], [2, 3]]), [1, 2, 3]);
  await assert.rejects(allPages('endpoint', async () => [{}]), /arrays/);
});
test('authenticated discovery includes private repos, deduplicates and excludes other owners', async () => {
  const seen = [];
  const snapshot = await collectPortfolio({ owner: 'dtfgenetics', request: async args => {
    const endpoint = args.at(-1); seen.push(endpoint);
    if (endpoint.startsWith('user/repos')) return [[repo('public'), repo('private', true)], [repo('public'), { ...repo('other'), owner: { login: 'someone-else' } }]];
    if (endpoint.includes('/issues?')) return [[{ number: 1 }], [{ number: 2, pull_request: {} }]];
    if (endpoint.includes('/pulls?')) return [[{ number: 2 }]];
    return { workflow_runs: [] };
  } });
  assert.equal(snapshot.repositories.length, 2);
  assert.equal(snapshot.repositories[1].repository.private, true);
  assert.deepEqual(summarize(snapshot), { repositories: 2, openIssues: 2, openPullRequests: 2, coverageGaps: 0, rows: [{ repo: 'dtfgenetics/public', issues: 1, prs: 1, gaps: 0 }, { repo: 'dtfgenetics/private', issues: 1, prs: 1, gaps: 0 }] });
  assert.ok(seen[0].startsWith('user/repos'));
});
test('coverage failure stays explicit and public mode excludes private contents', async () => {
  const seen = [];
  const snapshot = await collectPortfolio({ owner: 'dtfgenetics', visibility: 'public', request: async args => {
    const endpoint = args.at(-1); seen.push(endpoint);
    if (endpoint.startsWith('users/')) return [[repo('public'), repo('secret', true)]];
    throw new Error('access denied');
  } });
  assert.equal(snapshot.repositories.length, 1);
  assert.equal(summarize(snapshot).coverageGaps, 3);
  assert.match(snapshot.repositories[0].coverage.openItems, /not an empty backlog/);
  assert.equal(seen.some(value => value.includes('secret')), false);
  assert.match(renderSummary(snapshot), /private repositories/);
});
test('authentication failure cannot masquerade as a successful public audit', async () => {
  await assert.rejects(collectPortfolio({ owner: 'dtfgenetics', request: async () => { throw new Error('denied'); } }), /denied/);
  await assert.rejects(collectPortfolio({ owner: 'bad/owner' }), /Invalid/);
});
