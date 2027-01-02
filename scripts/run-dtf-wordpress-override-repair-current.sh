#!/usr/bin/env bash
set -euo pipefail

script="scripts/repair-dtf-wordpress-override.mjs"
test -s "$script"
test -s scripts/wordpress-ipv4-fetch-bootstrap.mjs

python3 - "$script" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
replacements={
    "$supplied = (string) $request->get_header('x-dtf-repair-token');": "$supplied = (string) $request->get_param('dtf_repair_token');",
    "return current_user_can('manage_options') && $supplied !== '' && hash_equals($token, $supplied);": "return $supplied !== '' && hash_equals($token, $supplied);",
}
for old,new in replacements.items():
    if old not in s:
        raise SystemExit(f'Expected MU repair fragment not found: {old[:120]}')
    s=s.replace(old,new,1)

header_old="headers: { 'X-DTF-Repair-Token': token }"
header_new="json: { dtf_repair_token: token }"
if s.count(header_old) != 2:
    raise SystemExit(f'Expected two MU repair token header calls, found {s.count(header_old)}')
s=s.replace(header_old,header_new)

# Stable verification markers: WordPress theme body class (checked by the repair
# script) plus each route heading as it exists after the PR #3000 content is
# published. Learn, Seeds, Gallery and Shop accept the heading written by their
# owning publisher as well as the page-source heading, because those publishers
# generate their own hero headings. Legacy headings are rejected explicitly.
checks_old='''  const checks = [
    [`/index.php?dtf_origin_check=${encodeURIComponent(token)}`, ['<h1>DTF Seeds</h1>'], ['THC Grow Doc, genetics, cultivation education, and games in one home.']],
    [`/index.php?pagename=learn&dtf_origin_check=${encodeURIComponent(token)}`, ['<h1>THC Lab</h1>', 'Learn the plant as one connected system.', 'Learn the plant as a connected system.'], ['Grow education belongs in a clean, readable library.']],
  ];'''
checks_new='''  const checks = [
    [`/index.php?dtf_origin_check=${encodeURIComponent(token)}`, ['data-dtf-home-design="thc-lab-v1"'], ['THC Grow Doc, genetics, cultivation education, and games in one home.']],
    [`/index.php?pagename=learn&dtf_origin_check=${encodeURIComponent(token)}`, ['<h1>THC Lab</h1>', 'Learn the plant as one connected system.', 'Learn the plant as a connected system.'], ['Grow education belongs in a clean, readable library.']],
    [`/?dtf_origin_check=${encodeURIComponent(token)}`, ['data-dtf-home-design="thc-lab-v1"'], ['THC Grow Doc, genetics, cultivation education, and games in one home.']],
    [`/learn/?dtf_origin_check=${encodeURIComponent(token)}`, ['<h1>THC Lab</h1>', 'Learn the plant as one connected system.', 'Learn the plant as a connected system.'], ['Grow education belongs in a clean, readable library.']],
    [`/seeds/?dtf_origin_check=${encodeURIComponent(token)}`, ['From breeding notes to documented genetics.', 'Explore our documented breeding projects.'], ['DTF Genetics catalog pages built around strain identity and grow context.']],
    [`/gallery/?dtf_origin_check=${encodeURIComponent(token)}`, ['DTF gallery.', 'See the genetics first. Explore the science behind them.'], ['Brand art and grow media give DTF Genetics its visual language.']],
    [`/shop/?dtf_origin_check=${encodeURIComponent(token)}`, ['Explore DTF Genetics breeding projects while seed sales are on hold.', 'Seed sales on hold. Explore the genetics.'], ['DTF Genetics products, seeds, apparel, and printables in one storefront path.']],
    [`/learn/atlas/?dtf_origin_check=${encodeURIComponent(token)}`, 'Living Plant Atlas Explorer', '__dtf_no_stale_atlas_marker__'],
    [`/learn/atlas/atlas-3d/index.html?dtf_origin_check=${encodeURIComponent(token)}`, 'atlas-runtime.js', '__dtf_no_stale_atlas_runtime_marker__'],
    [`/games/?dtf_origin_check=${encodeURIComponent(token)}`, 'Pick what is playable. See what is coming next.', '__dtf_no_stale_games_marker__'],
    [`/tools/?dtf_origin_check=${encodeURIComponent(token)}`, 'Record first. Investigate second. Verify over time.', '__dtf_no_stale_tools_marker__'],
  ];'''
if checks_old not in s:
    raise SystemExit('Expected current MU repair origin-check array not found')
s=s.replace(checks_old,checks_new,1)
p.write_text(s)
PY

node --check "$script"
grep -Fq "get_param('dtf_repair_token')" "$script"
grep -Fq "return \$supplied !== '' && hash_equals(\$token, \$supplied);" "$script"
grep -Fq 'data-dtf-home-design="thc-lab-v1"' "$script"
grep -Fq '<h1>THC Lab</h1>' "$script"
grep -Fq 'Learn the plant as one connected system.' "$script"
grep -Fq 'From breeding notes to documented genetics.' "$script"
grep -Fq 'DTF gallery.' "$script"
grep -Fq 'Explore DTF Genetics breeding projects while seed sales are on hold.' "$script"
grep -Fq '/seeds/?dtf_origin_check=' "$script"
grep -Fq '/gallery/?dtf_origin_check=' "$script"
grep -Fq '/shop/?dtf_origin_check=' "$script"
grep -Fq "legacyAssetPath = '/assets/dtf-home/'" "$script"
grep -Fq 'wp-theme-hostinger-ai-theme' "$script"
grep -Fq 'continuing with warning only' "$script"
grep -Fq '/learn/atlas/' "$script"
grep -Fq 'atlas-runtime.js' "$script"
grep -Fq 'Pick what is playable. See what is coming next.' "$script"
grep -Fq 'Record first. Investigate second. Verify over time.' "$script"
grep -Fq 'json: { dtf_repair_token: token }' "$script"
! grep -Fq 'X-DTF-Repair-Token' "$script"
grep -Fq "const expectedSha = 'a32f9a10a5f79580d665d8d2c4718993a9d4bc14070eb8a26a4a2386f8535a3c'" "$script"
node --import ./scripts/wordpress-ipv4-fetch-bootstrap.mjs "$script"
