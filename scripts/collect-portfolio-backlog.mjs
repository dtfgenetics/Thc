#!/usr/bin/env node
// Read-only observations. Existing issue-embedded orchestrator jobs remain authoritative.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const exec = promisify(execFile);
export async function github(args, { run = exec, sleep = delay, executable = 'gh' } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const { stdout } = await run(executable, args, { encoding: 'utf8', timeout: 180000, maxBuffer: 64 * 1024 * 1024 });
      return JSON.parse(stdout);
    } catch (error) {
      const detail = `${error.message || ''} ${error.stderr || ''}`;
      const transient = /TLS handshake timeout|ETIMEDOUT|connection reset|network is unreachable|temporary failure|HTTP (?:429|502|503|504)/i.test(detail);
      if (!transient || attempt >= 2) throw error;
      await sleep(1000 * 2 ** attempt);
    }
  }
}
export async function allPages(endpoint, request = github) {
  const pages = await request(['api', '--paginate', '--slurp', endpoint]);
  if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))) throw new Error('Expected paginated GitHub arrays');
  return pages.flat();
}
export async function collectPortfolio({ owner, visibility = 'all', request = github, now = new Date().toISOString() }) {
  if (!/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(owner)) throw new Error('Invalid GitHub owner');
  if (!['all', 'public'].includes(visibility)) throw new Error('visibility must be all or public');
  // Never silently fall back to public discovery when authenticated discovery fails.
  const endpoint = visibility === 'all'
    ? 'user/repos?affiliation=owner,organization_member&visibility=all&per_page=100&sort=full_name'
    : `users/${owner}/repos?type=owner&per_page=100&sort=full_name`;
  const discovered = await allPages(endpoint, request);
  const repos = [...new Map(discovered.filter(repo => repo.owner?.login?.toLowerCase() === owner.toLowerCase()
    && (visibility !== 'public' || !repo.private)).map(repo => [repo.full_name.toLowerCase(), repo])).values()];
  const results = new Array(repos.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next++;
      if (index >= repos.length) return;
      const repo = repos[index];
      const record = { repository: { full_name: repo.full_name, html_url: repo.html_url, default_branch: repo.default_branch, private: repo.private, archived: repo.archived, fork: repo.fork, pushed_at: repo.pushed_at }, openItems: [], openPullRequests: [], recentDefaultBranchRuns: [], errors: [], coverage: {} };
      for (const [key, suffix] of [['openItems', 'issues?state=open&per_page=100'], ['openPullRequests', 'pulls?state=open&per_page=100']]) {
        try { record[key] = await allPages(`repos/${repo.full_name}/${suffix}`, request); record.coverage[key] = 'all pages retrieved'; }
        catch { record.errors.push({ source: key, error: 'GitHub request failed; inspect access, rate limits and service state' }); record.coverage[key] = 'unavailable; not an empty backlog'; }
      }
      try {
        const response = await request(['api', `repos/${repo.full_name}/actions/runs?branch=${encodeURIComponent(repo.default_branch)}&per_page=10`]);
        if (!Array.isArray(response.workflow_runs)) throw new Error('Missing workflow_runs');
        record.recentDefaultBranchRuns = response.workflow_runs;
        record.coverage.recentDefaultBranchRuns = 'at most 10 runs; not current-head verification';
      } catch { record.errors.push({ source: 'recentDefaultBranchRuns', error: 'Workflow observations unavailable' }); }
      results[index] = record;
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, repos.length) }, worker));
  return { schemaVersion: 1, collectedAt: now, account: owner, visibility, coverage: visibility === 'all'
    ? 'Authenticated accessible owner repositories; all open issue/PR pages. Inaccessible repositories, closed history, chat-only goals and unfiled work are not covered.'
    : 'Public owner repositories only; private repositories and chat-only goals are excluded. All open issue/PR pages; CI sampled.', repositories: results };
}
export function summarize(snapshot) {
  const rows = snapshot.repositories.map(record => ({ repo: record.repository.full_name, issues: record.openItems.filter(item => !item.pull_request).length, prs: record.openPullRequests.length, gaps: record.errors.length }));
  return { repositories: rows.length, openIssues: rows.reduce((n, row) => n + row.issues, 0), openPullRequests: rows.reduce((n, row) => n + row.prs, 0), coverageGaps: rows.reduce((n, row) => n + row.gaps, 0), rows };
}
export function renderSummary(snapshot) {
  const summary = summarize(snapshot);
  return `# Portfolio backlog observations\n\nCaptured ${snapshot.collectedAt}. ${snapshot.coverage}\n\n${summary.repositories} repositories; ${summary.openIssues} open issues; ${summary.openPullRequests} open PRs; ${summary.coverageGaps} coverage gaps.\n\n| Repository | Issues | PRs | Coverage gaps |\n|---|---:|---:|---:|\n${summary.rows.map(row => `| [${row.repo}](https://github.com/${row.repo}) | ${row.issues} | ${row.prs} | ${row.gaps} |`).join('\n')}\n\nThese are observations, not another work queue. Resume existing issue-embedded V2 orchestrator jobs. A sampled failure, old timestamp, duplicate title or open PR is not proof of a defect, abandonment or readiness to merge. Verify the exact current head before acting.\n`;
}
async function main() {
  const options = Object.fromEntries(process.argv.slice(2).map(arg => {
    const match = arg.match(/^--(owner|visibility|output|gh-executable)=(.+)$/);
    if (!match) throw new Error(`Unknown argument ${arg}`);
    return [match[1], match[2]];
  }));
  const output = options.output ? path.resolve(options.output) : null;
  if (output) fs.mkdirSync(path.dirname(output), { recursive: true });
  const status = (state, error = null) => { if (output) fs.writeFileSync(output + '.status.json', JSON.stringify({ state, at: new Date().toISOString(), error }, null, 2) + '\n'); };
  status('running');
  let snapshot;
  try {
    snapshot = await collectPortfolio({ owner: options.owner || 'dtfgenetics', visibility: options.visibility || 'all', request: args => github(args, { executable: options['gh-executable'] || 'gh' }) });
  } catch (error) { status('failed', error.message); throw error; }
  if (output) {
    fs.writeFileSync(output, JSON.stringify(snapshot, null, 2) + '\n');
    fs.writeFileSync(output + '.md', renderSummary(snapshot));
  }
  status(summarize(snapshot).coverageGaps ? 'partial' : 'complete');
  console.log(JSON.stringify(summarize(snapshot), null, 2));
  if (summarize(snapshot).coverageGaps) process.exitCode = 2;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(`portfolio-backlog: ${error.message}`); process.exitCode = 1; });
