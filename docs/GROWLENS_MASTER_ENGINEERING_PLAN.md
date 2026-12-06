# GrowLens master engineering plan

Canonical implementation: apps/growlens-web. Coordinate with Tools/docs/RELEASE_COMPLETION_REGISTER.md. Seed purchasing remains disabled. No duplicate application or bypass of required checks.

Baseline: merged #2657, 198 passing tests; #2658 temporal correction pending final qualification. Module existence is not scientific or deployment acceptance.

## Workstreams and ownership
- Release: qualify exact head #2658, merge only after required checks, verify main and deployed identity.
- Vision: own src/diagnostics/vision and vision tests; extract existing photoEvidence functions without changing behavior, then add quality, segmentation, color, lesions, veins, texture, tissue classification. Use explicit masks, bounded allocations, worker performance tests. PlantCV, OpenCV, image-js and scikit-image references; SAM2 and ONNX only after model/license/runtime evaluation.
- Spatial: own evidence schema and spatial reasoning tests; isolate specimens and regions, preserve unknown scope, test cross-specimen contradictions. Coordinate engine integration with temporal lane.
- Knowledge: own scientificSources and rule provenance; audit 64 hypotheses, distinguish evidence from provisional heuristics, validate source mapping.
- Reasoning: differential, causal, temporal, multiple disorders, contradictions, uncertainty; prevent correlated evidence double counting. pgmpy and DoWhy as references, not automatic dependencies.
- Verification: distinct criteria, alternatives, missing evidence, abstention. Never equate heuristic scores with calibrated probabilities.
- Guidance: correctiveGuidance, severity, followUp; distinguish visible damage from diagnosis severity; source claims.
- Validation: Label Studio/FiftyOne evaluation; permissioned independently labeled images, healthy and lookalike cases, specimen-disjoint splits, segmentation and diagnostic metrics, unfamiliar images. PlantDoc reference only; not cannabis validation.
- Integration: existing photo-first UI, optional context, three passes, accessible results, local privacy, mobile and memory benchmarks.
- Production: unit/integration/browser/security checks, package qualification, deploy canonical workflow, verify live routes and rollback, update completion register.

## Execution contract
Use separate scoped branches, inspect open PRs and ownership first, pin upstream revisions and preserve licenses. Do not vendor incomplete dependencies. Record exact commits and CI results; merge qualified changes only. Lighthouse is not a CI, merge, or release requirement by owner authorization; functional and security checks remain required. No new mandatory formal review for general educational content. No grading outside certification.

## Acceptance
Photo-only workflow, actual plant masks, specimen isolation, evidence-grounded hypotheses, meaningful verification and abstention, accessible mobile UI, privacy, measured accuracy and performance, verified deployment. Missing measurements are not passes. Dataset availability and live access remain blockers until demonstrated.
