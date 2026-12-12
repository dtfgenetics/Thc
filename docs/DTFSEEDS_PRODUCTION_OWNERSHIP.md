# DTFSeeds Production Ownership

Updated: 2026-09-15

This document defines the single-writer rule for public DTFSeeds routes. A route must have one authoritative production writer. Generic publishers may link to a route they do not own, but must not replace its content.

## Route ownership

| Public surface | Authoritative writer/source | Notes |
|---|---|---|
| `/` / Home | Learning Experience V3 with reusable final Home visual handoff | The broad canonical WordPress lane preserves the stored Home content and may verify it read-only; Learning V3 owns automatic Home publication. |
| `/learn/` | Learning Experience V3 | Sole automatic Learn-root writer. Education publishers may publish child libraries but must never append, replace, or otherwise mutate the Learn root. |
| `/courses/` | Certification Catalog V4 (`scripts/publish-wordpress-certification-catalog-v4.mjs`) | Sole production writer for the public course/certification catalog. It renders the complete two-certificate/eight-professional-credential roadmap, exposes only academically available courses, and must never mark an unfinished credential issuance-available. Legacy Catalog V3 is superseded and must not be used as a production writer. |
| `/learn/learning-hub/` and program/course descendants | Learning Hub course publishers | Course trees, lessons, workbooks, practicals, and course learning assessments are owned by their course release workflows. Course 1 is published by `.github/workflows/wordpress-learning-hub-course1-production.yml`; the independent `/learn/` root remains owned by Learning Experience V3. |
| `/learn/academy/` | Legacy compatibility route only | Retained temporarily through the Dtf420 migration overlay for inbound compatibility. It is not a current authoring surface, is not linked as the canonical course entry point, and must not have an active WordPress publisher. Canonical replacements are `/courses/` and `/learn/learning-hub/`. |
| `/community/` | Canonical WordPress publisher | Editorial/community root. |
| `/shop/` | Canonical WordPress commerce-presentation publisher | Storefront presentation only; transaction data remains protected. |
| `/gallery/` | Dedicated approved Gallery Visual V3 publisher (`scripts/finalize-wordpress-gallery-visual-v3.mjs`) | The ownership-preserving WordPress wrapper delegates Gallery; generic reconciliation preserves its content. Manual Gallery verification is read-only and uses the same approved-visual markers. The older static editorial layout is not a production writer. |
| `/about/` | Canonical WordPress publisher | Editorial root. |
| `/contact/` | Canonical WordPress publisher | Editorial root. |
| `/journal/` | Canonical WordPress publisher | Dated release/change record that links to durable genetics, education, diagnostic, game, and community sources. |
| `/seeds/` and `/seeds/*` | Dedicated genetics library publisher | Sole writer for genetics library and line pages. Generic WordPress and commerce-visual scripts must not rewrite these routes. |
| `/learn/plant-health/`, `/learn/cultivation-science/`, `/learn/symptoms/`, `/learn/tools/`, `/learn/sources/` | Dtf420 migration static overlay (public) + THC education expansion publisher (WordPress backing records) | Public child pages remain served by the reviewed migration overlay for now. The expansion publisher may maintain safe WordPress backing records and verify public content, but must not become a competing public route writer. |
| `/learn/search/` | WordPress THC Learning Search publisher + MU-plugin runtime | Full WordPress-owned search page, indexes, and search runtime. Dtf420 must not stage or shadow this route. |
| `/learn/encyclopedia/` and lesson routes | Dedicated encyclopedia publisher | Publication is controlled by the current production-batch manifest and fresh-visitor verification. |
| `/learn/infographics/` and infographic/topic routes | Dedicated infographic/education publisher | Only quality-gated finished infographic media belongs on infographic surfaces. |
| `/games/` | Static public application suite hub | Hub is not owned by WordPress page reconciliation. It links to canonical game runtimes. |
| `/games/*` game/application routes | Each game's canonical repository/runtime | Full-stack games must be changed in their canonical source and deployed through their runtime. The shared V5 DTFSeeds header is a cross-runtime contract and must remain present on every public game surface. |
| WooCommerce product transaction fields | Protected WooCommerce system/workflows | Price, sale price, stock, SKU, slug, product images, shipping, tax, and order-sensitive data are not owned by editorial publishers. |

## Single-writer enforcement completed

The following production conflicts have been removed from `main`:

- `scripts/apply-wordpress-public-content-rest.mjs` no longer includes `seeds` in the generic WordPress page set.
- `scripts/rebuild-wordpress-commerce-visuals.mjs` no longer fetches or writes `/seeds/`.
- `.github/workflows/wordpress-canonical-production.yml` no longer verifies the obsolete hard-coded Seeds presentation and explicitly delegates genetics verification to the dedicated genetics publisher.
- The canonical WordPress production workflow uses an ownership-preserving wrapper so it cannot replace Home or Learn content while reconciling the rest of the editorial surface.
- `scripts/update-wordpress-learn-expansion-v1.mjs` is a read-only convergence check; it cannot mutate `/learn/`.
- `scripts/run-learning-v3-connected-production.sh` publishes the connected Learning V4 map and the expanded THC reference links as part of the same Learning V3 owner transaction.
- The Course 1 production workflow does not claim ownership of `/learn/`; it verifies and publishes only the Learning Hub hierarchy below it.
- Certification Catalog V4 is the sole `/courses/` writer. The Course 1 production workflow republishes that same V4 catalog after course/navigation updates so a Course 1 release cannot revert the catalog.
- Academy V2's standalone WordPress publisher/workflow has been retired from active production. Its old `/learn/academy/` route remains compatibility-only inside the migration overlay until redirect/cutover work is completed.
- `/learn/search/` is now explicitly WordPress-owned and removed from the Dtf420 overlay. The generic Learning Centers publisher is also prevented from rewriting overlay-owned Academy, Glossary, SOP, and Plant Health routes.
- The V5 header workflow self-heals after major WordPress publishers and audits discovered public routes without taking content ownership away from those route owners.

Relevant historical commits:

- `47435777b4d82b057adad2008468ed24e3c6315e` — reserve Seeds routes for genetics publisher.
- `6a842e6ccd99e8f773302639277f88bfafc0da91` — stop commerce visuals from rewriting genetics routes.
- `4be8371f501f92ba0eae7352d631b13cf9a0d8d7` — make genetics publisher the sole Seeds-route owner in canonical production.
- `71a145ff27ad89cf912adbe3c13e6315747b2bd1` — make Learning Experience V3 the serialized Learn owner.
- `c271379c171ec2a8d40903b2338d520c1d08c63f` — prevent Course 1 releases from reverting `/courses/` to Catalog V3.
- `0072eedd1601804422fc4e6aecb1822a89ad6990` — make Course 1 public assessment counts derive from canonical release data.

Together these rules keep each public route on one authoritative production path while allowing the shared navigation, responsive shell, and release verification contracts to span the whole DTFSeeds ecosystem.

## Release rule

A production item is considered **LIVE VERIFIED** only after all applicable gates pass:

1. Source/content validation.
2. Asset and route validation.
3. Protected publisher success.
4. Fresh anonymous visitor verification.
5. Release-ledger update.

A successful source commit alone is not proof that public production is current.
