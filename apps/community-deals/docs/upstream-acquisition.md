# Upstream acquisition gates

No third-party code is incorporated in the foundation. All candidates are unapproved until reviewed at an exact revision.

| Candidate | Scope to evaluate | Decision |
| --- | --- | --- |
| https://github.com/luobinger/PerkRadar | refresh, scheduling, source adapters | Compare modules; do not fork wholesale |
| https://github.com/apify/crawlee | approved-source collection | Prefer package adoption if license, versions, and security pass |
| https://github.com/cheeriojs/cheerio | HTML parsing | Evaluate fixture accuracy |
| https://github.com/ajv-validator/ajv | schema validation | Evaluate |
| https://github.com/drizzle-team/drizzle-orm | private storage migrations | Evaluate |
| https://github.com/lucaong/minisearch | public search | Defer until UI |
| https://github.com/dgtlmoon/changedetection.io | change monitoring | Optional separate service |
| https://github.com/andrewschultzw/price-tracker | pricing history patterns | Verify implementation and license |

For every adopted dependency or copied file, record upstream URL, exact release/commit, SPDX license and notice requirements, modified paths, dependency scan, test results and rollback. Prefer small packages or independent implementations over overlapping full applications. Verify redistribution permissions independently of software licenses. No unauthorized collection, no coupon guessing, no secrets in Git.

First integration target: authorized merchant-provided JSON/CSV/XML feeds, with offline fixtures, not live crawling. All sources start disabled. Importers cannot supply approvals or authorize exclusive codes.
