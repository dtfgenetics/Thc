// A failed scheduler observation must never become an empty/available worker pool.
export function openIssuesWithLabel(repository, label, capture) {
  const pages = JSON.parse(capture([
    'api', '--method', 'GET', '--paginate', '--slurp', `repos/${repository}/issues`,
    '-f', 'state=open', '-f', `labels=${label}`, '-f', 'per_page=100',
  ]))
  if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))) throw new Error('GitHub issue pagination returned an invalid observation')
  const items = pages.flat()
  if (items.some(item => !item || !Number.isSafeInteger(item.number))) throw new Error('GitHub issue observation contains invalid records')
  return items.filter(item => !item.pull_request)
}
