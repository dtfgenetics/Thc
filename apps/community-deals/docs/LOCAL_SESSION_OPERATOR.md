# Local administrative session operator

This is a trusted local POSIX operator workflow, not a login provider. Verify the operator's actual identity and authorized roles before issuing credentials. Never expose this command through HTTP. Use absolute filenames in a service-owned mode-0700 directory outside Git, web roots and CI artifacts.

From the app directory:

```sh
node scripts/session-operator.mjs issue "$SESSION_DB" "$PRIVATE_CREDENTIAL_FILE" < "$PRIVATE_GRANTS_FILE"
node scripts/session-operator.mjs revoke "$SESSION_DB" "$SESSION_ID"
```

The grant JSON contains actorId, roles, optional sourceIds and optional ttlMs (bounded to eight hours). Collector grants must be restricted to explicitly authorized sources. The command writes the raw token only to a new mode-0600 file; stdout contains session ID and expiration, not the token. Deliver the token securely to the intended operator and remove the temporary credential file when no longer required. Never put it in logs, emails, URLs, Git or public releases. Revocation invalidates subsequent requests. A process crash during issuance may leave a partially created private file or an active session; inspect and revoke affected sessions before retrying. Production identity integration, protected hosting and browser QA remain separate requirements.

The composition tests exercise the real request handler, session database and offer database together using fictional gardening equipment records. They verify role separation, source scope, revocation, expiry, private file permissions and the absence of an administrative publication endpoint. No network service is launched.
