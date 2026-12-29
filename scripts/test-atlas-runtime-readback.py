#!/usr/bin/env python3
"""Readback regressions use a local HTTP server and never contact production."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from runpy import run_path
import tempfile
from threading import Thread
import unittest
from urllib.parse import urlsplit
import zipfile

SCRIPT = Path(__file__).with_name("verify-atlas-runtime-readback.py")
gate = run_path(str(SCRIPT))
paths = gate["PATHS"]
package = gate["package"]
bodies = {path: f"test asset {path}\n".encode() for path in paths}
page = package["PAGE"]
index = package["INDEX"]
v3 = package["SYSTEMS"]
style = package["STYLE"]
fallback = package["FALLBACK"]
bare, versioned = package["versioned_urls"](index, bodies[index])
v3_bare, v3_version = package["versioned_urls"](v3, bodies[v3])
_, css_ref = package['atlas_style_ref'](bodies[style])
bodies[page] = b'<html><link rel="stylesheet" ' + css_ref + b'><script ' + versioned + b'></script><script ' + v3_version + b'></script></html>'
old_page = bodies[page].replace(versioned, bare).replace(v3_version, v3_bare)
manifest = {
    "schemaVersion": 1,
    "purpose": gate["PURPOSE"],
    "sourceRevision": "a" * 40,
    "canonicalToolsRevision": "b" * 40,
    "files": {
        path: {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        for path, data in bodies.items()
    },
}

manifest["files"][page]["previousSha256"] = package["PRIOR_PAGE_SHA256"]


manifest["files"][v3]["previousSha256"] = package["PRIOR_SYSTEMS_SHA256"]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        url = urlsplit(self.path)
        self.server.hits.append((url.path, url.query, self.headers.get("Cache-Control")))
        data = bodies.get(page if url.path == "/atlas/" else url.path.removeprefix("/"))
        if data is None:
            self.send_error(404)
            return
        case = self.server.case if url.path == "/" + paths[0] else "match"
        match case:
            case "redirect":
                self.send_response(302)
                self.send_header("Location", "/must-not-follow")
                self.end_headers()
                return
            case "missing":
                self.send_error(404)
                return
            case "stale":
                data = b"X" + data[1:]
            case "oversized":
                data += b"X" * 32768
            case "truncated":
                data = data[:-1]
        if url.path == "/" + v3 and self.server.case == "other-v3":
            data = b"X" + data
        if url.path == "/atlas/":
            if self.server.case == "old-page":
                data = old_page
            elif self.server.case == "other-page":
                data = old_page + b"site drift"
        mime = "text/html" if url.path == "/atlas/" else "image/svg+xml" if url.path.endswith(".svg") else "application/javascript; charset=utf-8"
        mime = {".html": "text/html", ".webp": "image/webp", ".css": "text/css", ".json": "application/json", ".b64": "text/plain"}.get(Path(url.path).suffix, mime)
        if url.path == "/" + style:
            mime = "text/plain" if self.server.case == "wrong-css-mime" else "text/css"
            if self.server.case == "stale-css":
                data = b"X" + data[1:]
        if case == "html":
            mime = "text/html"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        if case not in ("oversized", "truncated"):
            self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            # The bounded reader can close when the extra byte proves failure.
            pass


class ReadbackTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.hits = []
        self.server.case = "match"
        worker = Thread(target=self.server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(worker.join, 2)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.origin = f"http://127.0.0.1:{self.server.server_port}"

    def test_exact_matching_responses_pass(self):
        results = gate["verify_public"](manifest, self.origin)
        self.assertTrue(all(row["ok"] for row in results))
        self.assertCountEqual([h[0] for h in self.server.hits], ["/atlas/" if p == page else "/" + p for p in paths])
        self.assertIn(("/" + index, "v=" + hashlib.sha256(bodies[index]).hexdigest()[:16], "no-cache"), self.server.hits)
        self.assertIn(("/" + v3, "v=" + hashlib.sha256(bodies[v3]).hexdigest()[:16], "no-cache"), self.server.hits)
        versioned = (index, v3, style, fallback)
        for asset in versioned:
            self.assertIn(("/" + asset, "v=" + hashlib.sha256(bodies[asset]).hexdigest()[:16], "no-cache"),
                          self.server.hits)
        self.assertTrue(all(h[1].startswith("dtf_atlas_verify=") and h[2] == "no-cache"
                            for h in self.server.hits if h[0].removeprefix("/") not in versioned))

    def test_old_css_at_the_new_version_and_wrong_mime_are_rejected(self):
        for case, reason in (("stale-css", "sha256-mismatch"), ("wrong-css-mime", "unexpected-content-type")):
            with self.subTest(case=case):
                self.server.case = case
                row = next(r for r in gate["verify_public"](manifest, self.origin) if r["path"] == "/" + style)
                self.assertFalse(row["ok"])
                self.assertEqual(row["reason"], reason)

    def test_landing_recognizes_only_the_exact_prior_document(self):
        self.server.case = "old-page"
        observed_manifest = {**manifest, "files": {**manifest["files"], page: {**manifest["files"][page], "previousSha256": hashlib.sha256(old_page).hexdigest()}}}
        old = next(row for row in gate["verify_public"](observed_manifest, self.origin) if row["path"] == "/" + page)
        self.assertEqual(old["reason"], "known-unversioned-landing")
        self.assertEqual(old["sha256"], observed_manifest["files"][page]["previousSha256"])
        self.server.case = "other-page"
        other = next(row for row in gate["verify_public"](manifest, self.origin) if row["path"] == "/" + page)
        self.assertEqual(other["reason"], "unexpected-landing-bytes")

    def test_unexpected_v3_has_its_observed_digest_and_is_not_qualified(self):
        self.server.case = "other-v3"
        row = next(row for row in gate["verify_public"](manifest, self.origin) if row["path"] == "/" + v3)
        self.assertFalse(row["ok"])
        self.assertEqual(row["reason"], "unexpected-v3-bytes")
        self.assertEqual(row["sha256"], hashlib.sha256(b"X" + bodies[v3]).hexdigest())

    def test_200_with_stale_same_size_js_is_rejected(self):
        self.server.case = "stale"
        self.assertEqual(gate["verify_public"](manifest, self.origin)[0]["reason"], "sha256-mismatch")

    def test_404_html_redirect_and_bad_lengths_are_rejected(self):
        for case, reason in (("missing", "http-status"), ("html", "unexpected-content-type"),
                             ("redirect", "http-status"), ("oversized", "size-mismatch"), ("truncated", "size-mismatch")):
            with self.subTest(case=case):
                self.server.case = case
                row = gate["verify_public"](manifest, self.origin)[0]
                self.assertFalse(row["ok"])
                self.assertEqual(row["reason"], reason)
        self.assertNotIn("/must-not-follow", [h[0] for h in self.server.hits])


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.archive = Path(root.name) / "review.zip"
        package["write_archive"](self.archive, manifest, bodies)

    def digest(self):
        return hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def test_only_exact_digest_is_accepted(self):
        self.assertEqual(gate["qualified_manifest"](self.archive, self.digest()), manifest)
        with self.assertRaisesRegex(ValueError, "SHA-256 does not match"):
            gate["qualified_manifest"](self.archive, "0" * 64)

    def test_extra_zip_path_is_rejected_even_with_matching_archive_digest(self):
        with zipfile.ZipFile(self.archive, "a") as z:
            z.writestr("games/index.html", b"unrelated")
        with self.assertRaisesRegex(ValueError, "exactly the allowed"):
            gate["qualified_manifest"](self.archive, self.digest())

    def test_wrong_member_bytes_are_rejected(self):
        modified = {**bodies, paths[0]: b"X" + bodies[paths[0]][1:]}
        package["write_archive"](self.archive, manifest, modified)
        with self.assertRaisesRegex(ValueError, "does not match its manifest"):
            gate["qualified_manifest"](self.archive, self.digest())


if __name__ == "__main__":
    unittest.main()
