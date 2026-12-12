#!/usr/bin/env python3
"""Find or start a read-only branch build and observe the exact reviewed run."""
from __future__ import annotations
import json
import os
import re
import subprocess
import sys
from time import monotonic, sleep

WORKFLOW = "build-dtfseeds-public-suite.yml"
ACTIVE = {"queued", "in_progress", "pending", "waiting", "requested"}
TRANSIENT = re.compile(r"HTTP (404|429|5\d\d)\b|timeout|timed out|unexpected EOF|connection reset", re.I)


class BuildError(RuntimeError):
    pass


def gh(args: list[str], *, observation: bool) -> str:
    attempts = 6 if observation else 1
    for attempt in range(attempts):
        try:
            result = subprocess.run(["gh", *args], capture_output=True, text=True, timeout=30)
            if result.returncode == 0:
                return result.stdout.strip()
            error = result.stderr.strip() or f"exit code {result.returncode}"
        except subprocess.TimeoutExpired:
            error = "GitHub CLI timed out"
        if attempt + 1 == attempts or not TRANSIENT.search(error):
            raise BuildError(f"GitHub {'observation' if observation else 'dispatch'} failed: {error}")
        print("Temporary GitHub error while observing the same build; retrying the read.", file=sys.stderr)
        sleep(min(10, attempt + 2))
    raise BuildError("GitHub did not supply a build result")


def get_json(*args: str):
    return json.loads(gh(list(args), observation=True))


def artifact_available(repo: str, run_id: int, sha: str) -> bool:
    result = get_json("api", f"repos/{repo}/actions/runs/{run_id}/artifacts")
    expected_name = f"dtfseeds-public-suite-{sha}"
    return any(a.get("name") == expected_name and a.get("expired") is False
               for a in result["artifacts"])


def obtain(repo: str, branch: str, sha: str) -> int:
    rows = get_json(
        "run", "list", "--repo", repo, "--workflow", WORKFLOW, "--branch", branch,
        "--commit", sha, "--event", "workflow_dispatch", "--limit", "20",
        "--json", "databaseId,headSha,status,conclusion,event",
    )
    rows = [x for x in rows if type(x.get("databaseId")) is int and x["databaseId"] > 0
            and x.get("headSha") == sha and x.get("event") == "workflow_dispatch"]
    for row in rows:
        if row["status"] == "completed" and row["conclusion"] == "success" and artifact_available(repo, row["databaseId"], sha):
            return row["databaseId"]
    for row in rows:
        if row["status"] in ACTIVE:
            return row["databaseId"]
    # Dispatch is deliberately not retried. A missing response can still mean
    # GitHub queued the build; a later qualification will look it up by SHA.
    output = gh(["workflow", "run", WORKFLOW, "--repo", repo, "--ref", branch], observation=False)
    match = re.fullmatch(r"https://github\.com/" + re.escape(repo) + r"/actions/runs/([1-9][0-9]*)/?", output, re.I)
    if not match:
        raise BuildError("Dispatch did not return an unambiguous build run URL.")
    return int(match[1])


def observe(repo: str, branch: str, sha: str, run_id: int, timeout: int = 1800) -> None:
    deadline = monotonic() + timeout
    while monotonic() < deadline:
        run = get_json("api", f"repos/{repo}/actions/runs/{run_id}")
        if (run.get("head_sha") != sha or run.get("head_branch") != branch
                or run.get("event") != "workflow_dispatch"
                or run.get("path", "").split("@", 1)[0] != f".github/workflows/{WORKFLOW}"):
            raise BuildError(f"Build {run_id} does not match the reviewed branch, workflow and SHA.")
        if run.get("status") == "completed":
            if run.get("conclusion") != "success":
                raise BuildError(f"Build {run_id} concluded {run.get('conclusion')}; not redispatching.")
            return
        if run.get("status") not in ACTIVE:
            raise BuildError(f"Build {run_id} returned an unknown status.")
        sleep(8)
    raise BuildError(f"Timed out observing build {run_id}; not redispatching.")


def main() -> int:
    try:
        repo, branch, sha = (os.environ[k] for k in ("GITHUB_REPOSITORY", "HEAD_REF", "EXPECTED_HEAD_SHA"))
        if (not re.fullmatch(r"[\w.-]+/[\w.-]+", repo) or repo != os.environ.get("HEAD_REPOSITORY")
                or not branch or not re.fullmatch(r"[0-9a-f]{40}", sha)):
            raise BuildError("Qualification requires an exact commit on a branch of this repository.")
        run_id = obtain(repo, branch, sha)
        print(f"Following Public Suite build {run_id} for {sha}.", flush=True)
        observe(repo, branch, sha, run_id)
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            print(f"run_id={run_id}", file=out)
    except (BuildError, OSError, KeyError, ValueError, TypeError) as error:
        print(f"Public Suite qualification: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
