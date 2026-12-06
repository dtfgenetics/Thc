"""Prove the real Git checkout follows the pin, not a moving main."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("overlay", Path(__file__).with_name("stage-dtf420-static-overlay.py"))
overlay = importlib.util.module_from_spec(spec)
spec.loader.exec_module(overlay)


def git(path, *args):
    return subprocess.check_output(["git", "-C", str(path), *args], text=True, stderr=subprocess.PIPE).strip()


class SourcePinTest(unittest.TestCase):
    def test_only_a_full_commit_in_the_expected_repo_is_valid(self):
        with tempfile.TemporaryDirectory() as tmp:
            lock = Path(tmp) / "lock.json"
            for revision in ("main", "a" * 39, "A" * 40, None, 4):
                with self.subTest(revision=revision):
                    lock.write_text(json.dumps({"repository": "dtfgenetics/Dtf420", "commit": revision}))
                    with self.assertRaisesRegex(SystemExit, "full lowercase Git commit"):
                        overlay.load_source_pin(lock)
            lock.write_text(json.dumps({"repository": "other/Dtf420", "commit": "a" * 40}))
            with self.assertRaisesRegex(SystemExit, "unexpected repository"):
                overlay.load_source_pin(lock)
            lock.write_text(json.dumps({"repository": "dtfgenetics/Dtf420", "commit": "a" * 40}))
            self.assertEqual(overlay.load_source_pin(lock), "a" * 40)

    def test_advanced_main_does_not_change_checkout_or_enable_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "source"
            source.mkdir()
            git(source, "init", "-b", "main")
            git(source, "config", "user.name", "CI")
            git(source, "config", "user.email", "fixture@example.invalid")
            payload = source / "payload.txt"
            payload.write_text("qualified bytes")
            git(source, "add", "payload.txt")
            git(source, "commit", "-m", "qualified")
            pin = git(source, "rev-parse", "HEAD")
            payload.write_text("unreviewed bytes on main")
            git(source, "commit", "-am", "advance main")
            self.assertNotEqual(pin, git(source, "rev-parse", "HEAD"))
            with patch.object(overlay, "REPO_URL", source.as_uri()):
                dest = Path(tmp) / "pinned"
                self.assertEqual(overlay.checkout_source(dest, pin), pin)
                self.assertEqual((dest / "payload.txt").read_text(), "qualified bytes")
                self.assertEqual(git(dest, "branch", "--show-current"), "")
                missing = Path(tmp) / "missing"
                with self.assertRaises(subprocess.CalledProcessError):
                    overlay.checkout_source(missing, "0" * 39 + "1")
                self.assertFalse((missing / "payload.txt").exists())


if __name__ == "__main__":
    unittest.main()
