const canonicalOrigin = 'https://dtfseeds.com';
const transient = status => status === 429 || status >= 500;

export function createCourse1WordPressRequest({
  site, authorization, fetchImpl = fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
}) {
  if (site !== canonicalOrigin) throw new Error('Course 1 writes require the canonical WordPress HTTPS origin.');
  return async (path, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') throw new Error('Unsupported Course 1 WordPress method.');
    const read = method === 'GET';
    const limit = read ? 3 : 1;
    const url = new URL(path, canonicalOrigin);
    if (url.origin !== canonicalOrigin || url.username || url.password || url.hash
      || !/^\/wp-json\/wp\/v2\/pages(?:\/[1-9]\d*)?$/.test(url.pathname)
      || (!read && url.search)) throw new Error('Unsupported Course 1 WordPress endpoint.');
    const idMatch = url.pathname.match(/\/pages\/([1-9]\d*)$/);
    const targetId = idMatch ? Number(idMatch[1]) : null;
    if (targetId !== null && !Number.isSafeInteger(targetId)) throw new Error('Unsupported Course 1 WordPress page identity.');
    const requestLabel = `${method} ${url.pathname}`;
    for (let attempt = 1; attempt <= limit; attempt++) {
      let response, text;
      try {
        response = await fetchImpl(url, {
          ...options,
          method,
          redirect: 'manual',
          signal: AbortSignal.timeout(60000),
          headers: {
            Accept: 'application/json',
            'User-Agent': 'DTF-Learning-Hub-Course1/3.0',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
            Authorization: authorization,
          },
        });
        text = await response.text();
      } catch (cause) {
        if (!read) throw new Error(`${requestLabel}: write outcome unknown; check WordPress and backups before retrying.`, { cause });
        if (attempt === limit) throw new Error(`${requestLabel}: WordPress read failed after ${limit} attempts.`, { cause });
        await sleep(attempt * 1200);
        continue;
      }
      if (!response.ok) {
        if (read && transient(response.status) && attempt < limit) {
          await sleep(attempt * 1200);
          continue;
        }
        const advice = read ? '' : '; do not replay without checking WordPress and backups';
        throw new Error(`${requestLabel}: WordPress returned HTTP ${response.status}${advice}.`);
      }
      try {
        const body = text ? JSON.parse(text) : null;
        if (!read && (!body || !Number.isSafeInteger(body.id) || body.id < 1)) throw new Error('missing WordPress page identity');
        if (!read && targetId !== null && body.id !== targetId) throw new Error('WordPress receipt does not match target page identity');
        return body;
      } catch (cause) {
        const advice = read ? 'invalid JSON' : 'unconfirmed write receipt; check WordPress and backups before retrying';
        throw new Error(`${requestLabel}: ${advice}.`, { cause });
      }
    }
  };
}
