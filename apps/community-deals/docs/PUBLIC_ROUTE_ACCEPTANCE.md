# Public route acceptance

After an approved production deployment of an exact reviewed revision, run:

```sh
node apps/community-deals/scripts/verify-public-release.mjs
```

Run from a checkout of that exact release. The verifier requests https://dtfseeds.com/deals/ and its four companion assets, with ordinary and cache-busted URLs. It checks HTTP 200, expected content type, exact bytes and SHA-256, and rejects fallback pages, redirects, unsafe snapshots, stale responses and unexpected sizes. A mismatch is a failed release check, not proof of a server fault: CDN rewriting, caching, MIME configuration, or wrong source revision must be investigated. The tool does not change production. It does not test browser rendering, accessibility, membership login, or checkout behavior. Perform those separate checks before declaring the launch qualified. Synthetic regression fixtures are not real promotions.
