import { buildGame } from '../../../scripts/build-arcade.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync('site/public-route-patch/games/high-lines/index.html', 'utf8');
const bootstrap = fs.readFileSync('site/public-route-patch/games/high-lines/app.js', 'utf8');
const runtime = fs.readFileSync('site/public-route-patch/games/high-lines/runtime.mjs', 'utf8');
const publicEngine = fs.readFileSync('site/public-route-patch/games/high-lines/engine.mjs', 'utf8');
const canonicalEngine = fs.readFileSync('games/high-lines/src/engine.mjs', 'utf8');
const baseCss = fs.readFileSync('site/public-route-patch/games/high-lines/high-lines.css', 'utf8');
const visualCss = fs.readFileSync('site/public-route-patch/games/high-lines/high-lines-v2.css', 'utf8');
const canonicalData = JSON.parse(fs.readFileSync('games/high-lines/data/scenes.json', 'utf8'));
const publicData = JSON.parse(fs.readFileSync('site/public-route-patch/games/high-lines/data/scenes.json', 'utf8'));

assert.deepEqual(publicData, canonicalData, 'public High Lines data must match canonical source');
assert.equal(publicEngine, canonicalEngine, 'public High Lines engine must match canonical source');
assert.equal(bootstrap, buildGame('high-lines'), 'Rebuild with node scripts/build-arcade.mjs');
assert.match(runtime, /from '\.\/engine\.mjs';/);
for (const forbidden of ['function createExperience(', 'function fillRegion(', 'function undoFill(', 'function resetArtwork(']) {
  assert.equal(runtime.includes(forbidden), false, `runtime must not duplicate canonical rules: ${forbidden}`);
}

assert.match(html, /DTF GENETICS · CREATIVE ACTIVITY/);
assert.doesNotMatch(html, /CREATIVE GAME LAB/);
assert.match(html, /id="scene-code"/);
assert.match(html, /id="zoom-in"/);
assert.match(html, /id="zoom-out"/);
assert.match(html, /id="zoom-reset"/);
assert.match(html, /id="undo-fill"/);
assert.match(html, /id="reset-art"/);

assert.match(runtime, /SAVE_SCHEMA_VERSION = 1/);
assert.match(runtime, /SAVE_KEY_PREFIX = 'dtf-high-lines:v1:'/);
assert.match(runtime, /Confirm Reset/);
assert.match(runtime, /copyText\(text\)/);
assert.match(runtime, /Copy failed\. Share scene code/);
assert.match(runtime, /\/\^\[1-8\]\$\/\.test\(event\.key\)/);
assert.match(runtime, /prefers-reduced-motion: reduce/);
assert.match(runtime, /Scene SVG failed the safe-inline contract/);
assert.match(runtime, /script, foreignObject/);
assert.match(runtime, /high-lines-controllable-v1/);
assert.match(runtime, /__HIGH_LINES_AGENT__/);
assert.match(runtime, /legalActions:/);
assert.match(runtime, /'select-color'/);
assert.match(runtime, /'fill-region'/);
assert.match(runtime, /selectColor: highLinesAgentSelectColor/);
assert.match(runtime, /fillRegion: highLinesAgentFillRegion/);
assert.match(runtime, /undo: highLinesAgentUndo/);
assert.match(runtime, /loadCode: highLinesAgentLoadCode/);
assert.match(runtime, /newScene:/);
assert.match(runtime, /reset: highLinesAgentReset/);
assert.match(runtime, /MouseEvent\('click', \{ bubbles: true \}\)/);
const agentSnapshotStart = runtime.indexOf('function highLinesAgentSnapshot()');
const agentSnapshotEnd = runtime.indexOf('function highLinesAgentSelectColor', agentSnapshotStart);
assert.ok(agentSnapshotStart >= 0 && agentSnapshotEnd > agentSnapshotStart, 'agent snapshot source must be discoverable');
const agentSnapshotSource = runtime.slice(agentSnapshotStart, agentSnapshotEnd);
assert.doesNotMatch(agentSnapshotSource, /hiddenObjects\.map\([^\n]*id/, 'agent snapshot must not enumerate hidden-object ids');

assert.match(baseCss, /@media\(forced-colors:active\)/);
assert.match(baseCss, /@media\(prefers-reduced-motion:reduce\)/);
assert.match(visualCss, /top:calc\(var\(--dtf-global-header-height,66px\) \+ 8px\)/);
assert.doesNotMatch(visualCss, /position:sticky;top:\.25rem/);
assert.match(visualCss, /min-height:54px/);
assert.match(visualCss, /touch-action:pan-x pan-y/);

console.log('High Lines canonical engine/data parity, save/reset/share safeguards, SVG safety, zoom controls, mobile layout, and sticky-header contracts passed.');
