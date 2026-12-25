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
assert.match(sourceRevision, /commit=4783d230a9e860707f8c5f8fcad412c7987e7f93/);

const sourceHashes = {
  "index.html": "e7baf027aa3a5ee4e165d8d02f17856ee100a1a4ce39b9b54d0fd5e3396f7137",
  "main.js": "b147c50f78987bb419f33db4817f3e0f96f8f3a907a7d4682dd9e5eb1245b474",
  "game-data.js": "267fcde45dd9f05636d4bf5e0beaea8f2aff9f913f46c77ab9a7d634e1b90ce7",
  "styles.css": "3c905c71e74d00807d56daef87b423e18af9945857f080b34e634db3ab8b051e",
  "mobile-gameplay-v2.css": "f6eed3b21264bf740007331931e440e3ef6a946a9dc769600f8e83a2f5ed601e",
  "visibility-pause-v1.js": "ae869fe54fa2e4a274f37fdc08f12672d54c80e1377ce8f4f5a142ea7e4c869b"
};
for(const [name,expected] of Object.entries(sourceHashes)){
  const actual=createHash('sha256').update(fs.readFileSync('site/public-route-patch/games/terpocalypse/'+name)).digest('hex');
  assert.equal(actual,expected,name+' must match the verified canonical source pin');
}
console.log('Terpocalypse public runtime contracts passed.');
await import('./public-input-lifecycle.test.mjs');
await import('./public-level-topology.test.mjs');
