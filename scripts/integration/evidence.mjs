import { github } from '../collect-portfolio-backlog.mjs';

const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const api = (request, endpoint) => request(['api', endpoint]);
const encodePath = value => value.split('/').map(encodeURIComponent).join('/');

export async function snapshot(repo, ref, request = github) {
  if (typeof ref !== 'string' || !ref) throw new Error('Missing commit reference');
  const commit = await api(request, `repos/${repo}/commits/${encodeURIComponent(ref)}`);
  if (!sha(commit.sha) || !sha(commit.commit?.tree?.sha)) throw new Error('Invalid commit snapshot');
  if (sha(ref) && commit.sha !== ref) throw new Error('Commit identity mismatch');
  return Object.freeze({ repo, commit: commit.sha, tree: commit.commit.tree.sha });
}

export async function readSnapshotFile(s, path, request = github) {
  if (!sha(s.commit)) throw new Error('Invalid snapshot');
  return api(request, `repos/${s.repo}/contents/${encodePath(path)}?ref=${s.commit}`);
}

export async function inventory(s, request = github, limit = 10000) {
  if (!sha(s.tree)) throw new Error('Invalid tree');
  const entries = new Map();
  const cache = new Map();
  const pending = [[s.tree, '']];
  let visited = 0;
  let entryCount = 0;
  while (pending.length) {
    if (++visited > limit) throw new Error('Tree traversal budget exhausted');
    const [id, prefix] = pending.pop();
    if (!cache.has(id)) cache.set(id, await api(request, `repos/${s.repo}/git/trees/${id}`));
    const result = cache.get(id);
    if (result.truncated || !Array.isArray(result.tree)) throw new Error('Incomplete tree');
    for (const item of result.tree) {
      if (++entryCount > limit * 100) throw new Error('Tree entry budget exhausted');
      if (!sha(item.sha) || typeof item.path !== 'string' || item.path.includes('/')) throw new Error('Invalid tree entry');
      const path = prefix + item.path;
      if (item.type === 'tree') pending.push([item.sha, path + '/']);
      else if (item.type === 'blob' || item.type === 'commit') entries.set(path, {sha:item.sha, mode:item.mode, type:item.type});
      else throw new Error('Unknown tree entry');
    }
  }
  return entries;
}

const identity = entry => entry ? JSON.stringify([entry.type, entry.mode, entry.sha]) : null;
export function duplicateBlobs(entries) {
  const index = new Map();
  for (const [path, entry] of entries) {
    if (entry.type !== 'blob') continue;
    const key = identity(entry);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(path);
  }
  return [...index.values()].filter(paths => paths.length > 1).map(paths => paths.sort()).sort((a,b)=>a[0].localeCompare(b[0]));
}

export function changes(base, head) {
  const result = new Map();
  for (const path of new Set([...base.keys(), ...head.keys()])) {
    const before = identity(base.get(path));
    const after = identity(head.get(path));
    if (before !== after) result.set(path, JSON.stringify([before, after]));
  }
  return result;
}

export function compareChanges(a, b) {
  const shared = [...a.keys()].filter(path => b.has(path));
  const equal = shared.filter(path => a.get(path) === b.get(path));
  const conflicts = shared.filter(path => a.get(path) !== b.get(path));
  const onlyA = [...a.keys()].filter(path => !b.has(path)).sort();
  const onlyB = [...b.keys()].filter(path => !a.has(path)).sort();
  let classification = 'INDEPENDENT';
  if (conflicts.length) classification = 'CONFLICTING_CHANGES';
  else if (equal.length && !onlyA.length && !onlyB.length) classification = 'EXACT_TREE_DELTA';
  else if (equal.length && !onlyA.length) classification = 'A_SUBSET';
  else if (equal.length && !onlyB.length) classification = 'B_SUBSET';
  else if (equal.length) classification = 'PARTIAL_OVERLAP';
  else if (!a.size && !b.size) classification = 'EMPTY';
  return {classification, equal:equal.sort(), conflicts:conflicts.sort(), onlyA, onlyB};
}

export async function pullRequestEvidence(repo, number, request = github) {
  const endpoint = `repos/${repo}/pulls/${number}`;
  const before = await api(request, endpoint);
  const base = await snapshot(repo, before.base.sha, request);
  const head = await snapshot(repo, before.head.sha, request);
  const comparison = await api(request, `repos/${repo}/compare/${base.commit}...${head.commit}`);
  if (!sha(comparison.merge_base_commit?.sha)) throw new Error('Missing merge base');
  const mergeBase = await snapshot(repo, comparison.merge_base_commit?.sha, request);
  const delta = changes(await inventory(mergeBase, request), await inventory(head, request));
  const after = await api(request, endpoint);
  if (before.head.sha !== after.head.sha || before.base.sha !== after.base.sha) return {state:'STALE', number};
  return {state:'COMPLETE', number, base, head, mergeBase, delta:[...delta]};
}

export function compareEvidence(a, b) {
  if (a.state !== 'COMPLETE' || b.state !== 'COMPLETE') return {classification:'INCONCLUSIVE'};
  return compareChanges(new Map(a.delta), new Map(b.delta));
}

export async function analyzeQueue(repo, numbers, request = github) {
  const results = [];
  for (const number of [...new Set(numbers)]) {
    try { results.push(await pullRequestEvidence(repo, number, request)); }
    catch (error) { results.push({number,state:'FAILED',error:error.message}); }
  }
  const pairs = [];
  for (let i=0;i<results.length;i++) for(let j=i+1;j<results.length;j++) {
    pairs.push({prs:[results[i].number,results[j].number],...compareEvidence(results[i],results[j])});
  }
  return {state:results.every(r=>r.state==='COMPLETE')?'COMPLETE':'PARTIAL',results,pairs};
}
