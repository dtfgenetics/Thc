#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "Public Suite release source: $*" >&2
  exit 1
}

[[ "${GITHUB_EVENT_NAME:-}" == workflow_dispatch && "${GITHUB_REF:-}" == refs/heads/main ]] \
  || fail 'only a deliberate dispatch on main can publish'
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || fail 'dispatch SHA is invalid'
[[ "${REQUESTED_RELEASE_SHA:-$GITHUB_SHA}" == "$GITHUB_SHA" ]] \
  || fail 'admitted commit differs from the dispatch commit'
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || fail 'checkout differs from the dispatch commit'

latest="$(git ls-remote --exit-code origin refs/heads/main)" || fail 'could not verify current main'
[[ "$latest" == "$GITHUB_SHA"$'\t'refs/heads/main ]] \
  || fail "main advanced past $GITHUB_SHA; release refused before WordPress writes"
