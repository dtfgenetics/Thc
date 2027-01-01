#!/usr/bin/env python3
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from public_suite_resource_ownership import transform_bridge
from directory_artwork_scope import directory_artwork_paths

if len(sys.argv) != 2:
    raise SystemExit('usage: assemble-wordpress-suite-resource-aware.py OUTPUT_MJS')

ATLAS_CHLOROSIS_SVG = 'assets/education/infographics/chlorosis-pattern-check.svg'
GAMES_HUB_WEBP = 'games/assets/high-land-board-hub-720.webp'

ATLAS_TARGETS = ['atlas', 'terpene-atlas', 'ph-meter', 'tds-meter', 'vpd-chart', 'ppfd-chart', 'assets/images/atlas']
ATLAS_REQUIRED = [
    'atlas/index.html',
    'atlas/leaf-module/index.html',
    'atlas/root-system/index.html',
    'atlas/root-system/rhizosphere/index.html',
    'atlas/downloads/index.html',
    'terpene-atlas/index.html',
    'terpene-atlas/terpene-atlas-v1.css',
    'terpene-atlas/terpene-atlas-v1.js',
    'terpene-atlas/data/terpene-catalog-v1.json',
    'terpene-atlas/data/sources-v1.json',
    'terpene-atlas/data/population-summary-v1.json',
    'terpene-atlas/data/sample-profiles-v1.json',
    'ph-meter/index.html',
    'tds-meter/index.html',
    'vpd-chart/index.html',
    'ppfd-chart/index.html',
    'assets/images/atlas/root-system/rhizosphere-microbe-interaction.svg',
    ATLAS_CHLOROSIS_SVG,
]
ATLAS_PREFIXES = ['atlas/', 'terpene-atlas/', 'ph-meter/', 'tds-meter/', 'vpd-chart/', 'ppfd-chart/', 'assets/images/atlas/']
REFERENCE_LIVE_CHECKS = [
    ('/atlas/', 'THC Living Plant Atlas'),
    ('/terpene-atlas/', 'THC Terpene Atlas'),
    ('/ph-meter/', 'pH Meter'),
    ('/tds-meter/', 'TDS / EC Meter'),
    ('/vpd-chart/', 'VPD Chart'),
    ('/ppfd-chart/', 'THC Light Lab'),
]
RESOURCE_OWNED_GAME_TARGETS = ['games/high-iq', 'games/seed-man-platformer']


def extend_php_array(text: str, variable: str, additions: list[str]) -> str:
    pattern = rf'(?P<head>    \${re.escape(variable)} = \[\n)(?P<body>.*?)(?P<tail>\n    \];)'
    match = re.search(pattern, text, re.S)
    if not match:
        raise SystemExit(f'bridge array ${variable} not found')
    current = re.findall(r"'([^']+)'", match.group('body'))
    if not current:
        raise SystemExit(f'bridge array ${variable} is empty or unparsable')
    merged = [*current]
    for value in additions:
        if value not in merged:
            merged.append(value)
    if len(merged) != len(set(merged)):
        raise SystemExit(f'bridge array ${variable} contains duplicate entries after Plant/Terpene Atlas and reference-tool scope merge')
    body = ''.join(f"        {value!r},\n" for value in merged).rstrip('\n')
    return text[:match.start()] + match.group('head') + body + match.group('tail') + text[match.end():]


def add_atlas_scope(text: str) -> str:
    text = extend_php_array(text, 'targets', ATLAS_TARGETS)
    text = extend_php_array(text, 'required', ATLAS_REQUIRED)
    text = extend_php_array(text, 'prefixes', ATLAS_PREFIXES)

    live_match = re.search(r'(?P<head>const liveChecks = \[\n)(?P<body>.*?)(?P<tail>\n\];)', text, re.S)
    if not live_match:
        raise SystemExit('suite liveChecks array not found while adding Atlas/reference scope')
    body = live_match.group('body')
    for route, marker in REFERENCE_LIVE_CHECKS:
        pair = f"  [{route!r}, {marker!r}],"
        if route not in body:
            body = body.rstrip() + '\n' + pair
    text = text[:live_match.start()] + live_match.group('head') + body + live_match.group('tail') + text[live_match.end():]
    return text


def add_media_transaction_check(text: str, repo: Path, *, asset: str, function: str, label: str,
                                mime_pattern: str, cache_key: str, max_bytes: int) -> str:
    """Verify exact public media before the production publisher closes rollback."""
    payload = (repo / 'site/public-route-patch' / asset).read_bytes()
    if not 0 < len(payload) <= max_bytes:
        raise SystemExit(f'{label} is missing or exceeds the verification limit')
    anchor = 'async function verifyLive() {\n  const tag = process.env.GITHUB_RUN_ID || Date.now().toString();'
    if text.count(anchor) != 1:
        raise SystemExit(f'{label} transaction hook is missing or ambiguous')
    verify = r"""
async function __MEDIA_FUNCTION__(tag) {
  const path = __ATLAS_PATH__;
  const expectedSize = __ATLAS_SIZE__;
  const expectedHash = __ATLAS_HASH__;
  let last = 'not attempted';
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const url = new URL(siteUrl + path);
      url.searchParams.set(__MEDIA_CACHE_KEY__, `${tag}-${attempt}`);
      const response = await fetch(url.href, {
        redirect: 'error', signal: AbortSignal.timeout(15_000),
        headers: { 'Cache-Control': 'no-cache, no-store, max-age=0', Pragma: 'no-cache' },
      });
      if (response.status !== 200 || response.url !== url.href) throw new Error(`unexpected response: HTTP ${response.status}`);
      if (!/^__MEDIA_MIME__(?:\s*;|\s*$)/i.test(response.headers.get('content-type') || '')) {
        throw new Error('unexpected image content type');
      }
      if (!response.body) throw new Error('response body is absent');
      const hash = crypto.createHash('sha256');
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > expectedSize) throw new Error('response exceeds packaged byte count');
        hash.update(chunk);
      }
      if (size !== expectedSize || hash.digest('hex') !== expectedHash) throw new Error('response differs from the packaged image');
      console.log(`Verified __MEDIA_LABEL__ ${path} before finalization`);
      return;
    } catch (error) {
      last = error.message;
      if (attempt < 6) await sleep(1800 + attempt * 700);
    }
  }
  throw new Error(`__MEDIA_LABEL__ ${path} failed verification: ${last}`);
}
"""
    verify = (verify.replace('__MEDIA_FUNCTION__', function)
                    .replace('__MEDIA_CACHE_KEY__', json.dumps(cache_key))
                    .replace('__MEDIA_MIME__', mime_pattern)
                    .replace('__MEDIA_LABEL__', label)
                    .replace('__ATLAS_PATH__', json.dumps('/' + asset))
                    .replace('__ATLAS_SIZE__', str(len(payload)))
                    .replace('__ATLAS_HASH__', json.dumps(hashlib.sha256(payload).hexdigest())))
    return text.replace(anchor, verify + '\n' + anchor + f'\n  await {function}(tag);')


def add_directory_artwork_check(text: str, repo: Path) -> str:
    """Verify all approved directory images before the existing rollback closes."""
    assets = []
    for path in directory_artwork_paths(repo):
        data = (repo / 'site/public-route-patch' / path).read_bytes()
        assets.append({'path': '/' + path, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    anchor = 'async function verifyLive() {\n  const tag = process.env.GITHUB_RUN_ID || Date.now().toString();'
    if text.count(anchor) != 1:
        raise SystemExit('Directory artwork transaction hook is missing or ambiguous')
    verifier = r"""
async function verifyDirectoryArtwork(tag) {
  const assets = __DIRECTORY_ARTWORK__;
  for (let i = 0; i < assets.length; i += 4) {
    await Promise.all(assets.slice(i, i + 4).map(async item => {
      let last;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const url = new URL(siteUrl + item.path);
          url.searchParams.set('dtf_directory_verify', tag + '-' + attempt);
          const response = await fetch(url.href, {
            redirect: 'error', signal: AbortSignal.timeout(15_000),
            headers: { 'Cache-Control': 'no-cache, no-store, max-age=0', Pragma: 'no-cache', Accept: 'image/webp' },
          });
          if (response.status !== 200 || response.url !== url.href || !/^image\/webp(?:\s*;|\s*$)/i.test(response.headers.get('content-type') || '')) {
            throw new Error('Unexpected HTTP status or WebP content type');
          }
          if (!response.body) throw new Error('Missing image body');
          const hash = crypto.createHash('sha256');
          let size = 0;
          for await (const chunk of response.body) {
            size += chunk.length;
            if (size > item.size) throw new Error('Image exceeds packaged byte count');
            hash.update(chunk);
          }
          if (size !== item.size || hash.digest('hex') !== item.sha256) throw new Error('Image differs from package');
          return;
        } catch (error) {
          last = error;
          if (attempt < 3) await sleep(1200 * attempt);
        }
      }
      throw new Error('Directory artwork verification failed: ' + item.path + ': ' + last?.message);
    }));
  }
  console.log('Verified ' + assets.length + ' directory artwork files before finalization');
}
""".replace('__DIRECTORY_ARTWORK__', json.dumps(assets))
    return text.replace(anchor, verifier + '\n' + anchor + '\n  await verifyDirectoryArtwork(tag);', 1)


def add_atlas_runtime_transaction_check(text: str, repo: Path) -> str:
    """Prepare the archive readback before mutation; verify before rollback closes."""
    verifier = (repo / 'scripts/verify-atlas-runtime-live.mjs').read_text(encoding='utf-8')
    cli = 'export async function verifyAtlas('
    imports = "import { execFileSync as atlasExecFileSync } from 'node:child_process';"
    where = 'const auth = '
    hook = '  await verifyAtlasIllustration(tag);'
    if verifier.count(cli) != 1 or verifier.count(imports) != 1 or text.count(where) != 1 or text.count(hook) != 1:
        raise SystemExit('Atlas module transaction hook is missing or ambiguous')
    core = re.sub(r'^import .*;\n', '', verifier.split(cli, 1)[0], flags=re.M)
    core = re.sub(r'^export ', '', core, flags=re.M)
    bundled = ('const packagedAtlasVerifier = (() => {\n' + core
               + '\nreturn { readPackagedAtlas, verifyAtlasContract };\n})();\n'
               + 'const packagedAtlas = packagedAtlasVerifier.readPackagedAtlas(archive, siteUrl);\n')
    return imports + '\n' + text.replace(where, bundled + where).replace(
        hook, hook + '\n  await packagedAtlasVerifier.verifyAtlasContract(packagedAtlas);')


repo = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix='dtf-suite-resource-aware-') as temp:
    base = Path(temp) / 'suite-v2.mjs'
    subprocess.run([sys.executable, str(repo / 'scripts/assemble-wordpress-suite-v2.py'), str(base)], cwd=repo, check=True)
    scoped = add_atlas_scope(base.read_text())
    # The Hub references a single shared image; do not admit the games/assets/ tree.
    for name in ('targets', 'required'):
        scoped = extend_php_array(scoped, name, [GAMES_HUB_WEBP])
    exact_marker = '    $exact_files = ['
    if scoped.count(exact_marker) != 1:
        raise SystemExit('Games Hub exact-file allowlist hook is missing or ambiguous')
    scoped = scoped.replace(exact_marker, exact_marker + repr(GAMES_HUB_WEBP) + ',', 1)
    scoped = add_media_transaction_check(scoped, repo, asset=ATLAS_CHLOROSIS_SVG, function='verifyAtlasIllustration',
                                         label='Atlas illustration', mime_pattern=r'image\/svg\+xml',
                                         cache_key='dtf_atlas_verify', max_bytes=64 * 1024)
    scoped = add_media_transaction_check(scoped, repo, asset=GAMES_HUB_WEBP, function='verifyGamesHubArtwork',
                                         label='Games Hub artwork', mime_pattern=r'image\/webp',
                                         cache_key='dtf_hub_art_verify', max_bytes=256 * 1024)
    scoped = add_directory_artwork_check(scoped, repo)
    transformed, report = transform_bridge(add_atlas_runtime_transaction_check(scoped, repo), repo)

    for marker in [*ATLAS_TARGETS, *ATLAS_REQUIRED, *ATLAS_PREFIXES]:
        if repr(marker) not in transformed:
            raise SystemExit(f'Plant/Terpene Atlas/reference-tool scope marker disappeared from resource-aware bridge: {marker}')
    for target in RESOURCE_OWNED_GAME_TARGETS:
        if repr(target) in transformed:
            raise SystemExit(f'resource-owned game target remained after Plant/Terpene Atlas and reference-tool scope merge: {target}')
    if "'games/high-land'" not in transformed:
        raise SystemExit('suite-owned High Land target disappeared before its independent publisher is proven')

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(transformed)

print(json.dumps({
    **report,
    'atlasScope': {
        'targets': ATLAS_TARGETS,
        'required': ATLAS_REQUIRED,
        'prefixes': ATLAS_PREFIXES,
    },
    'output': str(output),
}, indent=2))
