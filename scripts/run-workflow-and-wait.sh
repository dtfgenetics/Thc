#!/usr/bin/env bash
set -euo pipefail

workflow="${1:?workflow file/name required}"
shift || true
mode="dispatch"
if [[ "${1:-}" == "--join-existing" ]]; then
  mode="join-existing"
  shift
elif [[ "${1:-}" == "--join-only" ]]; then
  mode="join-only"
  shift
fi

expected_sha="${EXPECTED_SOURCE_SHA:-${GITHUB_SHA:-}}"
started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
queue_replaced_exit=75

find_same_source_run() {
  gh run list --workflow "$workflow" --branch main --limit 30 \
    --json databaseId,createdAt,headSha,status,conclusion,event,displayTitle \
    | jq -r --arg sha "$expected_sha" '
        [ .[]
          | select(
              ($sha == "")
              or (.headSha == $sha)
              or (((.displayTitle // "") | contains($sha)))
            )
        ]
        | sort_by(.createdAt)
        | last
        | .databaseId // empty
      '
}

list_dispatch_runs() {
  gh run list --workflow "$workflow" --branch main --event workflow_dispatch --limit 30 \
    --json databaseId,createdAt,headSha,status,conclusion,displayTitle
}

find_new_dispatch_run() {
  local runs_json="$1"
  local before_ids_json="$2"
  jq -r --arg started "$started" --argjson before "$before_ids_json" '
    [ .[]
      | select(.createdAt >= $started)
      | select(.databaseId as $id | ($before | index($id)) == null)
    ]
    | sort_by(.createdAt)
    | first
    | .databaseId // empty
  ' <<<"$runs_json"
}

run_id=""
if [[ "$mode" == "join-existing" ]]; then
  run_id="$(find_same_source_run)"
  if [[ -n "$run_id" ]]; then
    echo "Joining existing $workflow run $run_id for source $expected_sha"
  fi
fi

if [[ "$mode" == "join-only" ]]; then
  for attempt in $(seq 1 60); do
    run_id="$(find_same_source_run)"
    [[ -n "$run_id" ]] && break
    sleep 2
  done
  if [[ -z "$run_id" ]]; then
    echo "No same-source run appeared for required workflow $workflow at $expected_sha" >&2
    exit 2
  fi
  echo "Joining required downstream $workflow run $run_id for source $expected_sha"
elif [[ -z "$run_id" ]]; then
  # workflow_dispatch runs report the SHA of the ref used to dispatch them
  # (main here), not a release_sha input carried by the child workflow. Snapshot
  # the queue before dispatch so a pinned release can track the run it actually
  # created even when main advances before the child starts.
  before_dispatch_ids="$(list_dispatch_runs | jq '[.[].databaseId]')"
  echo "Dispatching $workflow from main at $started for source $expected_sha"
  dispatch_output="$(gh workflow run "$workflow" --ref main "$@" 2>&1)"
  [[ -n "$dispatch_output" ]] && printf '%s\n' "$dispatch_output"

  # Newer gh versions return the created run URL. Prefer that exact ID when it
  # is available; otherwise fall back to the pre-dispatch snapshot difference.
  run_id="$(sed -nE 's#.*\/actions\/runs\/([0-9]+).*#\1#p' <<<"$dispatch_output" | tail -n 1)"

  if [[ -z "$run_id" ]]; then
    for attempt in $(seq 1 30); do
      runs="$(list_dispatch_runs)"
      run_id="$(find_new_dispatch_run "$runs" "$before_dispatch_ids")"
      [[ -n "$run_id" ]] && break
      sleep 2
    done
  fi

  if [[ -z "$run_id" ]]; then
    echo "Could not identify the newly dispatched run for $workflow after $started" >&2
    exit 2
  fi
fi

# Retry observations of an already-created run, never workflow dispatch or writes.
# GitHub can return a run URL before run view/watch can read that run.
read_run_metadata() {
  local id="$1" metadata error_file status
  error_file="$(mktemp)"
  for attempt in $(seq 1 6); do
    if metadata="$(gh run view "$id" --json status,conclusion,jobs 2>"$error_file")"; then
      rm -f "$error_file"
      if ! jq -e '(.status == "queued" or .status == "in_progress" or .status == "waiting" or .status == "pending" or .status == "requested" or .status == "completed") and (.jobs | type == "array")' >/dev/null <<<"$metadata"; then
        echo "Invalid observation for child run $id; refusing to infer completion." >&2
        return 2
      fi
      printf '%s\n' "$metadata"
      return 0
    else
      status=$?
    fi
    # A fresh known run may briefly be 404. Access/policy failures fail immediately.
    if ! grep -Eqi 'HTTP (404|429|5[0-9]{2})|connection (reset|refused)|[Tt]imed? out|timeout|TLS handshake|unexpected EOF' "$error_file" || [[ "$attempt" -eq 6 ]]; then
      cat "$error_file" >&2
      rm -f "$error_file"
      echo "Could not observe child run $id; no workflow was redispatched." >&2
      return "$status"
    fi
    echo "Child run $id observation unavailable (attempt $attempt/6); retrying the same run." >&2
    sleep 2
  done
}

run_meta=""
watch_child_run() {
  local status
  run_meta=""
  for observation_attempt in $(seq 1 3); do
    if gh run watch "$run_id" --exit-status; then
      return 0
    else
      status=$?
    fi
    if ! run_meta="$(read_run_metadata "$run_id")"; then
      return 2
    fi
    if [[ "$(jq -r '.status' <<<"$run_meta")" == "completed" ]]; then
      [[ "$(jq -r '.conclusion // empty' <<<"$run_meta")" == "success" ]] && return 0
      return "$status"
    fi
    echo "Child run $run_id is not completed; retrying its watcher ($observation_attempt/3), without dispatch." >&2
    sleep 2
  done
  echo "Child run $run_id remains incomplete after bounded observation recovery." >&2
  return 2
}

echo "Child workflow run: $run_id"
set +e
watch_child_run
watch_status=$?
set -e

if [[ "$watch_status" -eq 0 ]]; then
  echo "$run_id"
  exit 0
fi

# GitHub concurrency can cancel a queued workflow before any job is created.
# A same-source replacement is authoritative when one exists. If no such run
# exists, return a dedicated retryable status so the owning gateway can enqueue
# an exact-source recovery instead of either masking the loss or treating it as
# an application failure.
if [[ -z "$run_meta" || "$(jq -r '.status' <<<"$run_meta")" != "completed" ]]; then
  echo "No completed child-run observation; publication status remains unknown." >&2
  exit 2
fi
run_conclusion="$(jq -r '.conclusion // empty' <<<"$run_meta")"
run_job_count="$(jq '.jobs | length' <<<"$run_meta")"
if [[ "$run_conclusion" == "cancelled" && "$run_job_count" -eq 0 ]]; then
  superseding_id=""
  for attempt in $(seq 1 15); do
    candidate_id="$(find_same_source_run)"
    if [[ -n "$candidate_id" && "$candidate_id" != "$run_id" ]]; then
      superseding_id="$candidate_id"
      break
    fi
    sleep 2
  done
  if [[ -n "$superseding_id" ]]; then
    echo "Child run $run_id was cancelled before jobs started; following superseding same-source run $superseding_id."
    run_id="$superseding_id"
    set +e
    watch_child_run
    watch_status=$?
    set -e
    if [[ "$watch_status" -eq 0 ]]; then
      echo "$run_id"
      exit 0
    fi
    if [[ -z "$run_meta" || "$(jq -r '.status' <<<"$run_meta")" != "completed" ]]; then
      echo "Replacement child-run completion is unknown; refusing to infer success." >&2
      exit 2
    fi
    run_conclusion="$(jq -r '.conclusion // empty' <<<"$run_meta")"
    run_job_count="$(jq '.jobs | length' <<<"$run_meta")"
  fi

  if [[ "$run_conclusion" == "cancelled" && "$run_job_count" -eq 0 ]]; then
    echo "Child workflow $workflow was replaced by the GitHub concurrency queue before jobs started; exact-source recovery is required." >&2
    exit "$queue_replaced_exit"
  fi
fi

# Reporting/ledger outages must never veto a successful publication. Any other
# failed, cancelled, timed-out, stale, or startup-failed step is authoritative.
details="$run_meta"
critical_failures="$(jq '[
  .jobs[].steps[]?
  | select(.conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out" or .conclusion == "action_required" or .conclusion == "startup_failure" or .conclusion == "stale")
  | select((.name | ascii_downcase | test("report|comment|summary|ledger|notification")) | not)
] | length' <<<"$details")"
report_failures="$(jq '[
  .jobs[].steps[]?
  | select(.conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out" or .conclusion == "action_required" or .conclusion == "startup_failure" or .conclusion == "stale")
  | select(.name | ascii_downcase | test("report|comment|summary|ledger|notification"))
] | length' <<<"$details")"

if [[ "$critical_failures" -eq 0 && "$report_failures" -gt 0 ]]; then
  echo "Child workflow failed only in advisory reporting; publication result will be decided by gateway live verification."
  echo "$run_id"
  exit 0
fi

echo "Child workflow $workflow had $critical_failures critical failed/cancelled step(s); refusing to mask the failure." >&2
gh run view "$run_id" --log-failed || true
exit 1
