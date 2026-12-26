import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createOnlineLiveOpsAdapter } from '../../shared-platform/src/online-liveops.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const apiPhp = fs.readFileSync(path.join(root, 'site/public-route-patch/games/protect-the-plants/api.php'), 'utf8');
const presencePhp = fs.readFileSync(path.join(root, 'site/public-route-patch/games/protect-the-plants/presence.php'), 'utf8');
const adapterJs = fs.readFileSync(path.join(root, 'site/public-route-patch/games/protect-the-plants/liveops-v1.js'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'site/public-route-patch/games/protect-the-plants/app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'site/public-route-patch/games/protect-the-plants/index.html'), 'utf8');

// PHP live-ops & observability surface checks for api.php and presence.php
for (const envVar of [
  'DTF_BURN_BUDS_ENABLED',
  'DTF_BURN_BUDS_MAINTENANCE_MODE',
  'DTF_BURN_BUDS_MULTIPLAYER_ENABLED',
  'DTF_BURN_BUDS_LIVEOPS_MESSAGE',
  'DTF_BURN_BUDS_RETRY_AFTER_SECONDS',
]) {
  assert.ok(apiPhp.includes(envVar), `api.php must reference ${envVar}`);
  assert.ok(presencePhp.includes(envVar), `presence.php must reference ${envVar}`);
}
assert.match(apiPhp, /header\('Retry-After: '/);
assert.match(presencePhp, /header\('Retry-After: '/);
assert.match(apiPhp, /'metricsSchemaVersion' => 1/);
assert.match(apiPhp, /'room_create_failed'/);
assert.match(apiPhp, /'room_join_failed'/);
assert.match(apiPhp, /'runtime_error'/);
assert.match(apiPhp, /ops_record_timing/);
assert.match(apiPhp, /register_shutdown_function/);

// Browser wiring checks
assert.ok(adapterJs.includes("from '/games/shared-platform/index.mjs'"));
assert.ok(adapterJs.includes("gameId: 'protect-the-plants'"));
assert.ok(indexHtml.includes('<script type="module" src="./liveops-v1.js"></script>'));
assert.ok(indexHtml.indexOf('liveops-v1.js') < indexHtml.indexOf('./app.js'));
assert.ok(appJs.includes('BurnBudsLiveOps'));
assert.ok(appJs.includes('applyHealthPayload'));
assert.ok(appJs.includes('applyHttpError'));
assert.ok(appJs.includes('recordTiming'));
assert.ok(appJs.includes('checkServiceHealth'));

// Behavioral check with canonical shared adapter
const events = [];
const adapter = createOnlineLiveOpsAdapter({
  gameId: 'protect-the-plants',
  releaseVersion: 'protocol-v1',
  sink: { emit: (record) => events.push(record) },
});
const blocked = adapter.applyHttpError({
  action: 'join',
  status: 503,
  payload: { error: 'Burn Buds multiplayer is temporarily disabled.', mode: 'multiplayer-disabled' },
  retryAfterHeader: '30',
});
assert.equal(blocked.isLiveOpsBlock, true);
assert.equal(blocked.multiplayer.mode, 'multiplayer-disabled');
assert.equal(blocked.multiplayer.state.retryAfterSeconds, 30);
assert.ok(events.some((e) => e.name === 'room_join_failed'));

adapter.applyHealthPayload({ ok: true, mode: 'normal', enabled: true, maintenance: false, multiplayerEnabled: true });
assert.equal(adapter.availability().available, true);

console.log('protect-the-plants live-ops adapter contract tests passed');
