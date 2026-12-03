# Run a real Codex implementation worker

`scripts/run-orchestrator-codex.mjs` attaches a bounded Codex CLI process to one existing orchestrator job. It uses the existing issue marker, dispatcher lease, assigned branch, executor claim, heartbeat, result and handoff protocol. It creates no second queue or scheduler.

## Inspect first

From the current control repository checkout:

```bash
node scripts/run-orchestrator-codex.mjs --issue 123 --repo dtfgenetics/Thc
```

The default is read-only planning: it fetches the issue and execution packet and prints the target repository, assigned branch and provisioning requirement. It never claims a lease or launches Codex.

The job must already be dispatched into `LEASED` state with acceptance criteria, scope, a verification profile and a valid dispatcher lease. Use the existing orchestrator planner/dispatcher and reconcile stale work before attaching. A ready issue without a dispatcher lease is not executable through this adapter.

## Execute one job

Prepare an isolated worktree or dedicated clone of the assigned repository, on the exact assigned branch. The checkout must be clean and match the remote branch head; unique local work requires explicit inspection and recovery first. Install the job's runtime and dependencies before starting when its sandbox cannot access the network.

```bash
node scripts/run-orchestrator-codex.mjs --issue 123 --repo dtfgenetics/Thc --checkout /isolated/job/worktree --execute --timeout-minutes 45
```

For an external-executor job whose target branch is not provisioned, inspect the plan, prepare the local assigned branch from the declared base, and add `--provision`. Provisioning runs the existing external agent-contract gate. The remote provisioned head must match the local checkout before a claim can succeed. The adapter never resets or switches an existing checkout.

Requirements:

- Node.js, Git, authenticated `gh`, and authenticated `codex` on `PATH`.
- Permission to update the control issue and access its assigned repository.
- A current control checkout containing the orchestrator scripts and configuration.
- A separate target checkout, available runtime/dependencies and enough time remaining on the dispatcher lease for the heartbeat interval.

Codex runs through `codex exec`, with workspace-write sandboxing and unattended approval requests disabled. It receives the actual execution packet and instructions to read the target repository's agent and project contracts. The adapter renews the lease every 60 seconds, serializes heartbeat writes, and stops the worker on heartbeat failure, timeout or interruption. The default time budget is 45 minutes; the maximum is 180. One invocation launches at most one worker. Retries remain governed by the existing job state and attempt policy.

## Evidence and continuation

Worker prompts distinguish the target implementation repository from the control issue. The adapter supplies its known caller control repository and issue number to both saved prompt versions and the actual child input. Before editing, the worker must read that control issue's full acceptance criteria and latest handoff; packet summaries can omit human-body details. The same issue number in an external target repository is not a substitute. Conflicts with assigned scope must be reported to the parent rather than expanding permissions. Legacy `buildPrompt(packet)` callers remain valid, but missing control provenance is explicitly unresolved and never inferred from `packet.repository` or its issue number. No packet schema, lease, scope or publication permission changes are implied.

The standalone worker removes inherited `CODEX_*` desktop request/session variables, retaining `CODEX_HOME`, `CODEX_API_KEY` and ordinary tool/authentication variables. This prevents a child CLI from attaching to a parent app provisioning pipe that cannot serve its request. User configuration and authentication remain in their existing home; workspace-write sandboxing and approval policy remain explicit CLI arguments. A Windows read-only local-command probe reproduced the provisioning failure with the inherited environment and succeeded with this separation.

Evidence lives under the target checkout's Git metadata in `orchestrator-runs/<executor-id>/`: packet, prompt, Codex event stream, stderr, final message, tracked candidate patch and result metadata. Untracked candidate files remain in the original checkout and must be preserved there. Treat logs and patches as private implementation evidence; review them before publication.

A zero Codex exit records a durable **handoff**, not a passing verification or completed job. Review the candidate and actual test output, commit it on the same branch, run the required checks on the exact head and publish/update its PR through the existing workflow. This adapter deliberately leaves PR publication and verification to that review/integration path. It never merges, deploys or claims a public route changed.

A failed process preserves the checkout and evidence and records `outcome=failed` through the existing executor protocol. A lease failure stops execution and requires reconciliation; it does not overwrite the job with a new claim. If a GitHub write has an uncertain outcome, inspect the issue before retrying.

## Scheduling and activation

This command supplies a real implementation process, not a recurring schedule. A scheduler must select and dispatch an eligible existing job, prepare its assigned checkout and invoke the adapter once. Existing scheduled GitHub reconciliation/planning alone does not do this. Do not claim unattended execution is active until an authenticated runner has actually invoked the adapter and its evidence and durable job state have been verified. Do not copy personal Codex credentials into source control or workflow secrets.

## Validation

```bash
node --test scripts/run-orchestrator-codex.test.mjs
```

Tests use injected commands for the lifecycle and a real disposable child process for timeout enforcement. They do not launch an authenticated Codex worker or mutate GitHub.


## Scheduled setup observations

The ready-job launcher separates intent from observed execution: `executionRequested` records the CLI option; `executed` is false for idle/preview, true only when the cycle confirms execution, and null when a requested run fails or its outcome is unknown. A setup lease or a phase named `executor` does not prove a coding process ran.

With `--status-file=/private/worker-status.json`, setup evidence is retained separately at `worker-status.json.private.json`; use `--evidence-file=/private/other.json` to override. Keep this evidence private. It records the latest reported phase, selected control issue and a bounded diagnostic with configured credentials and common GitHub/Bearer tokens redacted. Receipts contain no diagnostic or candidate output. Runtime errors still surface to the caller, and no retry or claim is authorized by either file. Inspect the durable issue, remote branch and preserved checkout before resuming an interrupted run.

Phase evidence is observational: `planning`, `selected`, then the cycle's available `preflight`, `dispatch`, `provision`, `clone`, `checkout`, `executor` and `publication` reports. Failure to initialize evidence stops before selecting work. Evidence-write failure during setup preserves any existing durable ownership for reconciliation.
