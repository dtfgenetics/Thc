# DTFSeeds database storage triage

Use this when Hostinger reports the MySQL size limit. Do not substitute the Git checkout, deployment archive, or site disk usage for the enforced database measurement.

1. In hPanel record the affected site's database size, limit, write status, and timestamp. In phpMyAdmin select that database, then run [the metadata-only inventory](wordpress-database-storage-inventory.sql). Share only the table-size summary with authorized maintainers, not database exports, credentials, or option values.
2. Investigate the largest tables first. Identify the owning plugin or application before recommending any changes. For scheduled-job or other operational logs, verify log retention and preservation requirements. For options, distinguish expired transients from configuration. For posts, measure revisions separately from published pages. Do not assume a table or a row is unused by its name.
3. Verify a recent restorable backup, test the supported, bounded cleanup in staging, and retain enabled jobs, current editorial history, approved visuals, published lessons, checkout hold, learner and certification data, and GrowLens records. Use application-supported deletion instead of dropping tables. Do not run a table rebuild on a capped production database without confirming disk headroom and operational impact.
4. Compare before/after hPanel measurements and verify ordinary authorized writes, public learning/search, and the affected app's workflow. phpMyAdmin estimates are not the host's enforced disk size. Do not sum reported free space across tables: it can represent shared tablespace and is not guaranteed recoverable.

Hostinger reference: [Database size reached](https://www.hostinger.com/support/5534251-what-to-do-if-the-database-size-limit-has-been-reached-in-hostinger/).
