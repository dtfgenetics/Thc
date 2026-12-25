# Plant Atlas scientific integrity contract

Status: proposed repository policy; independent scientific review remains required.

## Publication rules
- Distinguish source-reported measurements, individual specimens, aggregate statistics, qualitative claims, and illustrative reconstructions.
- Preserve source identifiers, precise citation locators, methods, units, biological context, and uncertainty. Unknown values stay unknown.
- A valid schema or successful software test does not establish scientific accuracy.
- Do not infer a biological system from a record kind, substring, or keyword. System attribution must be explicit and curated. Keyword lists support discovery only. A versioned Atlas-side overlay may also provide explicit mappings: match a claim hash, source ID and citation locator, or a dataset ID, record ID, source ID and kind. Each mapping must include a relevance rationale. This preserves upstream claim identity and publication hashes without asserting independent review.
- For reviewed claims, use explicit scope.atlasSystemIds or scope.systemId. For structured records, use explicit scope.atlasSystemIds or scope.systemId. An attribution is not itself a scientific review.
- Unmapped evidence remains discoverable through research workflows but is excluded from system-specific evidence counts. Do not represent excluded or unavailable records as proof of absence.
- Publish reviewed claims separately from source-reported records. Never promote a pending-review record automatically.
- Identify illustrative anatomy, distinguish it from measured specimens, and document media reuse rights.
- Preserve corrections and revision history. Never silently overwrite a conflicting scientific result.
- Production publishing follows the existing canonical repository and release coordinator; this policy does not bypass CI or release gates.

## Review checklist
For each proposed observation verify the primary source, exact locator, units, statistic, taxon and specimen context, limitations, licensing, and independent reviewer decision. For each proposed system attribution, record the reason it is relevant. A missing review remains pending.

## Scope of this change
The software enforces explicit evidence attribution and distinguishes load failure, unmapped systems, and zero attributed results. It does not establish coverage of the literature, verify the scientific content of external records, or provide an external scientific review.

## Migration source
The reviewed claim bundle was retrieved from `dtfgenetics/Thc-dataset/public/data/rag_claims_v1.json` at blob `c48e3c15fbe431c6a1d1236cc948e59559826afa`. Runtime metadata identifies the deployed endpoint; the original blob hash is preserved.
