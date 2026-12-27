import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

const html = fs.readFileSync('site/public-route-patch/games/terpocalypse/index.html', 'utf8');
const main = fs.readFileSync('site/public-route-patch/games/terpocalypse/main.js', 'utf8');
const css = fs.readFileSync('site/public-route-patch/games/terpocalypse/styles.css', 'utf8');
const mobileCss = fs.readFileSync('site/public-route-patch/games/terpocalypse/mobile-gameplay-v2.css', 'utf8');
const visibilityPause = fs.readFileSync('site/public-route-patch/games/terpocalypse/visibility-pause-v1.js', 'utf8');
const sourceRevision = fs.readFileSync('site/public-route-patch/games/terpocalypse/source-revision.txt', 'utf8');

assert.match(html, /LEVEL 01 · THE VEG LAB/);
assert.match(html, /Original DTF Genetics browser action game/);
assert.match(html, /visibility-pause-v1\.js/);
assert.match(html, /mobile-gameplay-v2\.css/);
assert.match(html, /class="mission-briefing"/);
assert.match(html, /Clear threats/);
assert.match(html, /Find keycard/);
assert.match(html, /Extract/);
assert.doesNotMatch(html, /playable browser prototype/i);
assert.doesNotMatch(html, /user-scalable=no/);

assert.match(main, /function pauseGame\(\)/);
assert.match(main, /if\(mode!=="running"\)return;/);
assert.match(main, /pointerlockchange/);
assert.match(main, /requestAimLock/);
assert.match(css, /\.hub-back,\.sound-toggle\{min-height:44px/);
assert.match(css, /\.touch-right \.small-action\{height:44px/);
assert.match(css, /\.touch-right>div:first-child button\{height:44px/);
assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
assert.match(css, /@media\(forced-colors:active\)/);
assert.match(css, /outline:3px solid Highlight/);
assert.match(css, /\.mission-briefing\{/);
assert.match(mobileCss, /--terp-mobile-hud-reserve: 96px/);
assert.match(mobileCss, /bottom: calc\(var\(--terp-mobile-hud-reserve\)/);
assert.match(visibilityPause, /releaseHeldKeyboardControls/);
assert.match(visibilityPause, /visibilitychange/);
assert.match(sourceRevision, /repository=dtfgenetics\/Terpocalapse/);
assert.match(sourceRevision, /commit=f4cdf6909ea95d7c79218e7d3d9a7491376e1ed1/);

const sourceHashes = {
  "index.html": "8c063cd24dd23ce8b4b37fa60b3eaf26b2efdbc6212b746cd9a81d41f53aab8b",
  "main.js": "44bd20261ed98e68f65c4b8487b12b4edeb8e47061fddeb6ceeb256ddd99979f",
  "game-data.js": "267fcde45dd9f05636d4bf5e0beaea8f2aff9f913f46c77ab9a7d634e1b90ce7",
  "styles.css": "e05461fb1c4a912f52c7b56f0aabda1e485050ae15bbf2209f413a106fb73b1c",
  "mobile-gameplay-v2.css": "886b1cfe3ef070f2a71c1f19324fa453ff6c5211809218a7378f2070c7efb586",
  "visibility-pause-v1.js": "ae869fe54fa2e4a274f37fdc08f12672d54c80e1377ce8f4f5a142ea7e4c869b"
};
for(const [name,expected] of Object.entries(sourceHashes)){
  const actual=createHash('sha256').update(fs.readFileSync('site/public-route-patch/games/terpocalypse/'+name)).digest('hex');
  assert.equal(actual,expected,name+' must match the verified canonical source pin');
}
console.log('Terpocalypse public runtime contracts passed.');
await import('./public-input-lifecycle.test.mjs');
await import('./public-level-topology.test.mjs');
