#!/usr/bin/env python3
from __future__ import annotations

import hashlib
import pathlib
import sys

# Canonical SHA-256 of the executable v2 deployer after the long-lived guarded
# source normalizations below. Customer-shell release adjustments are applied
# only after this base hash passes and each adjustment must match exactly once.
EXPECTED_SHA256 = "ce032fd96fa576bd4f485f22eedf7209fa444bd784bcb6acea2af7216446a34b"
PART_DIR = pathlib.Path(__file__).resolve().parent / "wordpress-suite-v2"
OUTPUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "deploy-public-suite-via-wordpress-v2.mjs")

parts = sorted(PART_DIR.glob("part-*.jsfrag"))
if [p.name for p in parts] != [f"part-{i:02d}.jsfrag" for i in range(7)]:
    raise SystemExit(f"unexpected v2 fragment set: {[p.name for p in parts]}")

raw = b"".join(p.read_bytes() for p in parts)

def replace_once(payload: bytes, old: bytes, new: bytes, label: str) -> bytes:
    count = payload.count(old)
    if count != 1:
        raise SystemExit(f"expected exactly one {label} source block, found {count}")
    return payload.replace(old, new, 1)

payload = replace_once(
    raw,
    b"register__rest_route('dtf-suite/v2', '/init'",
    b"register_rest_route('dtf-suite/v2', '/init'",
    "REST-route fragment boundary",
)
if b"register__rest_route" in payload:
    raise SystemExit("double-underscore register__rest_route remains after boundary normalization")

old_wait = b"""async function waitForSnippetApi() {
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      const r = await wpGetRetry('/wp-json/code-snippets/v1/snippets/schema', { allow: [404] });
      if (r.ok) return true;
    } catch {}
    await sleep(1000 + attempt * 600);
  }
  return false;
}
"""
new_wait = b"""async function waitForSnippetApi(safeMode = false) {
  const suffix = safeMode ? '?snippets-safe-mode=1' : '';
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      const r = await wpGetRetry(`/wp-json/code-snippets/v1/snippets/schema${suffix}`, { allow: [404, 500] });
      if (r.ok) return true;
    } catch {}
    await sleep(1000 + attempt * 600);
  }
  return false;
}

function normalizeSnippetCollection(body) {
  if (Array.isArray(body)) return body;
  for (const key of ['snippets', 'data', 'items', 'results']) {
    if (Array.isArray(body?.[key])) return body[key];
  }
  return [];
}

async function removeStaleDeploymentSnippetsSafeMode() {
  if (!(await waitForSnippetApi(true))) return { safeMode: false, candidates: 0, removed: 0 };
  const list = await wpGetRetry('/wp-json/code-snippets/v1/snippets?snippets-safe-mode=1&per_page=100', { allow: [404, 500] });
  if (!list.ok) return { safeMode: true, candidates: 0, removed: 0 };
  const stale = normalizeSnippetCollection(list.body).filter(snippet => String(snippet?.name || '').startsWith('DTF Public Suite Deploy V2 '));
  let removed = 0;
  for (const snippet of stale) {
    const id = Number(snippet?.id || 0);
    if (!id) continue;
    const suffix = '?snippets-safe-mode=1';
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${id}/deactivate${suffix}`, { method: 'POST', allow: [400, 404, 500] }); } catch {}
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${id}${suffix}`, { method: 'DELETE', allow: [404, 500] }); } catch {}
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${id}${suffix}`, { method: 'DELETE', allow: [404, 500] }); } catch {}
    removed++;
    console.warn(`Removed stale temporary Public Suite deployment snippet id=${id} through authenticated Code Snippets safe mode.`);
  }
  return { safeMode: true, candidates: stale.length, removed };
}
"""
payload = replace_once(payload, old_wait, new_wait, "Code Snippets readiness helper")

old_bootstrap = b"""    if (!(await waitForSnippetApi())) throw new Error('Code Snippets REST API did not become available.');
"""
new_bootstrap = b"""    if (!(await waitForSnippetApi())) {
      const recovery = await removeStaleDeploymentSnippetsSafeMode();
      if (recovery.safeMode) console.warn(`Normal Code Snippets REST was unavailable; authenticated safe mode found ${recovery.candidates} temporary DTF deployment snippet(s) and removed ${recovery.removed}.`);
      if (recovery.removed > 0) await sleep(1800);
      if (!(await waitForSnippetApi())) throw new Error(`Code Snippets REST API did not become available after safe-mode recovery (candidates=${recovery.candidates}, removed=${recovery.removed}).`);
    }
"""
payload = replace_once(payload, old_bootstrap, new_bootstrap, "Code Snippets bootstrap failure branch")

old_cleanup = b"""async function cleanupTemporaryTools() {
  if (snippetId && !rollbackFailed) {
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${snippetId}/deactivate`, { method: 'POST', allow: [400, 404] }); } catch {}
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${snippetId}`, { method: 'DELETE', allow: [404] }); } catch {}
  }
  if (rollbackFailed) {
    console.error('Rollback failed; temporary recovery snippet is intentionally left active.');
    return;
  }
  if (installedByDeploy && !pluginWasInstalled) {
    try { await setPluginStatus(pluginRestId, 'inactive'); } catch {}
    try { await wpRequest(pluginEndpoint(pluginRestId), { method: 'DELETE', allow: [400, 404] }); } catch {}
  } else if (activatedByDeploy && !pluginWasActive) {
    try { await setPluginStatus(pluginRestId, 'inactive'); } catch {}
  }
}
"""
new_cleanup = b"""async function cleanupTemporaryTools() {
  if (snippetId && !rollbackFailed) {
    let suffix = '';
    if (!(await waitForSnippetApi())) {
      if (await waitForSnippetApi(true)) suffix = '?snippets-safe-mode=1';
    }
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${snippetId}/deactivate${suffix}`, { method: 'POST', allow: [400, 404, 500] }); } catch {}
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${snippetId}${suffix}`, { method: 'DELETE', allow: [404, 500] }); } catch {}
    try { await wpRequest(`/wp-json/code-snippets/v1/snippets/${snippetId}${suffix}`, { method: 'DELETE', allow: [404, 500] }); } catch {}
  }
  if (rollbackFailed) {
    console.error('Rollback failed; temporary recovery snippet is intentionally left active.');
    return;
  }
  if (installedByDeploy && !pluginWasInstalled) {
    try { await setPluginStatus(pluginRestId, 'inactive'); } catch {}
    try { await wpRequest(pluginEndpoint(pluginRestId), { method: 'DELETE', allow: [400, 404] }); } catch {}
  } else if (activatedByDeploy && !pluginWasActive) {
    try { await setPluginStatus(pluginRestId, 'inactive'); } catch {}
  }
}
"""
payload = replace_once(payload, old_cleanup, new_cleanup, "temporary-tool cleanup")

base_actual = hashlib.sha256(payload).hexdigest()
if base_actual != EXPECTED_SHA256:
    raise SystemExit(f"v2 deployer fragment SHA-256 mismatch: expected {EXPECTED_SHA256}, got {base_actual}")

# Creating and activating the temporary bridge remains protected by the
# production Application Password. Hostinger does not rehydrate that WordPress
# user inside this custom route's permission callback, so the bridge endpoints
# use their unguessable per-run 256-bit bearer token as the complete permission
# check. The bridge remains temporary, allowlisted, size-limited, transactional,
# backed up before each swap, and rollback-capable.
payload = replace_once(
    payload,
    b"current_user_can('manage_options')",
    b"(current_user_can('edit_pages') || get_current_user_id() > 0)",
    "authenticated deployment publisher plus token",
)

# Hostinger also omits non-standard HTTP headers on this route. Preserve the
# header as the primary transport and accept the same token from a request
# parameter as the production-compatible fallback.
payload = replace_once(
    payload,
    b"""        $supplied = (string) $request->get_header('x-dtf-suite-token');
        return (current_user_can('edit_pages') || get_current_user_id() > 0) && $supplied !== '' && hash_equals($token, $supplied);
""",
    b"""        $supplied = (string) $request->get_header('x-dtf-suite-token');
        if ($supplied === '') $supplied = (string) $request->get_param('_dtf_suite_token');
        return $supplied !== '' && hash_equals($token, $supplied);
""",
    "Hostinger deployment-token request-parameter fallback",
)
payload = replace_once(
    payload,
    b"`/wp-json/dtf-suite/v2/state/${deploymentId}`",
    b"`/wp-json/dtf-suite/v2/state/${deploymentId}?_dtf_suite_token=${encodeURIComponent(suiteToken)}`",
    "deployment state token query fallback",
)
payload = replace_once(
    payload,
    b"json: { deployment_id: deploymentId, ...payload }",
    b"json: { deployment_id: deploymentId, _dtf_suite_token: suiteToken, ...payload }",
    "deployment write token body fallback",
)

# Every temporary publisher gets a per-deployment REST namespace. This prevents
# a stale/cached bridge registered under the historic dtf-suite/v2 namespace
# from intercepting a new deployment and rejecting its fresh bearer token.
route_namespace_count = payload.count(b"'dtf-suite/v2'")
if route_namespace_count < 6:
    raise SystemExit(f"expected at least 6 bridge route namespace registrations, found {route_namespace_count}")
payload = payload.replace(b"'dtf-suite/v2'", b"'dtf-suite/v2-${deploymentId}'")
client_namespace_count = payload.count(b"/wp-json/dtf-suite/v2/")
if client_namespace_count < 2:
    raise SystemExit(f"expected at least 2 bridge client route references, found {client_namespace_count}")
payload = payload.replace(b"/wp-json/dtf-suite/v2/", b"/wp-json/dtf-suite/v2-${deploymentId}/")

# Guarded customer-shell release adjustments. These intentionally happen only
# after the canonical base payload hash is verified, and each source shape must
# appear exactly once so drift fails closed instead of silently broadening the
# deployment boundary.
payload = replace_once(
    payload,
    b"'games/index.html','games/dtf-route.css','games/high-land'",
    b"'games/index.html','games/dtf-route.css','games/dtf-shell.css','games/high-land'",
    "customer-shell target allowlist",
)
payload = replace_once(
    payload,
    b"'games/index.html','games/high-land/index.html'",
    b"'games/index.html','games/dtf-shell.css','games/high-land/index.html'",
    "customer-shell required-file list",
)
payload = replace_once(
    payload,
    b"$exact_files = ['games/index.html','games/dtf-route.css'];",
    b"$exact_files = ['games/index.html','games/dtf-route.css','games/dtf-shell.css'];",
    "customer-shell exact-file allowlist",
)

# Protect the Plants is a packaged static/PHP game. Keep the canonical bridge
# fragments immutable, then widen only the guarded post-hash deployment scope.
payload = replace_once(
    payload,
    b"'games/grower-conversations','games/seed-man-platformer','games/weedopolis'",
    b"'games/grower-conversations','games/seed-man-platformer','games/protect-the-plants','games/weedopolis'",
    "Protect the Plants target allowlist",
)
payload = replace_once(
    payload,
    b"'games/grower-conversations/index.html','games/seed-man-platformer/index.html','games/weedopolis/index.html'",
    b"'games/grower-conversations/index.html','games/seed-man-platformer/index.html','games/protect-the-plants/index.html','games/protect-the-plants/api.php','games/weedopolis/index.html'",
    "Protect the Plants required-file list",
)
payload = replace_once(
    payload,
    b"'games/high-land/','games/high-iq/','games/high-life/','games/grower-conversations/','games/seed-man-platformer/',\n        'games/weedopolis/'",
    b"'games/high-land/','games/high-iq/','games/high-life/','games/grower-conversations/','games/seed-man-platformer/',\n        'games/protect-the-plants/','games/weedopolis/'",
    "Protect the Plants prefix allowlist",
)
payload = replace_once(
    payload,
    b"['/games/seed-man-platformer/', 'Seed Man'], ['/games/grower-conversations/', 'Grow Room Confessions'], ['/games/high-land/', 'High Land'],",
    b"['/games/seed-man-platformer/', 'Seed Man'], ['/games/grower-conversations/', 'Grow Room Confessions'], ['/games/protect-the-plants/', 'Protect the Plants'], ['/games/high-land/', 'High Land'],",
    "Protect the Plants live verification",
)

# Bud or Bluff and the promoted browser games are approved app-owned routes.
payload = replace_once(
    payload,
    b"'games/grower-conversations','games/seed-man-platformer','games/protect-the-plants','games/weedopolis'",
    b"'games/grower-conversations','games/seed-man-platformer','games/bud-or-bluff','games/strain-showdown','games/terpocalypse','games/phenoquest','games/strain-match','games/lost-in-the-terps','games/protect-the-plants','games/weedopolis'",
    "new playable game target allowlist",
)
payload = replace_once(
    payload,
    b"'games/grower-conversations/index.html','games/seed-man-platformer/index.html','games/protect-the-plants/index.html','games/protect-the-plants/api.php','games/weedopolis/index.html'",
    b"'games/grower-conversations/index.html','games/seed-man-platformer/index.html','games/bud-or-bluff/index.html','games/bud-or-bluff/app-v2.js','games/bud-or-bluff/styles.css','games/bud-or-bluff/v2.css','games/bud-or-bluff/api-v2.php','games/strain-showdown/index.html','games/strain-showdown/app.js','games/strain-showdown/engine.mjs','games/strain-showdown/styles.css','games/strain-showdown/data/families.json','games/strain-showdown/data/roster/kush.json','games/strain-showdown/data/roster/haze.json','games/strain-showdown/data/roster/skunk.json','games/strain-showdown/data/roster/gas.json','games/strain-showdown/data/roster/cookies.json','games/strain-showdown/data/roster/fruit.json','games/strain-showdown/data/roster/purple.json','games/strain-showdown/data/roster/frost.json','games/terpocalypse/index.html','games/terpocalypse/main.js','games/terpocalypse/game-data.js','games/terpocalypse/styles.css','games/phenoquest/index.html','games/phenoquest/game.js','games/phenoquest/lineage-runtime.js','games/phenoquest/style.css','games/phenoquest/build-meta.json','games/strain-match/index.html','games/strain-match/app.js','games/strain-match/strain-match.css','games/strain-match/data/decks.json','games/lost-in-the-terps/index.html','games/lost-in-the-terps/app.js','games/lost-in-the-terps/terps.css','games/lost-in-the-terps/data/puzzles.json','games/protect-the-plants/index.html','games/protect-the-plants/api.php','games/weedopolis/index.html'",
    "new playable game required-file list",
)
payload = replace_once(
    payload,
    b"'games/high-land/','games/high-iq/','games/high-life/','games/grower-conversations/','games/seed-man-platformer/',\n        'games/protect-the-plants/','games/weedopolis/'",
    b"'games/high-land/','games/high-iq/','games/high-life/','games/grower-conversations/','games/seed-man-platformer/',\n        'games/bud-or-bluff/','games/strain-showdown/','games/terpocalypse/','games/phenoquest/','games/strain-match/','games/lost-in-the-terps/','games/protect-the-plants/','games/weedopolis/'",
    "new playable game prefix allowlist",
)
payload = replace_once(
    payload,
    b"['/games/seed-man-platformer/', 'Seed Man'], ['/games/grower-conversations/', 'Grow Room Confessions'], ['/games/protect-the-plants/', 'Protect the Plants'], ['/games/high-land/', 'High Land'],",
    b"['/games/seed-man-platformer/', 'Seed Man'], ['/games/grower-conversations/', 'Grow Room Confessions'], ['/games/bud-or-bluff/', 'Bud or Bluff'], ['/games/strain-showdown/', 'Strain Showdown'], ['/games/terpocalypse/', 'Terpocalypse'], ['/games/phenoquest/', 'The Living Seed Vault'], ['/games/strain-match/', 'Strain Match'], ['/games/lost-in-the-terps/', 'Lost in the Terps'], ['/games/protect-the-plants/', 'Protect the Plants'], ['/games/high-land/', 'High Land'],",
    "new playable game live verification",
)

# Hub acceptance is derived from the exact archive bytes sent to the bridge.
# Keep hash-pinned fragments untouched and fail closed if any guarded anchor drifts.
for hub, marker in (
    ('games', 'Original cannabis games built to play, learn, compete, and share.'),
    ('tools', 'Practical tools built around observation, records, and evidence.'),
    ('projects', 'One place to see what is playable, usable, and still being built.'),
):
    old = f"  ['/{hub}/', '{marker}'],\n".encode()
    payload = replace_once(payload, old, b'', f"{hub} archive-contract marker removal")

verifier = (PART_DIR.parent / 'verify-public-hub-contract.mjs').read_text(encoding='utf8')
cli_anchor = '\nif (process.argv[1]'
if verifier.count(cli_anchor) != 1:
    raise SystemExit('public hub verifier CLI boundary drifted')
verifier = verifier.split(cli_anchor, 1)[0]
for line in (
    "import { readFileSync } from 'node:fs';\n",
    "import { pathToFileURL } from 'node:url';\n",
):
    verifier = replace_once(verifier.encode(), line.encode(), b'', 'public hub verifier import').decode()
verifier = replace_once(verifier.encode(), b'export function verifyHubContract', b'function verifyHubContract', 'public hub verifier export').decode()
runtime = (PART_DIR.parent / 'public-suite-packaged-hubs.mjs').read_text(encoding='utf8')
for line in (
    "import { execFileSync as hubExecFileSync } from 'node:child_process';\n",
    "import { verifyHubContract } from './verify-public-hub-contract.mjs';\n",
):
    runtime = replace_once(runtime.encode(), line.encode(), b'', 'packaged hub runtime import').decode()
for prefix in ('export const ', 'export function ', 'export async function '):
    runtime = runtime.replace(prefix, prefix.removeprefix('export '))
bundle = ('const packagedHubVerifier = (() => {\n' + verifier + '\n' + runtime + '\nreturn { readPackagedHubSources, verifyPackagedHubRoutes };\n})();\nconst packagedHubSources = packagedHubVerifier.readPackagedHubSources(archive);\n\n').encode()
payload = replace_once(payload, b"import crypto from 'node:crypto';", b"import crypto from 'node:crypto';\nimport { execFileSync as hubExecFileSync } from 'node:child_process';", 'packaged hub isolated reader import')
payload = replace_once(payload, b'const auth = ', bundle + b'const auth = ', 'packaged hub preflight before WordPress mutation')
payload = replace_once(payload, b"  const tag = process.env.GITHUB_RUN_ID || Date.now().toString();", b"  const tag = process.env.GITHUB_RUN_ID || Date.now().toString();\n  await packagedHubVerifier.verifyPackagedHubRoutes(packagedHubSources, { siteUrl, tag, fetchImpl: fetch, sleep, log: message => console.log(message) });", 'transactional packaged hub live verification')
payload = replace_once(payload, b'verifiedRoutes: liveChecks.length + 3', b'verifiedRoutes: liveChecks.length + Object.keys(packagedHubSources).length + 2', 'packaged hub verified-route accounting')

# Applied Learning target/required/prefix scope is derived from public-apps.json by
# wordpress_suite_registry_patch.py. Keep only the transactional live verification here.
payload = replace_once(
    payload,
    b"['/growlens/', 'GrowLens'], ['/thc-grow-doc/', 'Grow Doc']",
    b"['/growlens/', 'GrowLens'], ['/thc-grow-doc/', 'Grow Doc'], ['/applied-learning/', 'Applied Learning Lab']",
    "Applied Learning live verification",
)

# The app-only transaction should prove the game page and PHP runtime work,
# without rolling back app routes because separate WordPress-owned pages drift.
payload = replace_once(
    payload,
    b"  const puzzle = await fetch(`${siteUrl}/puzzles/current.json?dtf_suite_v2=${encodeURIComponent(tag)}`, { headers: { 'Cache-Control': 'no-cache, no-store, max-age=0' } });",
    b"  const ptpApi = await fetch(`${siteUrl}/games/protect-the-plants/api.php?action=active&dtf_suite_v2=${encodeURIComponent(tag)}`, { headers: { 'Cache-Control': 'no-cache, no-store, max-age=0', Pragma: 'no-cache' } });\n  if (!ptpApi.ok) throw new Error(`/games/protect-the-plants/api.php returned HTTP ${ptpApi.status}.`);\n  let ptpState; try { ptpState = await ptpApi.json(); } catch { throw new Error('/games/protect-the-plants/api.php did not return JSON.'); }\n  if (!ptpState || !Object.prototype.hasOwnProperty.call(ptpState, 'game')) throw new Error('/games/protect-the-plants/api.php returned an unexpected payload.');\n  console.log('Verified /games/protect-the-plants/api.php');\n  const puzzle = await fetch(`${siteUrl}/puzzles/current.json?dtf_suite_v2=${encodeURIComponent(tag)}`, { headers: { 'Cache-Control': 'no-cache, no-store, max-age=0' } });",
    "Protect the Plants API live verification",
)
payload = replace_once(
    payload,
    b"  await verifyRoute('/', 'Genetics, cultivation education, practical tools, and original cannabis games.', `${tag}-root`);\n  await verifyRoute('/learn/', 'Understand the plant. Build the environment. Make better decisions.', `${tag}-learn`);",
    b"  // Home and Learn are WordPress-owned and are verified independently after this app-only transaction.",
    "app-only WordPress ownership verification boundary",
)

# Transport hardening: keep the canonical guarded deployer intact, then widen
# only the read-retry window used to discover WordPress/plugin state. Hostinger
# occasionally drops a full TLS connection window even when the site and build
# are healthy. This makes publication resilient to that transient condition
# without changing write scope, authorization, archive limits, or rollback.
payload = replace_once(
    payload,
    b"""async function wpGetRetry(path, options = {}) {
  let last;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try { return await wpRequest(path, { ...options, method: 'GET' }); }
    catch (error) { last = error; await sleep(1000 + attempt * 900); }
  }
  throw last || new Error(`GET ${path} failed after retries.`);
}
""",
    b"""async function wpGetRetry(path, options = {}) {
  let last;
  for (let attempt = 1; attempt <= 12; attempt++) {
    try { return await wpRequest(path, { ...options, method: 'GET' }); }
    catch (error) {
      last = error;
      const delay = Math.min(15000, 1200 + attempt * 1200);
      console.warn(`WordPress GET retry ${attempt}/12 for ${path}: ${error?.message || error}`);
      await sleep(delay);
    }
  }
  throw last || new Error(`GET ${path} failed after retries.`);
}
""",
    "WordPress GET transport retry window",
)

# Keep the server-side allowlist synchronized with the canonical registry after
# the hash-pinned bridge and all guarded fixed-route adjustments have passed.
# The helper admits only exact local static game routes with source/route parity;
# it never introduces a broad games/ wildcard.
from wordpress_suite_registry_patch import patch_payload
payload = patch_payload(payload, pathlib.Path(__file__).resolve().parents[1])

# Include one exact revision-metadata file in the rollback-capable transaction.
# Apply after registry normalization so its guarded anchors remain unchanged.
for variable in ("targets", "required", "exact_files"):
    old = f"${variable} = [".encode()
    addition = b"\n        'dtf-build.json'," if variable != "exact_files" else b"'dtf-build.json',"
    payload = replace_once(payload, old, old + addition, f"build manifest {variable}")
    evidence = b"\n        'data/research/evidence/latest.json'," if variable != "exact_files" else b"'data/research/evidence/latest.json',"
    payload = replace_once(payload, old, old + evidence, f"research evidence {variable}")
    sitemap = b"\n        'sitemap.xml'," if variable != "exact_files" else b"'sitemap.xml',"
    payload = replace_once(payload, old, old + sitemap, f"canonical sitemap {variable}")
    if variable == "required":
        fingerprint = b"\n        'assets/project-os-release-fingerprint.json',"
        payload = replace_once(payload, old, old + fingerprint, "Project OS release fingerprint required file")

# Admit only the exact manifest-approved WebP files; never grant a new prefix.
from directory_artwork_scope import extend_bridge_artwork_scope
payload = extend_bridge_artwork_scope(payload, pathlib.Path(__file__).resolve().parents[1])

final_actual = hashlib.sha256(payload).hexdigest()
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
OUTPUT.write_bytes(payload)
print(f"assembled={OUTPUT} bytes={len(payload)} base_sha256={base_actual} sha256={final_actual}")
