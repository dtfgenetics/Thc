#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEPLOYER="$ROOT_DIR/scripts/deploy/hostinger-overlay.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail() {
  echo "hostinger-overlay test: $*" >&2
  exit 1
}

make_archive() {
  local destination="$1"
  local sha="$2"
  local complete="${3:-yes}"
  local payload="$TMP/payload-$sha"
  rm -rf "$payload"
  mkdir -p "$payload/games/bud-or-bluff" "$payload/games/protect-the-plants"

  printf '%s\n' '24 playable browser games - replacement' > "$payload/games/index.html"
  printf '%s\n' '<title>Bud or Bluff</title>' > "$payload/games/bud-or-bluff/index.html"
  printf '%s\n' '<title>Burn Buds</title>' > "$payload/games/protect-the-plants/index.html"
  if [[ "$complete" == "yes" ]]; then
    printf '%s\n' '<?php echo "ok";' > "$payload/games/bud-or-bluff/api-v2.php"
    printf '%s\n' '<?php echo "ok";' > "$payload/games/protect-the-plants/api.php"
  fi
  printf '{"master":"%s"}\n' "$sha" > "$payload/dtf-build.json"
  printf '%s\n' "$sha" > "$payload/.dtf-source-sha"
  tar -C "$payload" -czf "$destination" .
}

make_public_suite_archive() {
  local destination="$1"
  local sha="$2"
  local payload="$TMP/public-suite-$sha"
  rm -rf "$payload"
  mkdir -p \
    "$payload/assets" \
    "$payload/blog" \
    "$payload/games/bud-or-bluff" \
    "$payload/games/protect-the-plants" \
    "$payload/projects" \
    "$payload/tools" \
    "$payload/atlas" \
    "$payload/terpene-atlas" \
    "$payload/ph-meter" \
    "$payload/tds-meter" \
    "$payload/vpd-chart" \
    "$payload/ppfd-chart" \
    "$payload/growlens" \
    "$payload/thc-grow-doc" \
    "$payload/puzzles" \
    "$payload/learn/infographics"

  printf '%s\n' 'asset replacement' > "$payload/assets/marker.txt"
  printf '%s\n' '24 playable browser games - public suite replacement' > "$payload/games/index.html"
  printf '%s\n' '<title>Bud or Bluff</title>' > "$payload/games/bud-or-bluff/index.html"
  printf '%s\n' '<?php echo "ok";' > "$payload/games/bud-or-bluff/api-v2.php"
  printf '%s\n' 'projects replacement' > "$payload/projects/index.html"
  printf '%s\n' 'tools replacement' > "$payload/tools/index.html"
  printf '%s\n' 'plant atlas replacement' > "$payload/atlas/index.html"
  printf '%s\n' 'terpene atlas replacement' > "$payload/terpene-atlas/index.html"
  printf '%s\n' 'pH meter replacement' > "$payload/ph-meter/index.html"
  printf '%s\n' 'TDS meter replacement' > "$payload/tds-meter/index.html"
  printf '%s\n' 'VPD chart replacement' > "$payload/vpd-chart/index.html"
  printf '%s\n' 'PPFD chart replacement' > "$payload/ppfd-chart/index.html"
  printf '%s\n' '<title>Burn Buds</title>' > "$payload/games/protect-the-plants/index.html"
  printf '%s\n' '<?php echo "ok";' > "$payload/games/protect-the-plants/api.php"
  printf '%s\n' 'growlens replacement' > "$payload/growlens/index.html"
  printf '%s\n' 'grow doc replacement' > "$payload/thc-grow-doc/index.html"
  printf '%s\n' '{}' > "$payload/puzzles/current.json"

  # Deliberately include staged Blog and Learn trees. The deployer must ignore
  # both because canonical WordPress owns /blog and Learning owns /learn.
  printf '%s\n' 'Redirect 301 /blog/ /learn/' > "$payload/blog/.htaccess"
  printf '%s\n' 'staged learn content must never be activated' > "$payload/learn/infographics/index.html"

  printf '{"master":"%s"}\n' "$sha" > "$payload/dtf-build.json"
  printf '%s\n' "$sha" > "$payload/.dtf-source-sha"
  tar -C "$payload" -czf "$destination" .
}

DOMAIN="$TMP/domains/dtfseeds.com"
PUBLIC_ROOT="$DOMAIN/public_html"
mkdir -p "$PUBLIC_ROOT/games/bud-or-bluff" "$TMP/home"
printf '%s\n' 'old game hub' > "$PUBLIC_ROOT/games/index.html"
printf '%s\n' 'old bob page' > "$PUBLIC_ROOT/games/bud-or-bluff/index.html"
printf '%s\n' '<?php echo "old";' > "$PUBLIC_ROOT/games/bud-or-bluff/api-v2.php"
printf '%s\n' '{"master":"old"}' > "$PUBLIC_ROOT/dtf-build.json"
printf '%s\n' 'previous-sha' > "$PUBLIC_ROOT/.dtf-deployed-sha"

SOURCE_SHA="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
ARCHIVE="$TMP/release-$SOURCE_SHA.tgz"
make_archive "$ARCHIVE" "$SOURCE_SHA"

OUTPUT="$(HOME="$TMP/home" bash "$DEPLOYER" activate "$PUBLIC_ROOT" "$SOURCE_SHA" games "$ARCHIVE")"
BACKUP_ID="$(printf '%s\n' "$OUTPUT" | sed -n 's/^backup_id=//p')"
[[ -n "$BACKUP_ID" ]] || fail "activation did not return a backup id"
grep -Fq 'replacement' "$PUBLIC_ROOT/games/index.html" || fail "new game hub was not activated"
[[ "$(cat "$PUBLIC_ROOT/.dtf-deployed-sha")" == "$SOURCE_SHA" ]] || fail "deployment SHA marker was not written"
grep -Fq 'old game hub' "$DOMAIN/.dtf-backups/$BACKUP_ID/games/index.html" || fail "previous game hub was not backed up"

HOME="$TMP/home" bash "$DEPLOYER" rollback "$PUBLIC_ROOT" "$BACKUP_ID" games >/dev/null
grep -Fq 'old game hub' "$PUBLIC_ROOT/games/index.html" || fail "rollback did not restore the previous game hub"
grep -Fq 'old bob page' "$PUBLIC_ROOT/games/bud-or-bluff/index.html" || fail "rollback did not restore Bud or Bluff"
[[ "$(cat "$PUBLIC_ROOT/.dtf-deployed-sha")" == "previous-sha" ]] || fail "rollback did not restore deployment metadata"

# A consumed backup must not be replayed against the restored live routes.
if HOME="$TMP/home" bash "$DEPLOYER" rollback "$PUBLIC_ROOT" "$BACKUP_ID" games >/dev/null 2>&1; then
  fail "repeated rollback was accepted"
fi
grep -Fq 'old game hub' "$PUBLIC_ROOT/games/index.html" || fail "repeated rollback damaged the game hub"
[[ "$(cat "$PUBLIC_ROOT/.dtf-deployed-sha")" == "previous-sha" ]] || fail "repeated rollback damaged deployment metadata"

BAD_SHA="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
BAD_ARCHIVE="$TMP/release-$BAD_SHA.tgz"
make_archive "$BAD_ARCHIVE" "$BAD_SHA" no
BEFORE="$(sha256sum "$PUBLIC_ROOT/games/index.html" | awk '{print $1}')"
if HOME="$TMP/home" bash "$DEPLOYER" activate "$PUBLIC_ROOT" "$BAD_SHA" games "$BAD_ARCHIVE" >/dev/null 2>&1; then
  fail "incomplete payload was accepted"
fi
AFTER="$(sha256sum "$PUBLIC_ROOT/games/index.html" | awk '{print $1}')"
[[ "$BEFORE" == "$AFTER" ]] || fail "validation failure mutated the public route"

# Rejected archives must not accumulate extracted files or empty rollback trees.
[[ -z "$(find "$DOMAIN" -maxdepth 1 -name '.dtf-stage-*' -print -quit)" ]] || fail "rejected archive left a staging directory"
[[ -z "$(find "$DOMAIN/.dtf-backups" -mindepth 1 -maxdepth 1 -name '*-bbbbbbbbbbbb-*' -print -quit)" ]] || fail "rejected archive created a backup"
TRUNCATED="$TMP/truncated.tgz"
printf 'invalid archive' > "$TRUNCATED"
if HOME="$TMP/home" bash "$DEPLOYER" activate "$PUBLIC_ROOT" "$BAD_SHA" games "$TRUNCATED" >/dev/null 2>&1; then
  fail "invalid archive was accepted"
fi
[[ -z "$(find "$DOMAIN" -maxdepth 1 -name '.dtf-stage-*' -print -quit)" ]] || fail "invalid archive left a staging directory"
[[ -z "$(find "$DOMAIN/.dtf-backups" -mindepth 1 -maxdepth 1 -name '*-bbbbbbbbbbbb-*' -print -quit)" ]] || fail "invalid archive created a backup"


UNSAFE_ROOT="$TMP/not-public-root"
mkdir -p "$UNSAFE_ROOT"
UNSAFE_SHA="cccccccccccccccccccccccccccccccccccccccc"
UNSAFE_ARCHIVE="$TMP/release-$UNSAFE_SHA.tgz"
make_archive "$UNSAFE_ARCHIVE" "$UNSAFE_SHA"
if HOME="$TMP/home" bash "$DEPLOYER" activate "$UNSAFE_ROOT" "$UNSAFE_SHA" games "$UNSAFE_ARCHIVE" >/dev/null 2>&1; then
  fail "unsafe public root was accepted"
fi

# Regression: public-suite activation must preserve WordPress-owned Blog and
# Learning-owned Learn, even when a stale release archive contains both trees.
mkdir -p "$PUBLIC_ROOT/blog" "$PUBLIC_ROOT/learn"
printf '%s\n' 'canonical WordPress Blog owner marker' > "$PUBLIC_ROOT/blog/owner-marker.txt"
printf '%s\n' 'canonical Learning owner marker' > "$PUBLIC_ROOT/learn/owner-marker.txt"
BLOG_BEFORE="$(sha256sum "$PUBLIC_ROOT/blog/owner-marker.txt" | awk '{print $1}')"
LEARN_BEFORE="$(sha256sum "$PUBLIC_ROOT/learn/owner-marker.txt" | awk '{print $1}')"

SUITE_SHA="dddddddddddddddddddddddddddddddddddddddd"
SUITE_ARCHIVE="$TMP/release-$SUITE_SHA.tgz"
make_public_suite_archive "$SUITE_ARCHIVE" "$SUITE_SHA"
SUITE_OUTPUT="$(HOME="$TMP/home" bash "$DEPLOYER" activate "$PUBLIC_ROOT" "$SUITE_SHA" public-suite "$SUITE_ARCHIVE")"
SUITE_BACKUP_ID="$(printf '%s\n' "$SUITE_OUTPUT" | sed -n 's/^backup_id=//p')"
[[ -n "$SUITE_BACKUP_ID" ]] || fail "public-suite activation did not return a backup id"

BLOG_AFTER="$(sha256sum "$PUBLIC_ROOT/blog/owner-marker.txt" | awk '{print $1}')"
LEARN_AFTER="$(sha256sum "$PUBLIC_ROOT/learn/owner-marker.txt" | awk '{print $1}')"
[[ "$BLOG_BEFORE" == "$BLOG_AFTER" ]] || fail "public-suite activation changed the WordPress-owned Blog route"
[[ "$LEARN_BEFORE" == "$LEARN_AFTER" ]] || fail "public-suite activation changed the Learning-owned route"
[[ ! -e "$PUBLIC_ROOT/blog/.htaccess" ]] || fail "staged Blog redirect was incorrectly activated"
[[ ! -e "$PUBLIC_ROOT/learn/infographics/index.html" ]] || fail "staged Learn content was incorrectly activated"
grep -Fq 'plant atlas replacement' "$PUBLIC_ROOT/atlas/index.html" || fail "Plant Atlas was not activated"
grep -Fq 'terpene atlas replacement' "$PUBLIC_ROOT/terpene-atlas/index.html" || fail "Terpene Atlas was not activated"
grep -Fq 'pH meter replacement' "$PUBLIC_ROOT/ph-meter/index.html" || fail "pH reference was not activated"
grep -Fq 'TDS meter replacement' "$PUBLIC_ROOT/tds-meter/index.html" || fail "TDS reference was not activated"
grep -Fq 'VPD chart replacement' "$PUBLIC_ROOT/vpd-chart/index.html" || fail "VPD reference was not activated"
if grep -Eq '^blog\t' "$DOMAIN/.dtf-backups/$SUITE_BACKUP_ID/manifest.tsv"; then
  fail "Blog entered the public-suite mutation manifest"
fi
if grep -Eq '^learn\t' "$DOMAIN/.dtf-backups/$SUITE_BACKUP_ID/manifest.tsv"; then
  fail "Learn entered the public-suite mutation manifest"
fi

# A missing saved route must be detected before any current route is moved.
mv "$DOMAIN/.dtf-backups/$SUITE_BACKUP_ID/games" "$TMP/saved-games"
if HOME="$TMP/home" bash "$DEPLOYER" rollback "$PUBLIC_ROOT" "$SUITE_BACKUP_ID" public-suite >/dev/null 2>&1; then
  fail "incomplete rollback snapshot was accepted"
fi
grep -Fq 'public suite replacement' "$PUBLIC_ROOT/games/index.html" || fail "failed rollback changed games"
[[ "$(cat "$PUBLIC_ROOT/.dtf-deployed-sha")" == "$SUITE_SHA" ]] || fail "failed rollback changed deployment metadata"
mv "$TMP/saved-games" "$DOMAIN/.dtf-backups/$SUITE_BACKUP_ID/games"

HOME="$TMP/home" bash "$DEPLOYER" rollback "$PUBLIC_ROOT" "$SUITE_BACKUP_ID" public-suite >/dev/null
[[ "$(sha256sum "$PUBLIC_ROOT/blog/owner-marker.txt" | awk '{print $1}')" == "$BLOG_BEFORE" ]] || fail "public-suite rollback changed the WordPress-owned Blog route"
[[ "$(sha256sum "$PUBLIC_ROOT/learn/owner-marker.txt" | awk '{print $1}')" == "$LEARN_BEFORE" ]] || fail "public-suite rollback changed the Learning-owned route"

# Exercise the same packaging command used by CI, including all eight exclusions.
RELEASE="$TMP/public-suite-$SUITE_SHA"
mkdir -p "$RELEASE/assets/education/infographics"
mapfile -t banned_images < <(python3 -c 'import json,sys; print(*json.load(open(sys.argv[1]))["bannedHtml"]["urlContains"], sep="\n")' "$ROOT_DIR/site/wordpress/visual-quality-policy.json")
[[ "${#banned_images[@]}" -eq 8 ]] || fail "expected the eight reviewed quarantine filenames"
for name in "${banned_images[@]}"; do
  printf 'legacy source' > "$RELEASE/assets/education/infographics/$name"
done
printf 'approved' > "$RELEASE/assets/education/infographics/approved.webp"
printf 'same basename elsewhere' > "$RELEASE/assets/${banned_images[0]}"
PACKAGED="$TMP/scoped-suite.tgz"
( cd "$TMP"; bash "$DEPLOYER" package "$RELEASE" "$SUITE_SHA" public-suite scoped-suite.tgz )
tar -tzf "$PACKAGED" > "$TMP/scoped-list"
for name in "${banned_images[@]}"; do
  ! grep -Fxq "./assets/education/infographics/$name" "$TMP/scoped-list" || fail "quarantined image shipped: $name"
  [[ -s "$RELEASE/assets/education/infographics/$name" ]] || fail "packaging modified the source tree"
done
grep -Fxq "./assets/${banned_images[0]}" "$TMP/scoped-list" || fail "same basename outside the quarantine directory was incorrectly omitted"
grep -Fxq './assets/education/infographics/approved.webp' "$TMP/scoped-list" || fail "approved image missing"
grep -Fxq './vpd-chart/index.html' "$TMP/scoped-list" || fail "required tool missing from package"
! grep -Eq '^\./(blog|learn)/' "$TMP/scoped-list" || fail "another production owner's route was packaged"
GAMES_PACKAGED="$TMP/scoped-games.tgz"
bash "$DEPLOYER" package "$RELEASE" "$SUITE_SHA" games "$GAMES_PACKAGED"
tar -tzf "$GAMES_PACKAGED" > "$TMP/games-list"
grep -Fxq './games/index.html' "$TMP/games-list" || fail "game hub missing from games scope"
! grep -Eq '^\./(assets|vpd-chart)/' "$TMP/games-list" || fail "games package contains an out-of-scope route"

# Inventory reports real sizes, skips symlinks, marks the current rollback,
# and does not mutate backup data or deployment markers.
printf '%s\n' "$SUITE_BACKUP_ID" > "$PUBLIC_ROOT/.dtf-last-backup"
mkdir -p "$DOMAIN/.dtf-backups/manual-review"
ln -s "$TMP/home" "$DOMAIN/.dtf-backups/symlink-review"
BEFORE_LIST="$(find "$DOMAIN/.dtf-backups" -print | sort)"
REPORT="$(bash "$DEPLOYER" inventory "$PUBLIC_ROOT")"
grep -Eq "^$SUITE_BACKUP_ID[[:space:]]+public-suite[[:space:]]+[0-9]+[[:space:]]+current-rollback$" <<< "$REPORT" || fail "inventory did not protect the active rollback"
grep -Eq '^manual-review[[:space:]]+unknown[[:space:]]+[0-9]+[[:space:]]+unclassified$' <<< "$REPORT" || fail "inventory did not flag an unknown backup"
! grep -Fq 'symlink-review' <<< "$REPORT" || fail "inventory followed a symlink"
[[ "$(find "$DOMAIN/.dtf-backups" -print | sort)" == "$BEFORE_LIST" ]] || fail "inventory changed backup contents"
[[ "$(cat "$PUBLIC_ROOT/.dtf-last-backup")" == "$SUITE_BACKUP_ID" ]] || fail "inventory changed the rollback marker"
mkdir -p "$TMP/empty-domain/public_html"
grep -Fxq 'total_allocated_kib=0' < <(bash "$DEPLOYER" inventory "$TMP/empty-domain/public_html") || fail "inventory did not handle absent backups"

echo "Hostinger packaging, activation, rollback, route ownership, and backup inventory tests passed."
