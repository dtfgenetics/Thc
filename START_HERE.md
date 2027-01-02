# DTF work: start or resume here

This repository connects DTF projects, their code repositories, production packages and dtfseeds.com. Open this file at the beginning of a new ChatGPT or Codex project session. A chat's memory is not the project record.

See [repository goals and completion paths](docs/PORTFOLIO_GOALS.md) for all currently registered repositories and the evidence needed to advance each product. For superseded audits and handoffs, use the [historical engineering archive](docs/archive/engineering/README.md), not the active work queue.

## Find the project and its current work

From any checkout of this repository:

```bash
node scripts/project-context.mjs --list
node scripts/project-context.mjs tools --format=markdown
node scripts/project-context.mjs growlens --format=markdown
npm run project:plan -- high-land
```

The context command resolves registered project IDs, names and aliases. It returns the source repo, source paths, verification commands, integration details, current control commit and GitHub work links. It refuses ambiguous names rather than guessing a location. For all registered projects, read [the project registry](data/project-registry.json) and [the execution registry](data/project-execution-registry.json).

When a snapshot is supplied, read `continuity.work` before selecting a task. It carries accepted goals, original issue/PR links, assigned branch/head, completed steps, remaining work and blockers, including external-project jobs stored in the control repository. Read the linked live job before resuming; the snapshot is historical task data. No matching record does not establish that the project is finished.

For a current full accessible portfolio observation:

```bash
node scripts/collect-portfolio-backlog.mjs --owner=dtfgenetics --output=/path/outside-the-repo/portfolio.json
node scripts/project-context.mjs tools --snapshot=/path/outside-the-repo/portfolio.json --format=markdown
```

Use authenticated GitHub CLI access that can read the relevant repositories. The collector follows all open-issue and PR pages, includes private repositories returned to that account, and reports collection failures explicitly. Keep full authenticated snapshots private; they may contain private issue text. The scheduled GitHub observation intentionally covers **public repositories only** so private backlog cannot leak through public Actions artifacts.

## Connections

| Work | Current source | Delivery connection |
|---|---|---|
| Website, integration, GrowLens, integrated games | [Thc](https://github.com/dtfgenetics/Thc) | Owning production gateway and exact public-route verification |
| Cultivation tools, Plant Atlas, Terpene Atlas | [Tools](https://github.com/dtfgenetics/Tools) | Validated immutable source pin/mirror into Thc |
| Encyclopedia and general education | [thc-grow-hub](https://github.com/dtfgenetics/thc-grow-hub) | Education publication/integration in Thc |
| Academy and certification | [Thc-learning-courses-](https://github.com/dtfgenetics/Thc-learning-courses-) | Academy publication adapters and protected release in Thc |
| Grow Doc diagnostic app and dataset | [Thc-dataset](https://github.com/dtfgenetics/Thc-dataset) | Diagnostic release contract and exact route verification |
| Standalone games, media, books and community projects | [Project registry](data/project-registry.json) | Their recorded source, release and integration contracts |
| Legacy or duplicate repositories | [Repository registry](data/repository-registry.json) | Inspect unique work and current migration state before changing |

These are current mappings, not restrictions on deliberate redesign. Update registries when a change intentionally moves ownership or delivery.

## Turn a request into resumable work

1. Read current project context, repository instructions, relevant source contract, existing issues and PRs.
2. Resume a matching issue/job/branch before creating another. Record chat-only requirements in an existing matching issue or a focused new issue, with source links when available. A conversation title alone is not an accepted requirement.
3. Define the outcome, acceptance criteria, source/resource scope, verification profile and production impact. Use [existing orchestrator intake](docs/ORCHESTRATOR_INTAKE.md) to prepare an existing issue for execution.
4. Work in an isolated session branch. Implement and test; preserve unrelated uncommitted work.
5. Use the [Codex executor](docs/ORCHESTRATOR_CODEX_EXECUTOR.md) when running a real unattended coding process. Planning and claiming are not implementation. Execution needs a live authenticated runner and renewable lease.
6. For an accepted ready issue, use the [one-shot cycle](docs/ORCHESTRATOR_CYCLE.md): `node scripts/run-orchestrator-cycle.mjs --issue 123` previews; adding `--execute` runs its assigned isolated coding/check/publication lifecycle. Explicit `--resume` continues the same job after a durable handoff. Open/update one PR for the task. Verify its current exact head before integration. Use the existing production gateway for deployment, then prove the visitor-facing result separately.

## What every handoff must save

Save this in the issue/PR and the existing job handoff record before ending a session:

```text
Project / canonical repository:
Goal and acceptance criteria:
Issue / job / PR URLs:
Branch and exact head SHA:
Source paths and affected public routes:
Completed implementation:
Checks run, results and evidence:
Remaining work / blockers:
Exact next executable action:
Integration / deployment / live-verification state:
```

The next chat reads those links and resumes the same work. It must not infer completion from a successful planner, build, commit or upload.

## Initial portfolio observation: December 1, 2026

Authenticated inventory retrieved **22 repositories, 81 open issues and 77 open PRs**, with no issue/PR retrieval gaps. The two private repositories were included locally. There were **no open issues carrying worker-orchestrator job markers or worker routing labels** in that observation; the backlog therefore needs scoped intake before a worker can consume it. Most PR work was in education (59) and production integration (17). Counts are historical observations and change as work progresses.

The detailed authenticated snapshot and local Codex topic index are kept outside the public repository. Accessible ChatGPT Pages returned no content during this setup. Full private ChatGPT conversation history was not available; do not describe it as audited or imported.

## Automation state

- Existing Worker Orchestrator: reconciliation, audit and planning.
- Windows local refresh: `scripts/portfolio-refresh.ps1 -Install -OutputDirectory <private-local-directory>` registers a daily 09:00 local-time refresh under the current signed-in Windows user, launching Node directly with explicit CLI locations. Run the script without `-Install` to refresh immediately. It uses existing GitHub credentials, writes private local observations and never launches coding or deployment. The computer must be available and that user signed in; the scheduled run writes `portfolio.json.status.json` with running/complete/partial/failed state. Immediate PowerShell runs additionally write `STATUS.txt` and `refresh.log`.
- Portfolio continuity workflow: daily public backlog observation and focused regression checks on changes; active after its PR enters the default branch.
- Local one-shot cycle: ready-issue → scoped dispatch → isolated Codex → declared exact-commit checks → branch/PR publication, with renewable lease and same-job resume. Preview is read-only; `--execute` is required. [Job #2705](https://github.com/dtfgenetics/Thc/issues/2705) and [PR #2708](https://github.com/dtfgenetics/Thc/pull/2708) record the first supervised real implementation, independent exact-head verification, review and merge. This is execution evidence, not proof that every later job or deployment succeeds.
- Autonomous coding schedule: `scripts/install-orchestrator-worker.ps1 -Install -StatusFile <private-status-path>` registers the existing one-job launcher at 09:15 local time by default. It uses the signed-in user's GitHub/Codex CLI authentication, selects at most one accepted eligible job and stops at PR review. The reference Windows installation was activated on December 1, 2026 and its idle startup test exited successfully. Inspect current task state and its private status receipt before relying on it; missing ready jobs mean idle, and failed preflight is not a completed coding job. The machine must be available and the user signed in. No hosted OpenAI API key is required for this CLI-authenticated setup.

Use [project context](docs/PROJECT_CONTEXT.md), [system orchestration](.agents/skills/dtf-system-orchestrator/SKILL.md), and [research/repair](.agents/skills/dtf-research-repair/SKILL.md) for detailed mechanics. These tools extend the existing job system; they do not introduce a second backlog database or deployer.
