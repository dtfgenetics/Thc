#!/usr/bin/env python3
"""Run the actual generated Atlas launcher with WordPress calls blocked."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from runpy import run_path
import subprocess
import sys
import tempfile
import unittest
import zipfile

SCRIPTS = Path(__file__).resolve().parent
tx = run_path(str(SCRIPTS / "prepare-atlas-wordpress-transaction.py"))
readback = tx["readback"]
paths = tx["PATHS"]


class LauncherTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temporary = tempfile.TemporaryDirectory(prefix="atlas-publisher-test-")
        cls.addClassCleanup(temporary.cleanup)
        cls.work = Path(temporary.name)
        cls.workspace = cls.work / "workspace"
        cls.workspace.mkdir()
        subprocess.run(["git", "init", "-q", str(cls.workspace)], check=True)
        subprocess.run([
            "git", "-C", str(cls.workspace), "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
            "commit", "-qm", "Fixture", "--allow-empty",
        ], check=True)
        cls.release = subprocess.check_output(["git", "-C", str(cls.workspace), "rev-parse", "HEAD"], text=True).strip()
        fixture = cls.workspace / "scripts" / "verify-atlas-runtime-readback.py"
        fixture.parent.mkdir()
        fixture.write_text(
            "import os, sys\n"
            "with open(os.environ['ATLAS_FIXTURE_LOG'], 'a') as log: log.write('readback\\n')\n"
            "assert sys.argv[2] == '--archive-sha256' and len(sys.argv[3]) == 64\n"
            "raise SystemExit(1 if os.environ['ATLAS_FIXTURE_CASE'] in ('stale', 'unknown-state') else 0)\n"
        )
        data = {p: f"candidate {p}\n".encode() for p in paths}
        pack = readback["package"]
        page = pack["PAGE"]
        _, versioned = pack["versioned_urls"](pack["INDEX"], data[pack["INDEX"]])
        _, v3_version = pack["versioned_urls"](pack["SYSTEMS"], data[pack["SYSTEMS"]])
        _, css_ref = pack['atlas_style_ref'](data[pack['STYLE']])
        data[page] = b'<html><link rel="stylesheet" ' + css_ref + b'><script ' + versioned + b'></script><script ' + v3_version + b'></script></html>'
        manifest = {
            "schemaVersion": 1, "purpose": readback["PURPOSE"],
            "sourceRevision": cls.release, "canonicalToolsRevision": "b" * 40,
            "files": {p: {"size": len(b), "sha256": hashlib.sha256(b).hexdigest()} for p, b in data.items()},
        }
        manifest["files"][page]["previousSha256"] = pack["PRIOR_PAGE_SHA256"]
        manifest["files"][pack["SYSTEMS"]]["previousSha256"] = pack["PRIOR_SYSTEMS_SHA256"]
        cls.review = cls.work / "review.zip"
        readback["package"]["write_archive"](cls.review, manifest, data)
        cls.digest = hashlib.sha256(cls.review.read_bytes()).hexdigest()
        payload = tx["prepare_archive"](cls.review, cls.digest, cls.release)
        cls.payload = cls.work / "tx.zip"
        cls.payload.write_bytes(payload)
        base = cls.work / "base.mjs"
        subprocess.run([sys.executable, str(SCRIPTS / "assemble-wordpress-suite-v2.py"), str(base)], check=True)
        cls.launcher = cls.work / "tx.mjs"
        cls.launcher.write_text(tx["assemble"](base.read_text(), cls.digest, cls.release, hashlib.sha256(payload).hexdigest()))

    def invoke(self, scenario, *, expected, upload=None, event="workflow_dispatch"):
        log = self.work / f"{scenario}.log"
        result = subprocess.run([
            "node", "--import", str(SCRIPTS / "fixtures/atlas-publisher-offline.mjs"),
            str(self.launcher), str(upload or self.payload), str(self.review),
        ], env={
            **os.environ, "GITHUB_EVENT_NAME": event, "GITHUB_REF": "refs/heads/main",
            "GITHUB_SHA": self.release, "GITHUB_WORKSPACE": str(self.workspace),
            "WP_API_USERNAME": "fixture", "WP_API_PASSWORD": "fixture",
            "ATLAS_FIXTURE_CASE": scenario, "ATLAS_FIXTURE_LOG": str(log),
        }, capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode == 0, expected, result.stderr + result.stdout)
        return log.read_text().splitlines() if log.exists() else []

    def test_repack_preserves_exact_payload_bytes_and_excludes_wordpress_pages(self):
        with zipfile.ZipFile(self.payload) as upload, zipfile.ZipFile(self.review) as review:
            self.assertCountEqual(upload.namelist(), (*paths, tx["MANIFEST"]))
            self.assertTrue(all(upload.read(p) == review.read(p) for p in paths))
            info = json.loads(upload.read(tx["MANIFEST"]))
            self.assertEqual(info["purpose"], tx["PURPOSE"])
            self.assertEqual(info["wordPressOwnedRoutesExcluded"], ["/", "/learn/", "/blog/"])

    def test_reject_wrong_source_or_review_digest(self):
        with self.assertRaisesRegex(ValueError, "requested release SHA"):
            tx["prepare_archive"](self.review, self.digest, "a" * 40)
        with self.assertRaisesRegex(ValueError, "SHA-256 does not match"):
            tx["prepare_archive"](self.review, "0" * 64, self.release)

    def test_good_readback_precedes_finalization_and_backup_removal(self):
        actions = self.invoke("good", expected=True)
        self.assertEqual(actions[:7], ["create-snippet", "init", "chunk", "commit", "readback", "finalize", "discard-backup"])

    def test_stale_readback_rolls_back_before_discarding_backup(self):
        actions = self.invoke("stale", expected=False)
        self.assertEqual(actions[:8], ["create-snippet", "init", "chunk", "commit", "readback", "rollback", "finalize", "discard-backup"])

    def test_unknown_state_does_not_discard_recovery_bridge(self):
        actions = self.invoke("unknown-state", expected=False)
        self.assertEqual(actions, ["create-snippet", "init", "chunk", "commit", "readback"])

    def test_unknown_finalization_does_not_claim_success_or_drop_recovery(self):
        actions = self.invoke("unknown-finalization", expected=False)
        self.assertEqual(actions, ["create-snippet", "init", "chunk", "commit", "readback", "finalize"])

    def test_wrong_archive_or_event_stops_before_any_wordpress_call(self):
        self.assertEqual(self.invoke("wrong-archive", upload=self.review, expected=False), [])
        self.assertEqual(self.invoke("push", event="push", expected=False), [])


if __name__ == "__main__":
    unittest.main()
