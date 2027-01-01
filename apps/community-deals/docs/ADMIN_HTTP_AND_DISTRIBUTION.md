# Private administrative transport and public distribution

This milestone introduces a transport-neutral Fetch Request/Response handler at POST /api/community-deals/admin/v1/command, and a private browser operator prototype under src/admin/browser. No public route, listening socket, service deployment or identity provider has been configured.

## Administration

The host must supply a canonical HTTPS origin, openAdministrativeService, and a trusted request limiter. The clientKey passed to the handler must be derived by the trusted host (not arbitrary forwarded headers). The local rate limiter is bounded, single-process and not a replacement for gateway-wide throttling. Configure request timeouts, TLS and connection limits at the host. The handler requires an exact Origin, an explicit bearer token, JSON content type and a bounded 128 KiB decoded body. No cookie authentication, CORS, arbitrary command names, publisher commands or raw internal errors. Responses are no-store.

The browser prototype holds a provisioned token only in memory; it does not issue credentials, implement login or authenticate the operator by itself. It clears private state on disconnect and pagehide, and uses textContent for display. It provides a searchable review queue and JSON-backed commands for merchants, sources, imports, evidence, review, exclusive authorization and audit. The private dashboard files must never be copied into the public static release directory. Serve only from an independently access-controlled admin origin, with response CSP including frame-ancestors 'none'. Do not log bearer headers or request bodies. Identity integration, account status checks, accessibility/browser end-to-end tests, shared throttling, monitoring and production qualification are outstanding.

## Publication restriction

Merchant authorization of an exclusive promotion is not authorization for unrestricted disclosure. Until a separately authenticated community member delivery system is implemented, all exclusive offers remain private. The staging command's intermediate body can contain restricted offers and must NOT be treated as a public artifact, logged or committed. Both canonical repository snapshot preparation and release bundle packaging project only public offers; the repository validator rejects any exclusive offer in public JSON, even if otherwise valid. The initial checked-in dataset remains empty.

A merchant offer categorized as public must actually be authorized for unrestricted distribution, including its terms and code; the reviewer remains responsible for verifying this. Never relabel a restricted offer as public to bypass the guard. The new createMemberOffersService implements the private read boundary: it requires a trusted membership resolver, rechecks current authorization and validity against private storage, and returns only classified exclusive offers. It is not an HTTP route or a membership provider. The eventual host must prohibit caching and static export and connect the actual authenticated membership resolver. No member credentials, live merchant offers, raw emails or private data are committed.

## Test and release

Run npm --prefix apps/community-deals test. Dedicated CI also checks public mirror parity and snapshot rollback protection. Do not merge or deploy until exact-head CI and independent review are complete and the existing release gateway is qualified.
