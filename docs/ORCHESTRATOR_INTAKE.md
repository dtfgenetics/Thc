# Adopt an existing backlog issue into orchestration

An open GitHub issue is not automatically an executable job. It needs a resolved project, bounded acceptance criteria, resources, verification and production-impact classification. Use this read-only helper for one reviewed issue at a time:

```powershell
node scripts/prepare-orchestrator-intake.mjs --repo=dtfgenetics/Thc --issue=123 --project=platform "--acceptance=Reproduce the observed fault|Required checks pass" --resources=platform.repo-control --verification-profile=repo-control --production-impact=false
```

Replace the example criteria with concrete observed behavior and choose existing project/resources/profile for the actual scope. The helper reads the current issue and local registries, then returns structured process specifications for preview and adoption through the existing `orchestrator-plan-job.mjs`. Execute argument arrays directly, without constructing an interpolated shell command. The environment explicitly selects the control repository regardless of shell location.

Run the preview first and review its resolved repository, paths, resources, verification and branch. Immediately before adopting, re-read the issue and regenerate the packet if its `updated_at` changed. Inspect active jobs and PRs for overlapping work. Adoption preserves the existing issue and human body through the planner; it creates neither another issue nor another queue. It deliberately omits `--ready=true`. Only add that argument after acceptance criteria are executable, dependencies are complete, ownership is resolved and an actual executor is available.

The helper refuses closed issues, PRs, existing worker plans/jobs/state labels, unknown projects/profiles and incomplete explicit criteria. External-repository issues are not silently copied into the control queue. The existing planner operates against control-repository issues: locate the corresponding control job and retain the external source URL in its acceptance/context, or deliberately plan cross-repository intake separately. Do not mass-convert an issue inventory.

This is preparation, not concurrency-safe mutation. The existing planner performs adoption and its own current-state validation. Keep normal review and exact-head verification. For active jobs, use packet/handoff/resume rather than intake. Test with `node --test scripts/prepare-orchestrator-intake.test.mjs`.
