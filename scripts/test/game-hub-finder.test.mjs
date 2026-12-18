import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = process.argv[2] || readFileSync(new URL('../../site/public-route-patch/games/index.html', import.meta.url), 'utf8');
const source = html.match(/<script>\s*(\(\(\) => \{\s*const root = document\.querySelector\('\[data-game-finder\]'\);[\s\S]*?)<\/script>/)?.[1];
assert.ok(source, 'game finder script found');

function fixture() {
  const sections = [...html.matchAll(/<(section(?=[^>]*\bid="play-now")|details)\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)]
    .filter(([, tag, id]) => id === 'play-now' || tag === 'details')
    .map(([markup, tag, id, body]) => {
      const entries = [...body.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)].map(([article]) => ({
        hidden: false,
        textContent: article.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '),
        title: article.match(/<h3>([^<]+)<\/h3>/)?.[1],
      }));
      return {
        id, tagName: tag.toUpperCase(), hidden: false, dataset: {},
        ...(tag === 'details' ? { open: /\sopen(?:\s|>)/.test(markup.slice(0, markup.indexOf('>') + 1)) } : {}),
        entries,
        querySelectorAll(selector) {
          assert.ok(selector === 'article.card, .list article' || selector === '.hub-section-body .card, .hub-section-body .list article');
          return entries;
        },
      };
    });
  const listeners = {};
  const input = { value: '', focus() { this.focused = true; }, addEventListener(name, fn) { listeners[name] = fn; } };
  const clear = { disabled: true, addEventListener(name, fn) { listeners[name] = fn; } };
  const status = { textContent: '' };
  const document = {
    querySelector(selector) { assert.equal(selector, '[data-game-finder]'); return {}; },
    querySelectorAll(selector) {
      if (selector === '.hub-section') return sections.filter(({ tagName }) => tagName === 'DETAILS');
      assert.equal(selector, '#play-now, .hub-section');
      return sections;
    },
    getElementById(id) { return { gameFinderInput: input, gameFinderClear: clear, gameFinderStatus: status }[id]; },
    addEventListener() {},
  };
  runInNewContext(source, { document });
  return { sections, input, clear, status, listeners, search(value) { input.value = value; listeners.input(); } };
}

test('featured-only games can each be found and counted', () => {
  const f = fixture();
  for (const title of ['High IQ', 'High Land', 'Seed Man']) {
    f.search(title);
    const featured = f.sections.find(({ id }) => id === 'play-now');
    assert.equal(featured.hidden, false, title);
    assert.deepEqual(featured.entries.filter(({ hidden }) => !hidden).map(({ title }) => title.split(/[:—]/)[0].trim()), [title]);
    assert.equal(f.status.textContent, '1 matching game or project.');
  }
});

test('detail matches open their group; zero results and clear restore all groups', () => {
  const f = fixture();
  const defaultOpen = f.sections.map(({ open }) => open);
  f.search('Strain Showdown');
  assert.ok(f.sections.find(({ id }) => id === 'strategy').open);
  assert.ok(f.sections.find(({ id }) => id === 'play-now').hidden);
  assert.equal(f.status.textContent, '1 matching game or project.');
  f.search('not-a-title-xyz');
  assert.ok(f.sections.every(({ hidden }) => hidden));
  assert.equal(f.status.textContent, '0 matching games or projects. Clear filters or try another title.');
  assert.equal(f.clear.disabled, false);
  f.listeners.click();
  assert.equal(f.input.value, '');
  assert.equal(f.input.focused, true);
  assert.equal(f.clear.disabled, true);
  assert.deepEqual(f.sections.map(({ open }) => open), defaultOpen);
  assert.ok(f.sections.every(({ hidden, entries }) => !hidden && entries.every((entry) => !entry.hidden)));
});

test('featured cards use display:grid but explicitly honor hidden', () => {
  assert.match(html, /\.feature-card\{display:grid/);
  assert.match(html, /\.game-hub-page \.card\[hidden\],\.game-hub-page \.list article\[hidden\]\{display:none!important\}/);
});
