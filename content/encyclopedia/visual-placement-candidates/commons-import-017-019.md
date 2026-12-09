# Commons reference staging

Run Node 20+ from repository root:

```sh
node scripts/import-encyclopedia-commons-references.mjs --self-test
node scripts/import-encyclopedia-commons-references.mjs
```

The importer covers 18 Commons candidates across lessons 017–068. It stores original JPEG/PNG rasters and Commons-rendered PNGs of SVG diagrams; no untrusted SVG is rendered locally. It checks exact file identity and license, download-host allowlist, metadata bounds, raster signatures and PNG dimensions. It records attribution, license, modification disclosure and SHA-256. Failures are isolated by item and reported in the manifest; a partial batch exits nonzero. Raster signatures do not replace full decoding or scientific review. The workflow produces review artifacts only; no production writes or automatic approvals. Five journal figures still need separate acquisition and rights review.

The 2026-12-07 root/vascular batch adds five manually inspected source images and records exact original URLs. The importer still requires a live file identity and license match, and reports per-item API/HTTP/network errors in runner logs. The first hosted acquisition attempt retrieved 0/13 files; a successful subsequent acquisition is required before any asset is marked uploaded.

Third hosted run: 29 fixture assertions passed; all 18 acquisitions were blocked by the returned media URL origin validator. The next revision derives HTTPS paths from exact API-verified Commons file titles according to the official filename MD5 storage rule (https://commons.wikimedia.org/wiki/Commons:FAQ/en); returned URL fields are not used as network destinations. The SHA-256 and full raster decode checks remain mandatory. The MD5 is a directory locator, not an integrity hash. SVG sources use a Wikimedia-generated PNG rendition; no source SVG is executed. Network integration remains unverified until this revision's runner completes.
