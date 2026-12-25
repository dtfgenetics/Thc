"""Regression fixtures for the exact Atlas release candidate package."""
import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
import warnings
import zipfile

spec = importlib.util.spec_from_file_location("pack", Path(__file__).with_name("package-atlas-runtime-patch.py"))
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


class AtlasPatchTest(unittest.TestCase):
    def git(self, repo, *args):
        return subprocess.check_output(["git", "-C", str(repo), *args], stderr=subprocess.PIPE).decode().strip()

    def put(self, repo, path, data):
        file = repo / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(data)
        return file

    def commit(self, repo):
        self.git(repo, "add", "-A")
        self.git(repo, "commit", "-m", "fixture")
        return self.git(repo, "rev-parse", "HEAD")

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.thc, self.tools = [self.root / name for name in ("thc", "tools")]
        for repo in (self.thc, self.tools):
            repo.mkdir()
            self.git(repo, "init", "-b", "main")
            self.git(repo, "config", "user.name", "Atlas CI")
            self.git(repo, "config", "user.email", "ci@example.invalid")
            self.put(repo, pack.MIRROR_ROOT + pack.STYLE, ".atlas-shell{color:white}")
            for path in pack.ATLAS_SCRIPTS:
                self.put(repo, pack.MIRROR_ROOT + path,
                         "const bindTextInspector = true;\n" if path != pack.V4_RENDERER
                         else "contextLost attachContextRecovery controls.minDistance\n")
            for path in pack.RUNTIME_DEPENDENCIES:
                data = "{}" if path.endswith(".json") else "export const fixture = true;\n"
                if path.endswith("atlas-context-recovery-v1.js"):
                    data = "webglcontextlost webglcontextrestored\n"
                self.put(repo, pack.MIRROR_ROOT + path, data)
        for rel in pack.SHELL_FILES:
            self.put(self.thc, rel, (Path(__file__).resolve().parents[1] / rel).read_text())
        script = (self.thc / (pack.MIRROR_ROOT + pack.INDEX)).read_bytes()
        _, versioned = pack.versioned_urls(pack.INDEX, script)
        _, systems_version = pack.versioned_urls(pack.SYSTEMS, (self.thc / (pack.MIRROR_ROOT + pack.SYSTEMS)).read_bytes())
        for repo in (self.thc, self.tools):
            self.put(repo, pack.MIRROR_ROOT + pack.PAGE, '<!doctype html><html><head><title>Atlas</title><link rel="stylesheet" href="/atlas/atlas-v5.css"></head><body><main>Lesson</main><script type="module" ' + versioned.decode() + '></script><script ' + systems_version.decode() + '></script></body></html>')
        pin = self.commit(self.tools)
        self.put(self.thc, pack.TOOLS_PIN, f"repository=dtfgenetics/Tools\ncommit={pin}\n")
        self.put(self.thc, pack.MIRROR_ROOT + pack.SVG, '<svg xmlns="http://www.w3.org/2000/svg"/>')
        self.put(self.thc, pack.MIRROR_ROOT + "giveaway/index.html", "unrelated app")
        self.put(self.thc, pack.MIRROR_ROOT + "atlas/lesson/index.html", "untouched lesson")
        self.rev = self.commit(self.thc)
        self.archive = self.root / "atlas.zip"

    def prepare(self, rev=None):
        return pack.prepare(self.thc, rev or self.rev, self.tools)

    def test_exact_bytes_reproducible_after_main_and_worktree_advance(self):
        self.put(self.tools, pack.MIRROR_ROOT + pack.ATLAS_SCRIPTS[0], "unqualified main")
        self.commit(self.tools)
        self.put(self.thc, pack.MIRROR_ROOT + pack.ATLAS_SCRIPTS[0], "uncommitted edit")
        manifest, payload = self.prepare()
        self.assertTrue(payload[pack.ATLAS_SCRIPTS[0]].startswith(b"const bindTextInspector"))
        self.assertEqual(set(payload), set(pack.PAYLOAD_PATHS))
        self.assertEqual(manifest["sourceRevision"], self.rev)
        pack.write_archive(self.archive, manifest, payload)
        second = self.root / "second.zip"
        pack.write_archive(second, manifest, payload)
        self.assertEqual(self.archive.read_bytes(), second.read_bytes())
        pack.verify_archive(self.archive, manifest, payload)

    def test_only_the_approved_paths_ship_including_the_landing(self):
        _, payload = self.prepare()
        self.assertEqual(set(payload), {
            "atlas/atlas-3d-bootstrap.js",
            "atlas/atlas-3d.js",
            "atlas/atlas-3d-v4.js",
            "atlas/atlas-v5.css",
            "atlas/atlas-anatomy-index-v1.js",
            "atlas/atlas-guided-tour-v1.js",
            "atlas/index.html",
            "atlas/atlas-v3.js",
            "assets/education/infographics/chlorosis-pattern-check.svg",
            "atlas/atlas-specimen-controller-v1.js",
            "atlas/atlas-sectioning-v1.js",
            "atlas/atlas-annotation-v1.js",
            "atlas/atlas-material-library-v1.js",
            "atlas/atlas-microscopy-v1.js",
            "atlas/atlas-context-recovery-v1.js",
            "atlas/atlas-specimen-ui-v1.js",
            "atlas/atlas-glb-loader-v1.js",
            "atlas/atlas-perf-monitor-v1.js",
            "atlas/data/evidence-registry-v1.json",
            "atlas/atlas-leaf-geometry.mjs",
            "atlas/atlas-flower-geometry.mjs",
            "atlas/anatomy-explorer/atlas-tap-tracker.mjs",
            "atlas/atlas-performance-governor.js",
        })
        self.put(self.thc, pack.MIRROR_ROOT + "atlas/atlas-guided-tour-v1.js", "unreviewed tour")
        with self.assertRaisesRegex(ValueError, "canonical Tools bytes"):
            self.prepare(self.commit(self.thc))

    def test_landing_keeps_standard_shell_and_refuses_a_stale_index_reference(self):
        manifest, payload = self.prepare()
        page = payload[pack.PAGE]
        self.assertIn(b'data-dtf-shell="header-v6"', page)
        self.assertIn(b'data-dtf-shell="footer-v6"', page)
        self.assertIn(b'<main>Lesson</main>', page)
        bare_style, versioned_style = pack.atlas_style_ref(payload[pack.STYLE])
        self.assertIn(versioned_style, page)
        self.assertNotIn(bare_style, page)
        self.assertEqual(manifest["files"][pack.PAGE]["previousSha256"], pack.PRIOR_PAGE_SHA256)
        for repo in (self.thc, self.tools):
            page_path = repo / (pack.MIRROR_ROOT + pack.PAGE)
            raw = page_path.read_bytes()
            bare, versioned = pack.versioned_urls(pack.INDEX, payload[pack.INDEX])
            page_path.write_bytes(raw.replace(versioned, bare))
        pin = self.commit(self.tools)
        self.put(self.thc, pack.TOOLS_PIN, f"repository=dtfgenetics/Tools\ncommit={pin}\n")
        with self.assertRaisesRegex(ValueError, "exact versioned Anatomy Index"):
            self.prepare(self.commit(self.thc))

    def test_stale_version_and_css_mirror_drift_are_rejected(self):
        self.put(self.thc, pack.MIRROR_ROOT + pack.STYLE, ".atlas-shell{color:red}")
        with self.assertRaisesRegex(ValueError, "canonical Tools bytes.*atlas-v5.css"):
            self.prepare(self.commit(self.thc))
        for repo in (self.tools, self.thc):
            self.put(repo, pack.MIRROR_ROOT + pack.STYLE, ".atlas-shell{color:red}")
            path = repo / (pack.MIRROR_ROOT + pack.PAGE)
            path.write_bytes(path.read_bytes().replace(b"atlas-v5.css", b"atlas-v5.css?v=0000000000000000"))
        pin = self.commit(self.tools)
        self.put(self.thc, pack.TOOLS_PIN, f"repository=dtfgenetics/Tools\ncommit={pin}\n")
        with self.assertRaisesRegex(ValueError, "exact versioned stylesheet"):
            self.prepare(self.commit(self.thc))

    def test_unreviewed_mirror_drift_is_rejected(self):
        self.put(self.thc, pack.MIRROR_ROOT + pack.ATLAS_SCRIPTS[0], "different mirror")
        with self.assertRaisesRegex(ValueError, "canonical Tools bytes"):
            self.prepare(self.commit(self.thc))

    def test_byte_identical_old_runtime_is_not_a_repair(self):
        path = pack.MIRROR_ROOT + pack.ATLAS_SCRIPTS[0]
        for repo in (self.tools, self.thc):
            self.put(repo, path, "const oldControls = true;")
        pin = self.commit(self.tools)
        self.put(self.thc, pack.TOOLS_PIN, f"repository=dtfgenetics/Tools\ncommit={pin}\n")
        with self.assertRaisesRegex(ValueError, "does not contain the repaired text inspector"):
            self.prepare(self.commit(self.thc))

    def test_old_v4_renderer_cannot_ship_with_the_repaired_bootstrap(self):
        for repo in (self.tools, self.thc):
            self.put(repo, pack.MIRROR_ROOT + pack.V4_RENDERER, "webglcontextrestored")
        pin = self.commit(self.tools)
        self.put(self.thc, pack.TOOLS_PIN, f"repository=dtfgenetics/Tools\ncommit={pin}\n")
        with self.assertRaisesRegex(ValueError, "V4 graphics recovery"):
            self.prepare(self.commit(self.thc))

    def test_moving_branch_symlink_and_non_svg_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "full lowercase"):
            self.prepare("main")
        svg = self.put(self.thc, pack.MIRROR_ROOT + pack.SVG, "not an illustration")
        with self.assertRaisesRegex(ValueError, "not SVG"):
            self.prepare(self.commit(self.thc))
        svg.unlink()
        svg.symlink_to("elsewhere.svg")
        with self.assertRaisesRegex(ValueError, "not a regular tracked file"):
            self.prepare(self.commit(self.thc))

    def test_payload_change_duplicate_and_unrelated_paths_are_rejected(self):
        manifest, payload = self.prepare()
        for path in ("../escape.js", "giveaway/index.html", pack.PAYLOAD_PATHS[0]):
            with self.subTest(path=path):
                pack.write_archive(self.archive, manifest, payload)
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    with zipfile.ZipFile(self.archive, "a") as zf:
                        zf.writestr(path, "unexpected payload")
                with self.assertRaisesRegex(ValueError, "exactly match"):
                    pack.verify_archive(self.archive, manifest, payload)
        tampered = dict(payload)
        tampered[pack.SVG] = b"x" * len(payload[pack.SVG])
        pack.write_archive(self.archive, manifest, tampered)
        with self.assertRaisesRegex(ValueError, "contents differ"):
            pack.verify_archive(self.archive, manifest, payload)


if __name__ == "__main__":
    unittest.main()
