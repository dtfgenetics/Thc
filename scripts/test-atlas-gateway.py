#!/usr/bin/env python3
"""Validate the Atlas gateway without dispatching or mutating WordPress."""
from __future__ import annotations
import json
import os
from pathlib import Path
from runpy import run_path
import subprocess
import sys
import tempfile
import unittest

root = Path(__file__).resolve().parent.parent
script = root / "scripts" / "atlas-gateway-admit.py"
policy = run_path(str(script))
head = "a" * 40
zip_sha = "b" * 64
upload_sha = "c" * 64
pin = "d" * 40


class AdmissionTests(unittest.TestCase):
    def setUp(self):
        self.review = {
            "sourceRevision": head, "canonicalToolsRevision": pin, "archiveSha256": zip_sha,
            "files": {path: {"sha256": "e" * 64, "size": 70} for path in sorted(policy["PATHS"])},
        }
        self.transaction = {"sourceRevision": head, "reviewSha256": zip_sha, "transactionSha256": upload_sha}
        self.public = {
            "sourceRevision": head, "canonicalToolsRevision": pin, "archiveSha256": zip_sha, "ok": True,
            "responses": [{"path": "/" + path, "ok": True, **meta} for path, meta in self.review["files"].items()],
        }

    def run_admission(self):
        return policy["admit"](self.review, self.transaction, self.public, head)

    def miss(self, path, reason, status=None):
        self.public["ok"] = False
        row = next(row for row in self.public["responses"] if row["path"] == "/" + path)
        row.update(ok=False, reason=reason, status=status)

    def test_identical_public_bytes_never_write(self):
        self.assertEqual(self.run_admission()["changed"], "false")

    def test_stale_v4_or_missing_svg_can_be_reviewed(self):
        self.miss("atlas/atlas-3d-v4.js", "sha256-mismatch")
        self.miss(policy["SVG"], "http-status", 404)
        self.assertEqual(self.run_admission()["changed"], "true")

    def test_transient_or_wrong_surface_is_not_publishable(self):
        for reason, status in [("http-status", 503), ("http-status", 302),
                               ("http-status", 404), ("unexpected-content-type", None), ("request-failed", None)]:
            with self.subTest(reason=reason, status=status):
                self.miss("atlas/atlas-3d-v4.js", reason, status)
                with self.assertRaisesRegex(ValueError, "inconclusive"):
                    self.run_admission()

    def test_html_only_admitted_at_the_exact_prior_digest(self):
        page = policy["PAGE"]
        previous = policy["pack"]["PRIOR_PAGE_SHA256"]
        self.review["files"][page]["previousSha256"] = previous
        self.miss(page, "known-unversioned-landing")
        row = next(row for row in self.public["responses"] if row["path"] == "/" + page)
        row["sha256"] = previous
        self.assertEqual(self.run_admission()["changed"], "true")
        row["sha256"] = "e" * 64
        with self.assertRaisesRegex(ValueError, "landing differs beyond"):
            self.run_admission()

    def test_v3_only_admitted_at_the_exact_prior_digest(self):
        v3 = "atlas/atlas-v3.js"
        self.assertIn(v3, self.review["files"])
        previous = policy["pack"]["PRIOR_SYSTEMS_SHA256"]
        self.review["files"][v3]["previousSha256"] = previous
        self.miss(v3, "known-prior-v3")
        row = next(row for row in self.public["responses"] if row["path"] == "/" + v3)
        row["sha256"] = previous
        self.assertEqual(self.run_admission()["changed"], "true")
        row["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "v3 differs beyond"):
            self.run_admission()

    def test_receipts_bind_source_pin_and_archive(self):
        for key, value in [("archiveSha256", "0" * 64), ("sourceRevision", "0" * 40),
                           ("canonicalToolsRevision", "0" * 40)]:
            with self.subTest(key=key):
                original = self.public[key]
                self.public[key] = value
                with self.assertRaisesRegex(ValueError, "mismatch"):
                    self.run_admission()
                self.public[key] = original

    def test_exact_path_set_and_per_file_evidence_are_required(self):
        self.public["responses"][0]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "bytes do not match"):
            self.run_admission()
        self.public["responses"].pop()
        with self.assertRaisesRegex(ValueError, "path set"):
            self.run_admission()

    def test_rebuild_differs_after_approval_and_produces_no_action_outputs(self):
        with tempfile.TemporaryDirectory() as temp:
            files = [Path(temp) / name for name in ("review.json", "transaction.json", "public.json")]
            for p, obj in zip(files, [self.review, self.transaction, self.public]):
                p.write_text(json.dumps(obj))
            out = Path(temp) / "outputs"
            env = {**os.environ, "GITHUB_SHA": head, "GITHUB_OUTPUT": str(out),
                   "ATLAS_APPROVED_REVIEW_SHA": zip_sha, "ATLAS_APPROVED_TRANSACTION_SHA": "0" * 64}
            result = subprocess.run([sys.executable, str(script), *files], env=env, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("differ from the approved preflight", result.stderr)
            self.assertFalse(out.exists())


class WorkflowBoundaryTests(unittest.TestCase):
    def test_atlas_is_only_a_manual_gateway_lane(self):
        gateway = (root / ".github/workflows/dtfseeds-production-gateway.yml").read_text()
        plan = gateway.split("\n  plan:", 1)[1].split("\n  atlas_runtime:", 1)[0]
        atlas = gateway.split("\n  atlas_runtime:", 1)[1].split("\n  deploy:", 1)[0]
        self.assertIn("inputs.mode != 'atlasRuntime'", plan)
        self.assertIn("github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.mode == 'atlasRuntime'", atlas)
        self.assertIn("group: dtfseeds-production-publish", atlas)
        self.assertIn("uses: ./.github/workflows/publish-atlas-runtime.yml", atlas)
        self.assertNotIn("secrets:", atlas)

    def test_protected_worker_has_no_direct_trigger_or_unqualified_write(self):
        workflow = (root / ".github/workflows/publish-atlas-runtime.yml").read_text()
        self.assertIn("on:\n  workflow_call:", workflow)
        self.assertNotIn("\n  workflow_dispatch:", workflow)
        self.assertNotIn("\n  push:", workflow)
        preflight, publish = workflow.split("\n  publish:", 1)
        self.assertNotIn("secrets.", preflight)
        self.assertNotIn("environment: production", preflight)
        self.assertIn("environment: production", publish)
        self.assertIn("group: dtf-wordpress-temporary-code-snippets-bridge", publish)
        self.assertIn("if: needs.preflight.outputs.changed == 'true'", publish)
        self.assertIn("if: steps.rebuild.outputs.changed == 'true'", publish)
        self.assertLess(publish.index("bash scripts/verify-public-suite-release-source.sh"),
                        publish.index('node "$candidate/transaction/atlas-transaction.mjs"'))
        self.assertNotIn("checkpoint", publish)
        self.assertNotIn("continue-on-error", publish)


if __name__ == "__main__":
    unittest.main()
