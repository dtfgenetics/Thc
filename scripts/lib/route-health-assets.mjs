// Shared asset extraction used by the deterministic public-route health audit.
// Return every recognized first-party reference. The audit owns its explicit
// request budget so omitted evidence cannot be silently discarded here.
function decodeAttribute(value) {
  return value.replace(/&(?:amp;|#(\d+);|#x([0-9a-f]+);)/gi, (entity, decimal, hex) => {
    if (!decimal && !hex) return '&';
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : entity;
  });
}

export function firstPartyAssets(html, route, baseOrigin) {
  const assets = new Set();
  const add = (raw) => {
    if (!raw) return;
    try {
      const url = new URL(raw, route);
      if (!/^https?:$/.test(url.protocol) || url.origin !== baseOrigin || url.username || url.password) return;
      url.hash = '';
      assets.add(url.toString());
    } catch {}
  };
  const attributes = tag => {
    const result = new Map();
    for (const match of tag.matchAll(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      const name = match[1].toLowerCase();
      if (!result.has(name)) result.set(name, decodeAttribute(match[2] ?? match[3] ?? match[4] ?? ''));
    }
    return name => result.get(name) ?? '';
  };
  const srcset = value => {
    // URLs can contain commas (including data: URLs). A URL token runs to
    // whitespace; trailing commas end a candidate without descriptors.
    let remaining = value.trim();
    while (remaining) {
      remaining = remaining.replace(/^[\s,]+/, '');
      if (!remaining) break;
      const token = remaining.match(/^\S+/)[0];
      remaining = remaining.slice(token.length);
      const url = token.replace(/,+$/, '');
      if (url) add(url);
      if (url !== token) continue;
      // Skip width/density descriptors up to the next candidate delimiter.
      const comma = remaining.indexOf(',');
      remaining = comma < 0 ? '' : remaining.slice(comma + 1);
    }
  };
  // Ignore markup in comments, inline scripts, styles and inactive templates.
  // Quoted attributes may themselves contain > characters.
  const tokens = /<!--[\s\S]*?-->|<(script|style|template)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<(?:img|script|source|link|video|audio|track|input)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  for (const token of html.matchAll(tokens)) {
    const full = token[0];
    if (full.startsWith('<!--') || /^<(?:style|template)\b/i.test(full)) continue;
    const tag = full.match(/^<([a-z]+)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/i)?.[0];
    if (!tag) continue;
    const name = tag.match(/^<([a-z]+)/i)[1].toLowerCase();
    const attr = attributes(tag);
    if (['img','script','source','video','audio','track'].includes(name)) add(attr('src'));
    if (name === 'img' || name === 'source') {
      srcset(attr('srcset'));
      srcset(attr('data-srcset'));
      add(attr('data-src'));
    }
    if (name === 'video') add(attr('poster'));
    if (name === 'input' && attr('type').toLowerCase() === 'image') add(attr('src'));
    if (name !== 'link') continue;
    const rel = attr('rel').toLowerCase();
    if (/(?:^|\s)(?:stylesheet|icon|preload|modulepreload)(?:\s|$)/.test(rel)) {
      add(attr('href'));
      if (attr('as').toLowerCase() === 'image') srcset(attr('imagesrcset'));
    }
  }
  return [...assets];
}
