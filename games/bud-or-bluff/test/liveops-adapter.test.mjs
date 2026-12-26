import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createOnlineLiveOpsAdapter } from '../../shared-platform/src/online-liveops.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const apiPhp = fs.readFileSync(path.join(root, 'site/public-route-patch/games/bud-or-bluff/api-v2.php'), 'utf8');
const adapterJs = fs.readFileSync(path.join(root, 'site/public-route-patch/games/bud-or-bluff/liveops-v1.js'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'site/public-route-patch/games/bud-or-bluff/app-v2.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'site/public-route-patch/games/bud-or-bluff/index.html'), 'utf8');

// PHP live-ops & observability surface checks
for (const envVar of [
  'DTF_BOB_ENABLED',
  'DTF_BOB_MAINTENANCE_MODE',
  'DTF_BOB_MULTIPLAYER_ENABLED',
  'DTF_BOB_LIVEOPS_MESSAGE',
  'DTF_BOB_RETRY_AFTER_SECONDS',
]) {
  assert.ok(apiPhp.includes(envVar), `api-v2.php must reference ${envVar}`);
}
assert.match(apiPhp, /header\('Retry-After: '/);
assert.match(apiPhp, /'metricsSchemaVersion'=>1/);
assert.match(apiPhp, /'room_create_failed'/);
assert.match(apiPhp, /'room_join_failed'/);
assert.match(apiPhp, /'runtime_error'/);
assert.match(apiPhp, /ops_record_timing/);
assert.match(apiPhp, /register_shutdown_function/);

// Browser wiring checks
assert.ok(adapterJs.includes("from '/games/shared-platform/index.mjs'"));
assert.ok(adapterJs.includes("gameId: 'bud-or-bluff'"));
assert.ok(indexHtml.includes('<script type="module" src="liveops-v1.js"></script>'));
assert.ok(indexHtml.indexOf('liveops-v1.js') < indexHtml.indexOf('app-v2.js'));
assert.ok(appJs.includes('BudOrBluffLiveOps'));
assert.ok(appJs.includes('applyHealthPayload'));
assert.ok(appJs.includes('applyHttpError'));
assert.ok(appJs.includes('recordTiming'));
assert.ok(appJs.includes('checkServiceHealth'));

// Behavioral check with canonical shared adapter
const events = [];
const adapter = createOnlineLiveOpsAdapter({
  gameId: 'bud-or-bluff',
  releaseVersion: 'protocol-v1',
  sink: { emit: (record) => events.push(record) },
});
const blocked = adapter.applyHttpError({
  action: 'create',
  status: 503,
  payload: { error: 'Bud or Bluff is temporarily under maintenance.', mode: 'maintenance', retryAfterSeconds: 60 },
  retryAfterHeader: '60',
});
assert.equal(blocked.isLiveOpsBlock, true);
assert.equal(blocked.multiplayer.mode, 'maintenance');
assert.equal(blocked.multiplayer.state.retryAfterSeconds, 60);
assert.ok(events.some((e) => e.name === 'room_create_failed'));

adapter.applyHealthPayload({ ok: true, mode: 'normal', enabled: true, maintenance: false, multiplayerEnabled: true });
assert.equal(adapter.availability().available, true);

console.log('bud-or-bluff live-ops adapter contract tests passed');
