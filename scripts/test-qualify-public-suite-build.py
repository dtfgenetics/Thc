#!/usr/bin/env python3
"""Simulate GitHub CLI responses and ensure read failures never replay dispatch."""
import json
from pathlib import Path
from runpy import run_path
import subprocess
import unittest
from unittest.mock import patch

subject = run_path(str(Path(__file__).with_name("qualify-public-suite-build.py")))
ns = subject["observe"].__globals__
repo = "dtfgenetics/Thc"
branch = "work/platform/canonical-tools-sync/automation"
sha = "a" * 40


class QualificationTests(unittest.TestCase):
    def scenario(self, *responses):
        calls = []
        queue = list(responses)

        def invoke(args, **kwargs):
            calls.append(args)
            if not queue:
                self.fail(f"unexpected GitHub call: {args}")
            item = queue.pop(0)
            if isinstance(item, tuple):
                return subprocess.CompletedProcess(args, item[0], "", item[1])
            return subprocess.CompletedProcess(args, 0, item if isinstance(item, str) else json.dumps(item), "")

        runner = patch.object(subprocess, "run", side_effect=invoke)
        pauses = patch.dict(ns, {"sleep": lambda _: None})
        runner.start()
        pauses.start()
        self.addCleanup(runner.stop)
        self.addCleanup(pauses.stop)
        return calls

    def row(self, run_id=17, status="completed", conclusion="success", revision=sha):
        return {"databaseId": run_id, "headSha": revision, "status": status, "conclusion": conclusion, "event": "workflow_dispatch"}

    def run_metadata(self, **kw):
        return {"head_sha": sha, "head_branch": branch, "event": "workflow_dispatch",
                "path": ".github/workflows/build-dtfseeds-public-suite.yml",
                "status": "completed", "conclusion": "success", **kw}

    def test_uses_existing_exact_success_with_the_unexpired_artifact(self):
        calls = self.scenario(
            [self.row(run_id=6, revision="b" * 40), self.row()],
            {"artifacts": [{"name": f"dtfseeds-public-suite-{sha}", "expired": False}]},
        )
        self.assertEqual(subject["obtain"](repo, branch, sha), 17)
        self.assertEqual(len(calls), 2)
        self.assertNotIn("workflow run", " ".join(" ".join(c) for c in calls))

    def test_expired_artifact_does_not_mask_live_exact_build(self):
        calls = self.scenario(
            [self.row(), self.row(run_id=18, status="queued", conclusion=None)],
            {"artifacts": [{"name": f"dtfseeds-public-suite-{sha}", "expired": True}]},
        )
        self.assertEqual(subject["obtain"](repo, branch, sha), 18)
        self.assertEqual(len(calls), 2)

    def test_empty_history_dispatches_once(self):
        calls = self.scenario([], f"https://github.com/{repo}/actions/runs/42")
        self.assertEqual(subject["obtain"](repo, branch, sha), 42)
        self.assertEqual(sum(c[1:3] == ["workflow", "run"] for c in calls), 1)

    def test_ambiguous_failed_dispatch_is_not_replayed(self):
        calls = self.scenario([], (1, "HTTP 502: server error after dispatch"))
        with self.assertRaisesRegex(subject["BuildError"], "dispatch failed"):
            subject["obtain"](repo, branch, sha)
        self.assertEqual(len(calls), 2)

    def test_502_wait_reads_one_run_until_authoritative_success(self):
        calls = self.scenario((1, "HTTP 502: server error"),
                              self.run_metadata(status="in_progress", conclusion=None), self.run_metadata())
        subject["observe"](repo, branch, sha, 42)
        self.assertEqual(len(calls), 3)
        self.assertTrue(all(c == ["gh", "api", f"repos/{repo}/actions/runs/42"] for c in calls))

    def test_real_build_failure_is_never_treated_as_success(self):
        calls = self.scenario(self.run_metadata(conclusion="failure"))
        with self.assertRaisesRegex(subject["BuildError"], "concluded failure"):
            subject["observe"](repo, branch, sha, 42)
        self.assertEqual(len(calls), 1)

    def test_branch_movement_and_wrong_workflow_are_rejected(self):
        for wrong in [self.run_metadata(head_sha="b" * 40), self.run_metadata(path=".github/workflows/other.yml")]:
            with self.subTest(wrong=wrong), patch.dict(ns, {"get_json": lambda *args: wrong}):
                with self.assertRaisesRegex(subject["BuildError"], "does not match"):
                    subject["observe"](repo, branch, sha, 42)

    def test_permission_failure_during_lookup_prevents_dispatch(self):
        calls = self.scenario((1, "HTTP 403: resource not accessible"))
        with self.assertRaisesRegex(subject["BuildError"], "observation failed"):
            subject["obtain"](repo, branch, sha)
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main()
