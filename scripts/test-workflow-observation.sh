#!/usr/bin/env bash
# Black-box tests: execute the real dispatcher with fake read-only GitHub responses.
set -euo pipefail
helper="$(cd "$(dirname "$0")" && pwd)/run-workflow-and-wait.sh"
fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/bin"
cat > "$fixture/bin/sleep" <<'SH'
#!/usr/bin/env bash
exit 0
SH
cat > "$fixture/bin/gh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$CASE_DIR/calls"
count() {
  local file="$CASE_DIR/$1" n=0
  [[ ! -f "$file" ]] || n="$(cat "$file")"
  n=$((n + 1))
  printf '%s' "$n" > "$file"
  printf '%s' "$n"
}
if [[ "$1 $2" == 'workflow run' ]]; then
  count dispatches >/dev/null
  echo 'https://github.com/fixture/repo/actions/runs/123'
elif [[ "$1 $2" == 'run list' ]]; then
  if [[ "$SCENARIO" == replacement && "$*" != *'--event workflow_dispatch'* ]]; then
    echo '[{"databaseId":456,"createdAt":"2026-12-04T00:00:00Z","headSha":"fixture-sha","status":"in_progress","conclusion":null}]'
  else
    echo '[]'
  fi
elif [[ "$1 $2" == 'run watch' ]]; then
  n="$(count watches)"
  if [[ "$SCENARIO" == immediate || "$SCENARIO" == delayed && "$n" -gt 1 || "$SCENARIO" == replacement && "$3" == 456 ]]; then exit 0; fi
  echo 'failed to get run: HTTP 404: Not Found' >&2
  exit 1
elif [[ "$1 $2" == 'run view' ]]; then
  [[ "$*" != *'--log-failed'* ]] || exit 0
  n="$(count reads)"
  case "$SCENARIO" in
    delayed)
      if [[ "$n" -eq 1 ]]; then echo 'HTTP 404: Not Found' >&2; exit 1; fi
      echo '{"status":"in_progress","conclusion":null,"jobs":[]}' ;;
    completed) echo '{"status":"completed","conclusion":"success","jobs":[{"steps":[{"name":"Publish","conclusion":"success"}]}]}' ;;
    failure) echo '{"status":"completed","conclusion":"failure","jobs":[{"steps":[{"name":"Publish","conclusion":"failure"}]}]}' ;;
    advisory) echo '{"status":"completed","conclusion":"failure","jobs":[{"steps":[{"name":"Publish","conclusion":"success"},{"name":"Report ledger","conclusion":"failure"}]}]}' ;;
    denied) echo 'HTTP 403: Forbidden' >&2; exit 1 ;;
    unavailable) echo 'HTTP 404: Not Found' >&2; exit 1 ;;
    network)
      if [[ "$n" -lt 3 ]]; then echo 'TLS handshake timeout' >&2; exit 1; fi
      echo '{"status":"completed","conclusion":"success","jobs":[]}' ;;
    invalid) echo '{"status":"completed"}' ;;
    incomplete) echo '{"status":"in_progress","conclusion":null,"jobs":[]}' ;;
    cancelled|replacement) echo '{"status":"completed","conclusion":"cancelled","jobs":[]}' ;;
    *) echo "Unexpected fixture scenario $SCENARIO" >&2; exit 9 ;;
  esac
else
  echo "Unexpected gh command: $*" >&2
  exit 9
fi
SH
chmod +x "$fixture/bin/"*
for scenario in immediate delayed completed failure advisory denied unavailable network invalid incomplete cancelled replacement; do
  case_dir="$fixture/$scenario"
  mkdir -p "$case_dir"
  set +e
  PATH="$fixture/bin:$PATH" CASE_DIR="$case_dir" SCENARIO="$scenario" EXPECTED_SOURCE_SHA=fixture-sha \
    bash "$helper" fixture.yml >"$case_dir/output" 2>&1
  status=$?
  set -e
  case "$scenario" in
    immediate|delayed|completed|advisory|network|replacement) expected=0 ;;
    cancelled) expected=75 ;;
    *) expected=nonzero ;;
  esac
  if [[ "$expected" == nonzero ]]; then
    [[ "$status" -ne 0 ]] || { cat "$case_dir/output"; echo "$scenario incorrectly succeeded"; exit 1; }
  else
    [[ "$status" -eq "$expected" ]] || { cat "$case_dir/output"; echo "$scenario exited $status, expected $expected"; exit 1; }
  fi
  [[ "$(cat "$case_dir/dispatches")" -eq 1 ]] || { echo "$scenario replayed a dispatch"; exit 1; }
  ! grep -qE '^workflow (run|rerun).*--(force|retry)' "$case_dir/calls"
  case "$scenario" in
    delayed) [[ "$(cat "$case_dir/watches")" -eq 2 && "$(cat "$case_dir/reads")" -eq 2 ]] ;;
    denied|invalid) [[ "$(cat "$case_dir/reads")" -eq 1 ]] ;;
    unavailable) [[ "$(cat "$case_dir/reads")" -eq 6 ]] ;;
    incomplete) [[ "$(cat "$case_dir/watches")" -eq 3 ]] ;;
    replacement) grep -q '^run watch 456 --exit-status$' "$case_dir/calls" ;;
  esac
  echo "PASS: $scenario (dispatch count 1)"
done
