# Encyclopedia external reference review batch

The 18 Wikimedia rasters are stored beneath `assets/<lesson-id>/<figure-id>.webp`. See `placement-index.json` for source URLs, exact hashes, licensing, dimensions, captions, alt text and lesson paragraph anchors. All assets were acquired and decoded in [run 47884604990](https://github.com/dtfgenetics/Thc/actions/runs/47884604990). The Git tree for the binary directory is unchanged from the initial placement commit 10779e317d9828468de616d5b4464d775894ae13.

## Review and publication

- Verify the exact asset and source attribution; inspect the full image, its caption, species, scale bar, labels, and mobile legibility.
- Record a real independent review decision in `independent-review.json` for each exact SHA-256. Pending entries remain held. No reviewer identity or decision is prefilled.
- For independently approved and publication-authorized assets only, run `node scripts/promote-encyclopedia-external-references.mjs` and commit the resulting canonical assets.
- Run `node scripts/test-encyclopedia-external-references.mjs`. The canonical publisher inserts eligible figures after their assigned core-science paragraph and retains credit, source, license and modification disclosures.
- Use the existing serialized production release process; verify the rendered lesson and image URLs. Do not bulk republish to force image changes.

The one-time write-enabled placement workflow was retired after successful asset persistence. Its history remains available in Git. The acquisition and review scripts are retained. This batch is not yet authorized for live publication.

## Browser review gallery

Run `node scripts/build-encyclopedia-external-reference-gallery.mjs` from the repository root, then open `content/encyclopedia/review/open-references/gallery.html` locally. The CI workflow packages the gallery with the real image files and ledgers for offline inspection. The generator validates every image's SHA-256 and paragraph anchor. It never creates reviewer approval or performs WordPress writes.

## Live reference verification

`node scripts/audit-encyclopedia-external-references-live.mjs` is a read-only, offline release plan. After approved canonical assets and their lesson pages are deployed, run it with `--live` from the exact release checkout. The audit checks canonical lesson identity, a single figure marker, image URL, alt text, source/credit/license, and live WebP SHA-256. With no approved assets it reports held, not a live success. No WordPress writes or automatic retries are made.
