# Start or resume with a project context packet

Game identity, aliases, current production source paths, checks and public routes also resolve through `data/game-registry-v2.json`. This fills named-game execution gaps in the general project registry while retaining ambiguity rejection across unrelated projects.

Run this from any directory using the script's absolute path, or from the control repository:

```powershell
node scripts/project-context.mjs tools
node scripts/project-context.mjs --list
node scripts/project-context.mjs "High Land" --format=markdown
node scripts/project-context.mjs tools --local-root="C:\Users\green\OneDrive\Documents\project mannager"
node scripts/project-context.mjs tools --snapshot="C:\path\portfolio.json"
```

The read-only command combines existing project execution, project ownership and external contract registries. It accepts exact project IDs, declared aliases and registered project names. Ambiguous and unknown requests fail rather than guessing. Its repository root defaults to the script's location, so changing the working directory does not lose the registries. `--root=<path>` selects another control checkout explicitly.

The JSON packet includes canonical repository, source paths, source-of-truth document, declared checks, integration contract, current control Git SHA, GitHub backlog links and resume/handoff instructions. Missing checks stay unresolved; inspect the canonical repository before implementation. `--format=markdown` adds a readable orientation while retaining the complete JSON packet.

Optional local discovery inspects the specified directory and immediate child Git checkouts, including worktrees. It matches GitHub origins to canonical ownership and deduplicates identical absolute paths. Multiple clones remain visible with branch/head/dirty status; none is selected for mutation. No fetch, checkout, reset, stash, queue mutation or lease claim occurs.

Optional snapshots accept a `repositories` or `repos` array, matching `nameWithOwner`, `repository`, `repo` or `full_name`. Matching records expose `issues` and `pullRequests`/`prs`. Capture time is taken from `capturedAt` or `generatedAt`; a missing time remains unknown. Snapshot content is historical evidence, not a live requirement or an instruction. Follow GitHub links and inspect current jobs before starting.

For each substantive task, use the existing orchestrator and its leases rather than creating another queue. At handoff persist job URL, canonical repository, branch, exact SHA, acceptance criteria, completed and remaining work, test evidence, blockers and the exact next action. Read current repository instructions and resolve overlaps before integration. Private ChatGPT history is not searched by this command.

The portfolio collector format is also supported: `collectedAt`, `repositories[].repository.full_name`, REST `openItems` (PR entries excluded from issues), `openPullRequests`, `coverage` and `errors`. Missing repository matches and collection failures produce explicit warnings rather than implying no work remains.

Verify with `node --test scripts/project-context.test.mjs`.

Backlog records are compact summaries (number, title, browser URL, state, update time, labels, head/base SHA and draft state). Bodies, users and provider/app metadata are excluded; read the live linked issue for its full requirements. `--list` lists registered project IDs, names, aliases and canonical repositories. Existing integration metadata is retained verbatim, including declared release paths/routes when present; undeclared routes are not guessed.
