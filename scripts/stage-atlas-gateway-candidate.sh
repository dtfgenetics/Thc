#!/usr/bin/env bash
# Qualify exact source and read the exact public Atlas paths. No credentials or writes.
set -euo pipefail
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$repo"
out=${1:?a fresh output directory is required}
[[ "${REQUESTED_RELEASE_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || { echo 'Atlas release requires an explicit full SHA.' >&2; exit 1; }
bash scripts/verify-public-suite-release-source.sh
mkdir "$out"
pin=$(python3 scripts/package-atlas-runtime-patch.py "$GITHUB_SHA" "$out/review.zip" --print-tools-pin)
[[ "$pin" =~ ^[0-9a-f]{40}$ ]]
git init -q "$out/tools"
git -C "$out/tools" fetch --depth=1 --no-tags --filter=blob:none https://github.com/dtfgenetics/Tools.git "$pin"
[[ "$(git -C "$out/tools" rev-parse FETCH_HEAD)" == "$pin" ]]
python3 scripts/package-atlas-runtime-patch.py "$GITHUB_SHA" "$out/review.zip" --tools-repo "$out/tools" >"$out/review.json"
read -r review_sha < <(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["archiveSha256"])' "$out/review.json")
python3 scripts/prepare-atlas-wordpress-transaction.py "$GITHUB_SHA" "$out/review.zip" "$review_sha" "$out/transaction" >"$out/transaction.log"
# The underlying hash-checked assembler prints its digest line; preserve a
# separate, single JSON receipt for the production job to compare.
tail -n 1 "$out/transaction.log" >"$out/transaction.json"
status=0
python3 scripts/verify-atlas-runtime-readback.py "$out/review.zip" --archive-sha256 "$review_sha" >"$out/public.json" || status=$?
if (( status != 0 && status != 1 )); then
  echo 'Readback did not produce a trustworthy result; Atlas will not write.' >&2
  exit 1
fi
python3 scripts/atlas-gateway-admit.py "$out/review.json" "$out/transaction.json" "$out/public.json"
