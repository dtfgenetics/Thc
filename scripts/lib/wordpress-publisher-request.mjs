// Retry transient reads, never replay a write whose outcome could be ambiguous.
export function wordpressPublisherRequest({ site, headers, timeout = 60_000, fetchImpl = fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  return async function request(path, options = {}) {
    const method = String(options.method ?? 'GET').toUpperCase();
    const attempts = ['GET', 'HEAD'].includes(method) ? 6 : 1;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let response;
      let text;
      try {
        response = await fetchImpl(site + path, {
          ...options, method, redirect: ['GET', 'HEAD'].includes(method) ? 'follow' : 'error', signal: AbortSignal.timeout(timeout),
          headers: { ...headers, ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
        });
        text = await response.text();
      } catch (error) {
        if (attempt === attempts) throw new Error(method + ' ' + path + ' transport failure: ' + error.message, { cause: error });
        await sleep(attempt * 1500);
        continue;
      }
      let body = text;
      try { body = text ? JSON.parse(text) : null; } catch {}
      if (response.ok) return body;
      if ((response.status === 429 || response.status >= 500) && attempt < attempts) {
        await sleep(attempt * 1500);
        continue;
      }
      const detail = typeof body === 'string' ? body : JSON.stringify(body);
      throw new Error(method + ' ' + path + ' failed (' + response.status + '): ' + detail.slice(0, 600));
    }
  };
}

export function isUnchangedPublishedPage(page, content) {
  // Rendered HTML may differ through WordPress filters. Only compare editing-context raw HTML.
  return page.status === 'publish' && typeof page.content?.raw === 'string' && page.content.raw === content;
}

export function updateOwnedLayer(content, stylePattern, blockPattern, css, block, insert) {
  const styles = [...content.matchAll(stylePattern)];
  const blocks = [...content.matchAll(blockPattern)];
  if (styles.length === 1 && blocks.length === 1) {
    // Keep both positions. Multiple publishers prepend CSS; moving it on every run
    // would alternate stylesheet order and cause needless writes.
    return content.replace(stylePattern, () => css).replace(blockPattern, () => block);
  }
  return insert();
}
