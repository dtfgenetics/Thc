#!/usr/bin/env bash
set -Eeuo pipefail

die() {
  echo "hostinger-overlay: $*" >&2
  exit 1
}

require_public_root() {
  local root="$1"
  [[ "$root" == /* ]] || die "public root must be an absolute path"
  [[ "$root" != "/" ]] || die "refusing to use / as the public root"
  [[ "$(basename "$root")" == "public_html" ]] || die "public root must end in /public_html"
  [[ -d "$root" ]] || die "public root does not exist: $root"
}

require_scope() {
  case "$1" in
    games|public-suite) ;;
    *) die "unsupported scope: $1" ;;
  esac
}

scope_items() {
  local scope="$1"
  if [[ "$scope" == "games" ]]; then
    ITEMS=(games dtf-build.json)
    REQUIRED=(games/index.html games/bud-or-bluff/index.html games/bud-or-bluff/api-v2.php games/protect-the-plants/index.html games/protect-the-plants/api.php dtf-build.json)
  else
    # WordPress-owned editorial roots (including /blog) and Learning-owned
    # roots such as /learn are intentionally excluded. The public-suite worker
    # may ship independent apps and static surfaces, but it must never replace
    # a route owned by a different production writer.
    ITEMS=(
      assets
      atlas
      terpene-atlas
      ph-meter
      tds-meter
      vpd-chart
      ppfd-chart
      explore-dtf-genetics-your-destination-for-cannabis-themed-apparel-and-art
      exploring-dtf-genetics-a-hub-for-cannabis-art-and-gardening-tools
      games
      projects
      tools
      growlens
      thc-grow-doc
      puzzles
      dtf-build.json
    )
    REQUIRED=(
      assets
      games/index.html
      games/bud-or-bluff/index.html
      games/bud-or-bluff/api-v2.php
      games/protect-the-plants/index.html
      games/protect-the-plants/api.php
      projects
      tools
      atlas/index.html
      terpene-atlas/index.html
      ph-meter/index.html
      tds-meter/index.html
      vpd-chart/index.html
      ppfd-chart/index.html
      growlens/index.html
      thc-grow-doc/index.html
      puzzles/current.json
      dtf-build.json
    )
  fi
}

backup_metadata() {
  local public_root="$1"
  local backup="$2"
  local meta_dir="$backup/metadata"
  mkdir -p "$meta_dir"
  local name
  for name in .dtf-deployed-sha .dtf-deployed-scope .dtf-last-backup; do
    if [[ -e "$public_root/$name" || -L "$public_root/$name" ]]; then
      cp -a "$public_root/$name" "$meta_dir/$name"
    else
      : > "$meta_dir/$name.missing"
    fi
  done
}

restore_metadata() {
  local public_root="$1"
  local backup="$2"
  local meta_dir="$backup/metadata"
  local name
  for name in .dtf-deployed-sha .dtf-deployed-scope .dtf-last-backup; do
    rm -rf "$public_root/$name"
    if [[ -e "$meta_dir/$name" || -L "$meta_dir/$name" ]]; then
      mv "$meta_dir/$name" "$public_root/$name"
    fi
  done
}

restore_manifest() {
  local public_root="$1"
  local backup="$2"
  local preserve_dir="$3"
  local manifest="$backup/manifest.tsv"
  [[ -s "$manifest" ]] || return 0

  mkdir -p "$preserve_dir"
  mapfile -t rows < "$manifest"
  local i row item had_old current
  for (( i=${#rows[@]}-1; i>=0; i-- )); do
    row="${rows[$i]}"
    IFS=$'\t' read -r item had_old <<< "$row"
    current="$public_root/$item"

    if [[ -e "$current" || -L "$current" ]]; then
      mkdir -p "$(dirname "$preserve_dir/$item")"
      mv "$current" "$preserve_dir/$item"
    fi

    if [[ "$had_old" == "1" ]]; then
      [[ -e "$backup/$item" || -L "$backup/$item" ]] || die "backup is missing previous item: $item"
      mkdir -p "$(dirname "$current")"
      mv "$backup/$item" "$current"
    fi
  done
}

validate_stage() {
  local stage="$1"
  local source_sha="$2"
  local required
  [[ -s "$stage/.dtf-source-sha" ]] || die "stage is missing .dtf-source-sha"
  [[ "$(cat "$stage/.dtf-source-sha")" == "$source_sha" ]] || die "stage source SHA does not match requested source"
  for required in "${REQUIRED[@]}"; do
    [[ -e "$stage/$required" || -L "$stage/$required" ]] || die "stage is missing required path: $required"
  done
  grep -Fq '24 playable browser games' "$stage/games/index.html" || die "game hub validation marker is missing"
}

package_release() (
  [[ "$#" -eq 4 ]] || die "package requires RELEASE_DIR SOURCE_SHA SCOPE OUTPUT_ARCHIVE"
  local release="$1" source_sha="$2" scope="$3" archive="$4"
  [[ -d "$release" ]] || die "release directory is missing: $release"
  [[ "$source_sha" =~ ^[a-f0-9]{40}$ ]] || die "source SHA must be a 40-character lowercase Git SHA"
  require_scope "$scope"
  scope_items "$scope"

  local stage item name
  stage="$(mktemp -d)"
  trap 'rm -rf -- "$stage"' EXIT
  for item in "${ITEMS[@]}"; do
    if [[ -e "$release/$item" || -L "$release/$item" ]]; then
      cp -a -- "$release/$item" "$stage/$item"
    fi
  done
  printf '%s\n' "$source_sha" > "$stage/.dtf-source-sha"
  validate_stage "$stage" "$source_sha"

  local -a excludes=()
  if [[ "$scope" == "public-suite" ]]; then
    # Exact, reviewed names from the WordPress visual quarantine policy.
    # Omit only the public mirror; do not touch source masters or other paths.
    local -a quarantined=(
      Beneficial_Insects_and_Biological_Controls.png
      Cannabis_Nutrition_Science_Behind_Healthy_Growth.png
      Cannabis_Plant_Anatomy_Infographic.png
      Cannabis_Plant_Life_Cycle_Seed_to_Harvest_Infographic.png
      Cannabis_Sex_Expression_and_Chromosome_Combinations.png
      Cloning_Guide_with_Environment_Targets.png
      Diagnosing_Deficiency_vs_Toxicity_Infographic.png
      THC-ENC-086_Air_VPD_Versus_Leaf_VPD.jpg
    )
    for name in "${quarantined[@]}"; do
      excludes+=("--exclude=./assets/education/infographics/$name")
    done
  fi

  tar --anchored --no-wildcards "${excludes[@]}" -C "$stage" -czf "$archive" .
)

inventory_backups() (
  [[ "$#" -eq 1 ]] || die "inventory requires PUBLIC_ROOT"
  local public_root="${1%/}"
  require_public_root "$public_root"
  local backup_root="$(dirname "$public_root")/.dtf-backups"
  [[ ! -L "$backup_root" ]] || die "refusing to inventory a symlinked backup root"

  local current='' scope path id state size rest total=0
  if [[ -f "$public_root/.dtf-last-backup" && ! -L "$public_root/.dtf-last-backup" ]]; then
    IFS= read -r current < "$public_root/.dtf-last-backup" || true
  fi
  printf 'backup_id\tscope\tallocated_kib\tstate\n'
  if [[ -d "$backup_root" ]]; then
    shopt -s nullglob
    for path in "$backup_root"/*; do
      [[ -d "$path" && ! -L "$path" ]] || continue
      id="${path##*/}"
      [[ "$id" =~ ^[A-Za-z0-9._-]+$ ]] || continue
      scope=unknown
      if [[ -f "$path/scope" && ! -L "$path/scope" ]]; then
        IFS= read -r scope < "$path/scope" || true
        case "$scope" in games|public-suite) ;; *) scope=unknown ;; esac
      fi
      if [[ "$id" == "$current" ]]; then
        state=current-rollback
      elif [[ -f "$path/rolled-back-at" && ! -L "$path/rolled-back-at" ]]; then
        state=rolled-back
      elif [[ "$scope" == unknown ]]; then
        state=unclassified
      else
        state=recorded
      fi
      local usage
      usage="$(du -sk -- "$path")"
      IFS=$'\t' read -r size rest <<< "$usage"
      [[ "$size" =~ ^[0-9]+$ ]] || die "invalid size for backup: $id"
      total=$(( total + size ))
      printf '%s\t%s\t%s\t%s\n' "$id" "$scope" "$size" "$state"
    done
  fi
  printf 'total_allocated_kib=%s\n' "$total"
)

activate() {
  [[ "$#" -eq 4 ]] || die "activate requires PUBLIC_ROOT SOURCE_SHA SCOPE INCOMING_ARCHIVE"
  local public_root="${1%/}"
  local source_sha="$2"
  local scope="$3"
  local incoming="$4"

  require_public_root "$public_root"
  require_scope "$scope"
  [[ "$source_sha" =~ ^[0-9a-f]{40}$ ]] || die "source SHA must be a 40-character lowercase Git SHA"
  [[ "$incoming" == /* ]] || incoming="$HOME/$incoming"
  [[ -s "$incoming" ]] || die "incoming release archive does not exist: $incoming"

  scope_items "$scope"

  local parent stage backup_root backup_id backup manifest
  parent="$(dirname "$public_root")"
  stage="$parent/.dtf-stage-${source_sha}-$$"
  backup_root="$parent/.dtf-backups"
  backup_id="$(date -u +%Y%m%dT%H%M%SZ)-${source_sha:0:12}-${scope}-$$"
  backup="$backup_root/$backup_id"
  manifest="$backup/manifest.tsv"

  # Validate before creating a backup. A rejected or truncated archive must
  # not leave a full extracted staging tree on the hosting filesystem.
  (
    trap 'rm -rf -- "$stage"' EXIT
    mkdir -- "$stage"
    tar -xzf "$incoming" -C "$stage"
    validate_stage "$stage" "$source_sha"
    trap - EXIT
  )
  mkdir -p "$backup"
  backup_metadata "$public_root" "$backup"
  printf '%s\n' "$scope" > "$backup/scope"
  printf '%s\n' "$source_sha" > "$backup/source-sha"
  : > "$manifest"

  local mutated=0
  rollback_partial() {
    local status=$?
    trap - ERR INT TERM
    if [[ "$mutated" == "1" ]]; then
      set +e
      restore_manifest "$public_root" "$backup" "$backup/failed-activation"
      restore_metadata "$public_root" "$backup"
      set -e
    fi
    rm -rf "$stage"
    exit "$status"
  }
  trap rollback_partial ERR INT TERM

  local item had_old
  for item in "${ITEMS[@]}"; do
    [[ -e "$stage/$item" || -L "$stage/$item" ]] || continue
    had_old=0
    if [[ -e "$public_root/$item" || -L "$public_root/$item" ]]; then
      had_old=1
    fi

    printf '%s\t%s\n' "$item" "$had_old" >> "$manifest"
    mutated=1

    if [[ "$had_old" == "1" ]]; then
      mkdir -p "$(dirname "$backup/$item")"
      mv "$public_root/$item" "$backup/$item"
    fi

    mv "$stage/$item" "$public_root/$item"
  done

  printf '%s\n' "$source_sha" > "$public_root/.dtf-deployed-sha"
  printf '%s\n' "$scope" > "$public_root/.dtf-deployed-scope"
  printf '%s\n' "$backup_id" > "$public_root/.dtf-last-backup"

  [[ -s "$public_root/games/index.html" ]] || die "activated game hub is missing"
  [[ -s "$public_root/games/bud-or-bluff/index.html" ]] || die "activated Bud or Bluff route is missing"
  [[ -s "$public_root/games/bud-or-bluff/api-v2.php" ]] || die "activated Bud or Bluff PHP API is missing"
  [[ -s "$public_root/games/protect-the-plants/api.php" ]] || die "activated Burn Buds PHP API is missing"
  grep -Fq '24 playable browser games' "$public_root/games/index.html" || die "activated game hub failed marker validation"

  trap - ERR INT TERM
  rm -rf "$stage"
  rm -f "$incoming"
  echo "backup_id=$backup_id"
}

rollback() {
  [[ "$#" -eq 3 ]] || die "rollback requires PUBLIC_ROOT BACKUP_ID SCOPE"
  local public_root="${1%/}"
  local backup_id="$2"
  local scope="$3"

  require_public_root "$public_root"
  require_scope "$scope"
  [[ "$backup_id" =~ ^[A-Za-z0-9._-]+$ ]] || die "unsafe backup id"

  local parent backup failed
  parent="$(dirname "$public_root")"
  backup="$parent/.dtf-backups/$backup_id"
  [[ -d "$backup" ]] || die "backup does not exist: $backup_id"
  [[ -s "$backup/manifest.tsv" ]] || die "backup manifest is missing"
  [[ -s "$backup/scope" ]] || die "backup scope marker is missing"
  [[ "$(cat "$backup/scope")" == "$scope" ]] || die "rollback scope does not match backup scope"

  # Rollback consumes saved route trees. Reject replay or an older snapshot
  # before moving any live path, and check the entire manifest first.
  [[ ! -e "$backup/rolled-back-at" ]] || die "backup has already been rolled back"
  [[ -f "$public_root/.dtf-last-backup" && ! -L "$public_root/.dtf-last-backup" ]] || die "current rollback marker is missing"
  [[ "$(cat "$public_root/.dtf-last-backup")" == "$backup_id" ]] || die "backup is not the current rollback"
  scope_items "$scope"
  local item had_old extra allowed candidate
  local -A seen=()
  while IFS=
  restore_manifest "$public_root" "$backup" "$failed"
  restore_metadata "$public_root" "$backup"

  [[ -s "$public_root/games/index.html" ]] || die "rollback did not restore the game hub"
  printf '%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$backup/rolled-back-at"
  echo "rolled_back=$backup_id"
}

main() {
  [[ "$#" -ge 1 ]] || die "usage: $0 {package|inventory|activate|rollback} ..."
  local action="$1"
  shift
  case "$action" in
    package) package_release "$@" ;;
    inventory) inventory_backups "$@" ;;
    activate) activate "$@" ;;
    rollback) rollback "$@" ;;
    *) die "unknown action: $action" ;;
  esac
}

main "$@"
\t' read -r item had_old extra; do
    allowed=0
    for candidate in "${ITEMS[@]}"; do
      if [[ "$item" == "$candidate" ]]; then allowed=1; break; fi
    done
    [[ "$allowed" == 1 && "$had_old" =~ ^[01]$ && -z "$extra" ]] || die "invalid rollback manifest row"
    [[ ! ${seen[$item]+present} ]] || die "duplicate rollback manifest item: $item"
    seen[$item]=1
    if [[ "$had_old" == 1 ]]; then
      [[ -e "$backup/$item" || -L "$backup/$item" ]] || die "backup is missing previous item: $item"
    fi
  done < "$backup/manifest.tsv"

  failed="$backup/failed-release-$(date -u +%Y%m%dT%H%M%SZ)"
  restore_manifest "$public_root" "$backup" "$failed"
  restore_metadata "$public_root" "$backup"

  [[ -s "$public_root/games/index.html" ]] || die "rollback did not restore the game hub"
  printf '%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$backup/rolled-back-at"
  echo "rolled_back=$backup_id"
}

main() {
  [[ "$#" -ge 1 ]] || die "usage: $0 {package|inventory|activate|rollback} ..."
  local action="$1"
  shift
  case "$action" in
    package) package_release "$@" ;;
    inventory) inventory_backups "$@" ;;
    activate) activate "$@" ;;
    rollback) rollback "$@" ;;
    *) die "unknown action: $action" ;;
  esac
}

main "$@"
