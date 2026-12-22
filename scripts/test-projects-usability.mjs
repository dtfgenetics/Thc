import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('site/public-route-patch/projects/index.html', 'utf8');
const css = readFileSync('site/public-route-patch/projects/projects.css', 'utf8');
const registry = JSON.parse(readFileSync('data/public-navigation.json', 'utf8'));
const publicGames = registry.games.filter(game => game.public);
const multiplayer = publicGames.filter(game => game.status === 'multiplayer');
const candidates = registry.games.filter(game => !game.public && game.candidateRoute);
const main = html.match(/<main>[\s\S]*?<\/main>/)?.[0];
assert.ok(main, 'Main content exists');
const hrefs = [...main.matchAll(/<a\b[^>]*href=(['"])([^'"]+)\1/g)].map(m => m[2]);
const gameLinks = hrefs.filter(href=>/^\/games\/[^/]+\/$/.test(href));
assert.deepEqual(gameLinks.slice().sort(), publicGames.map(game => game.route).sort(),
  'Every registered public game appears exactly once and only registered games have direct links');
for (const game of candidates) assert.ok(!hrefs.includes(game.candidateRoute), 'Development candidate leaked: '+game.id);
assert.ok(main.includes('<strong>'+publicGames.length+'</strong><span>public browser games</span>'));
assert.ok(main.includes('<strong>'+multiplayer.length+'</strong><span>public multiplayer games</span>'));
assert.ok(main.includes('<strong>'+candidates.length+'</strong><span>release/runtime candidates</span>'));
const articles = [...main.matchAll(/<article class='card'>([\s\S]*?)<\/article>/g)].map(m=>m[1]);
for (const game of publicGames) {
  const card = articles.find(article=>article.includes("href='"+game.route+"'"));
  assert.ok(card, 'Missing card: '+game.id);
  if (game.status === 'candidate') {
    assert.ok(card.includes('Public candidate'));
    assert.ok(card.includes('Check availability'));
    assert.ok(!card.includes('Play now'));
  } else {
    assert.ok(card.includes('Open game:'));
  }
}
assert.doesNotMatch(html,/href=['"]\/(?:shop|cart|checkout|product)(?:\/|['"])/i,'Sales hold: no purchase destinations');
assert.ok(hrefs.includes('/games/'), 'Direct Game Hub action preserved');
const nav = main.match(/<nav class='quicknav'[^>]*>[\s\S]*?<\/nav>/)?.[0];
assert.ok(nav && nav.includes("href='/games/'"), 'Game Hub immediately available');
for (const fragment of ['platform','live-games','multiplayer','development']) {
  assert.ok(nav.includes("href='#"+fragment+"'"));
  assert.equal((main.match(new RegExp("id='"+fragment+"'","g"))||[]).length,1);
}
const details = [...main.matchAll(/<details\b([^>]*)>/g)];
const summaries = [...main.matchAll(/<summary>([^<]+)<\/summary>/g)].map(m=>m[1]);
assert.equal(details.length, summaries.length);
assert.equal(details.length,(main.match(/<\/details>/g)||[]).length);
assert.equal(summaries.length,new Set(summaries).size,'Contextual unique summary labels');
assert.ok(details.every(m=>!m[1].match(/\bopen\b/)));
assert.match(css,/main \.quicknav\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);overflow:visible/);
assert.match(css,/min-height:44px/);
assert.match(css,/min-height:48px/);
assert.match(css,/main :is\(a,summary\):focus-visible/);
assert.match(html,/dtf-release-fingerprint: projects-public-games-24-ux-v6/);
assert.match(html,/This roadmap follows the same release records used by DTFSeeds deployment\./);
console.log('Projects usability: '+publicGames.length+' unique registry routes, '+multiplayer.length+' multiplayer, '+candidates.length+' nonpublic candidates; native disclosure and sales-hold contract passed.');
