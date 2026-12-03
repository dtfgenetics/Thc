#!/usr/bin/env bash
# Only intended for the protected, main-branch Hostinger inventory workflow.
set -Eeuo pipefail
umask 077

[[ $# -eq 3 ]] || { echo 'Expected query, public recipient, and encrypted report paths.' >&2; exit 2; }
query=$1
recipient=$2
out=$3
: "${HOSTINGER_SSH_HOST:?Missing production SSH host}"
: "${HOSTINGER_SSH_USER:?Missing production SSH user}"
: "${HOSTINGER_SSH_PRIVATE_KEY:?Missing production SSH key}"
: "${HOSTINGER_SSH_KNOWN_HOSTS:?Missing pinned production host key}"
: "${HOSTINGER_PUBLIC_ROOT:?Missing production WordPress path}"
port=${HOSTINGER_SSH_PORT:-65002}
[[ $HOSTINGER_SSH_HOST =~ ^[[:alnum:]][[:alnum:].-]*$ &&
   $HOSTINGER_SSH_USER =~ ^[[:alnum:]_][[:alnum:]_.-]*$ &&
   $HOSTINGER_PUBLIC_ROOT =~ ^(/[[:alnum:]_.-]+)+/public_html$ &&
   $HOSTINGER_PUBLIC_ROOT != *'/../'* &&
   $port =~ ^[0-9]{1,5}$ ]] || { echo 'Invalid production SSH configuration.' >&2; exit 2; }
(( 10#$port >= 1 && 10#$port <= 65535 )) || { echo 'Invalid SSH port.' >&2; exit 2; }
[[ -r "$query" && -r "$recipient" ]] || { echo 'Inventory query or public certificate is missing.' >&2; exit 2; }
openssl x509 -in "$recipient" -checkend 0 -noout >/dev/null 2>&1 || { echo 'Audit encryption certificate is expired or invalid.' >&2; exit 2; }

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
printf '%s\n' "$HOSTINGER_SSH_PRIVATE_KEY" >"$work/key"
printf '%s\n' "$HOSTINGER_SSH_KNOWN_HOSTS" >"$work/known_hosts"
# ROOT is validated above; the fixed SELECT is passed via standard input.
printf -v command "wp --path='%s' db query --batch --skip-column-names" "$HOSTINGER_PUBLIC_ROOT"
if ! ssh -i "$work/key" -p "$port" -o BatchMode=yes -o IdentitiesOnly=yes \
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$work/known_hosts" \
    -o ConnectTimeout=15 "$HOSTINGER_SSH_USER@$HOSTINGER_SSH_HOST" "$command" \
    <"$query" >"$work/report.tsv" 2>"$work/ssh.stderr"; then
  echo 'The read-only Hostinger connection or WP-CLI query failed. No diagnostic output was published.' >&2
  exit 1
fi
# Require nonempty eight-column metadata with numeric sizes. Never print row contents.
awk -F '\t' 'NF!=8 || $4 !~ /^[0-9]+([.][0-9]+)?$/ || $5 !~ /^[0-9]+([.][0-9]+)?$/ || $6 !~ /^[0-9]+([.][0-9]+)?$/ || $7 !~ /^[0-9]+([.][0-9]+)?$/ { bad=1 } END { exit (bad || NR==0) }' "$work/report.tsv" \
  || { echo 'Hostinger did not return a valid table inventory.' >&2; exit 1; }
openssl cms -encrypt -binary -aes-256-gcm -outform DER \
  -in "$work/report.tsv" -out "$work/report.cms" -recip "$recipient"
install -m 600 "$work/report.cms" "$out"
echo 'Read-only database inventory completed. Only encrypted output was saved.'
