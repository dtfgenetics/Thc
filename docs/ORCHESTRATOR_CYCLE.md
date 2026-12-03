# One accepted job from ready issue to tested PR

## Bounded scheduled entry point

`node scripts/run-ready-orchestrator-job.mjs` previews the first eligible claim in the existing scheduler's priority order. It invokes the same cycle for current acceptance/eligibility validation, with execution disabled. Adding `--execute --timeout-minutes 45` runs at most that one job and exits. `--work-root=<isolated-directory>` is optional. An empty plan returns explicit `idle` without creating a job, branch or lease. Plan or cycle failures surface and exit; no silent retry or substitute issue is attempted.

The control repository comes from `data/worker-orchestrator.json`. This entry point adds no queue, global repository lock, background loop, auto-merge or deployer. The cycle still checks authentication before a claim and revalidates the exact issue. Use explicit issue/resume recovery for preserved active work.

For Task Scheduler use the absolute Node executable, arguments equivalent to `"<control-checkout>/scripts/run-ready-orchestrator-job.mjs" --execute --timeout-minutes 45`, and the control checkout as working directory. Configure multiple instances as **IgnoreNew**, skipping overlapping local scheduled invocations without a global development lock. Do not register another overlapping task or invoke a manual copy concurrently. Activation follows runner authentication and a real bounded-job proof; this source change activates no schedule.

Test with `node --test scripts/run-ready-orchestrator-job.test.mjs`.

Scheduled callers may supply `--runtime-path="<Git-directory>;<GH-directory>;<Codex-directory>;<Node-directory>"` on Windows. Only CLI startup prepends these explicit directories to the child process PATH; imports, injected execution tests and default runs leave PATH unchanged. Resolve executable locations on the authenticated machine rather than assuming the desktop app's PATH is inherited by Task Scheduler.

Use `--status-file="<private-directory>/worker-status.json"` for an observational receipt. It records `running` followed by `idle`, `preview`, `ready-for-verification`, `cycle-returned` or `failed`, including timestamps and minimal selected issue/commit/PR references when available. Receipts and CLI success output exclude candidate contents and raw process output. Failures retain a generic receipt and surface the original error for private runner logs. This file is not a queue, claim, heartbeat or completion authority; the existing durable GitHub job remains authoritative.

The one-shot cycle connects the existing planner, dispatcher, external branch provisioner, isolated checkout, Codex executor and verified candidate publisher. It processes exactly one explicitly selected control issue. It creates no second queue or scheduler, and does not merge or deploy.

Inspect an already accepted, ready issue:

```bash
node scripts/run-orchestrator-cycle.mjs --issue 123
```

The default is read-only. It fetches current issue/job state, checks that the existing scheduler actually considers this issue eligible, and prints its assignment and deterministic checkout location. It never dispatches a worker, provisions a branch, creates directories, launches Codex or publishes a PR.

Execute the complete cycle:

```bash
node scripts/run-orchestrator-cycle.mjs --issue 123 --execute --timeout-minutes 60
```

Use `--repo=owner/repo` only for the configured control repository. Use `--work-root=/dedicated/job/checkouts` to override the private default under `~/.codex/orchestrator-worktrees`. The root is for isolated job checkouts, not a shared source directory.

Before a new issue is dispatched, Git, authenticated GitHub CLI, authenticated Codex CLI and write access to both the control and target repositories must be available. The issue needs a reviewed worker-plan, explicit ready label, acceptance criteria, resource scope and verification profile. Capacity, dependencies and resource conflicts remain governed by the existing scheduler; `--issue` only narrows its eligible plan and never bypasses it.

The cycle re-reads the issue immediately before targeted dispatch. An assignment change stops execution. It provisions external branches through the existing agent-contract gate, clones the assigned repository into its deterministic isolated location, and checks out the assigned job branch. It never resets, cleans, switches or deletes an existing unrelated or dirty checkout. A partial clone/dispatch failure is preserved for inspection and recovery.

The Codex adapter runs one bounded implementation process and maintains its existing lease. After its durable handoff, the candidate publisher enforces scope, verifies and commits the candidate, runs declared checks on the exact commit, pushes the assigned branch without force, and creates or reuses its PR through the existing executor verification transition. A process exit alone cannot authorize publication or completion. Required CI, review, integration, production publication and live verification remain distinct later stages.

The total cycle budget defaults to 60 minutes (3–180 allowed). Command execution is bounded. Part of the remaining budget is reserved for checks and publication; the coding worker does not consume the entire cycle budget by design. Runtime/dependency failures preserve the existing job and candidate for repair instead of starting another branch. Prepare repository-specific runtimes/dependencies on the authenticated runner as needed; missing toolchains are concrete execution blockers, not passing checks.

## Continue the same job

### Interrupted setup before any coding worker

An expired `LEASED` setup can be previewed with the same issue and `--resume`, then executed with `--execute`. A reconciled `READY` job retaining its assigned branch also enters this recovery path. The dispatcher renews that same job through the existing scheduler, retry budget, lease factory and state transitions; it never creates a replacement branch or clears unique work.

Recovery requires the original accepted assignment to match the job, an unambiguous expired owner (or reconciled absence of a lease), no executor/candidate/verification history, no blocking lifecycle labels, available resource/dependency/capacity ownership, and a remaining retry budget. The issue is re-read immediately before the write and the renewed lease is read back. Changed ownership stops execution for reconciliation. Open control job markers are inspected even if their claim labels are missing.

For a provisioned branch the complete remote branch listing must show its exact recorded immutable base SHA. For an unprovisioned external branch, `branchProvisioned:false`, a null base, and successful proof that the assigned remote branch is absent are required; normal contract provisioning chooses and records the base afterward. An unexpected existing external branch is never adopted or assigned a guessed base. Any assigned-branch PR, or another PR explicitly referencing the control issue by full URL or `owner/repo#number`, blocks recovery in every PR state. Unreferenced work on unrelated branches cannot be inferred from those references and still needs portfolio review.

Private setup evidence is saved under `<work-root>/.orchestrator-setup/` with assignment digest, repository/issue/branch/base, checkpoint phase and a generic failure reason, without credentials or raw process logs. A missing checkout may be cloned on the recorded branch. An existing no-checkout clone may finish non-forced materialization only when matching runner-created evidence proves a completed clone checkpoint, its HEAD is the recorded base, its index is empty, and its root contains only `.git`. Existing local executor/publication evidence blocks this path. Partially materialized source, dirty or untracked human work, unrelated origins/branches and unknown evidence are preserved for supervised inspection.

After independently inspecting a separate clean isolated checkout of the same assigned branch/base, an operator may select it with `--resume --setup-checkout=<absolute-path>`. This does not clean, reset, delete, overwrite or repurpose the original incomplete checkout. The selected path must be its exact Git root and differ from the control checkout. It is still subject to the same remote, assignment and owner proofs.

Injected cycle `onPhase(stage)` callbacks emit only `planning`, `preflight`, `dispatch`, `provision`, `clone`, `checkout`, `executor` and `publication`. The executor phase means an adapter invocation is about to start, not proof a coding child launched. Public execution receipts must retain unknown execution on failures unless independently established.

Regression coverage: `node --test scripts/orchestrator-setup-recovery.test.mjs scripts/run-orchestrator-cycle.test.mjs`.

```bash
node scripts/run-orchestrator-cycle.mjs --issue 123 --resume --execute
```

- A valid existing `LEASED` job attaches to its assigned checkout without dispatching a second job.
- A `RUNNING` job with a durable `HANDED_OFF` candidate, or a `VERIFYING` job after partial publication, resumes its publisher without rerunning Codex.
- Active workers, expired leases, retry/quarantine states, missing candidate evidence, changed ownership and unrelated dirty work require the existing reconciliation/recovery path. The cycle never creates a replacement branch to evade those conditions.
- If publication partially succeeded, reuse the existing branch/PR. Do not create another PR or force-push to hide failure.

Inspect the durable issue, preserved checkout and private evidence before recovery. A missing local candidate cannot be reconstructed from a clean remote branch if its uncommitted work was never pushed. Preserve the checkout rather than deleting it.

## Focused validation

```bash
node --test scripts/run-orchestrator-cycle.test.mjs
node scripts/test-worker-orchestrator.mjs
```

Lifecycle tests inject process/GitHub/executor/publisher fixtures; they do not launch authenticated workers or change GitHub. Test coverage includes targeted dispatch, no executor/no lease, ambiguous/ineligible targets, changed issues, external provisioning, dirty-checkout preservation and same-job continuation.
`scripts/install-orchestrator-worker.ps1 -StatusFile <private-status-path>` previews the captured executable paths, bounded one-job arguments and next local run. Add `-Install` only after an authenticated real-job proof to register daily 09:15 under the signed-in user with IgnoreNew. This implementation does not itself activate that task.
