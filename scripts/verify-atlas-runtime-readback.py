#!/usr/bin/env python3
"""Verify the scoped public Atlas responses against a trusted qualification ZIP.

Exit 0 is affirmative byte evidence for the caller's exact archive. This does
not authorize a deployment or finalize a transaction. It sends only public GETs.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
from http.client import HTTPException
from io import BytesIO
import json
from pathlib import Path
import re
from runpy import run_path
import sys
from time import monotonic
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4
import zipfile

package = run_path(str(Path(__file__).with_name("package-atlas-runtime-patch.py")))
PATHS = package["PAYLOAD_PATHS"]
PAGE = package["PAGE"]
INDEX = package["INDEX"]
SYSTEMS = package["SYSTEMS"]
STYLE = package["STYLE"]
FALLBACK = package["FALLBACK"]
MANIFEST = package["MANIFEST"]
MAX_FILE = package["MAX_PAYLOAD_FILE"]
MAX_MANIFEST = 4096 + 256 * len(PATHS)
MAX_ZIP = MAX_FILE * len(PATHS) + 2 * MAX_MANIFEST
ORIGIN = "https://dtfseeds.com"
SHA256 = re.compile(r"[a-f0-9]{64}")
JAVASCRIPT = {"application/javascript", "text/javascript", "application/x-javascript"}
PURPOSE = "dtfseeds-atlas-runtime-patch-review"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, new_url):
        return None


def qualified_manifest(archive: Path, archive_sha: str) -> dict:
    if not SHA256.fullmatch(archive_sha):
        raise ValueError("expected a lowercase archive SHA-256 from qualification")
    with archive.open("rb") as f:
        raw = f.read(MAX_ZIP + 1)
    if len(raw) > MAX_ZIP or hashlib.sha256(raw).hexdigest() != archive_sha:
        raise ValueError("qualification ZIP size or SHA-256 does not match")
    with zipfile.ZipFile(BytesIO(raw)) as z:
        if sorted(z.namelist()) != sorted((*PATHS, MANIFEST)):
            raise ValueError("archive must contain exactly the allowed Atlas files and the review manifest")
        if not 0 < z.getinfo(MANIFEST).file_size <= MAX_MANIFEST:
            raise ValueError("review manifest size is outside limits")
        manifest = json.loads(z.read(MANIFEST))
        if (
            not isinstance(manifest, dict)
            or manifest.get("schemaVersion") != 1
            or manifest.get("purpose") != PURPOSE
            or any(not package["SHA"].fullmatch(str(manifest.get(k, ""))) for k in ("sourceRevision", "canonicalToolsRevision"))
            or not isinstance(manifest.get("files"), dict)
            or set(manifest["files"]) != set(PATHS)
        ):
            raise ValueError("invalid Atlas qualification manifest")
        for path in PATHS:
            meta = manifest["files"][path]
            size = z.getinfo(path).file_size
            if (
                not isinstance(meta, dict)
                or type(meta.get("size")) is not int
                or meta["size"] != size
                or not 0 < size <= MAX_FILE
                or hashlib.sha256(z.read(path)).hexdigest() != meta.get("sha256")
            ):
                raise ValueError(f"qualification archive member does not match its manifest: {path}")
        package["require_versioned_landing"](z.read(PAGE), {path: z.read(path) for path in (INDEX, SYSTEMS)})
        package["require_versioned_style"](z.read(PAGE), z.read(STYLE))
        if manifest["files"][PAGE].get("previousSha256") != package["PRIOR_PAGE_SHA256"]:
            raise ValueError("Unexpected Atlas landing predecessor")
        if manifest["files"][SYSTEMS].get("previousSha256") != package["PRIOR_SYSTEMS_SHA256"]:
            raise ValueError("Unexpected Systems script predecessor")
        return manifest


def check_response(origin: str, path: str, expected: dict, token: str, timeout: float = 8.0) -> dict:
    result = {"path": "/" + path, "ok": False}
    public_path = "atlas/" if path == PAGE else path
    query = "v=" + expected["sha256"][:16] if path in (INDEX, SYSTEMS, STYLE, FALLBACK) else "dtf_atlas_verify=" + token
    url = f"{origin}/{public_path}?{query}"
    request = Request(url, headers={"Accept-Encoding": "identity", "Cache-Control": "no-cache"})
    started = monotonic()
    try:
        with build_opener(NoRedirect()).open(request, timeout=timeout) as response:
            if response.status != 200 or response.geturl() != url:
                return {**result, "reason": "unexpected-response", "status": response.status}
            mime = response.headers.get_content_type()
            allowed = {
                PAGE: {"text/html"}, STYLE: {"text/css"}, package["SVG"]: {"image/svg+xml"},
            }.get(path, {".html": {"text/html"}, ".webp": {"image/webp"}, ".css": {"text/css"},
                         ".json": {"application/json"}, ".b64": {"text/plain", "application/octet-stream"}}.get(Path(path).suffix, JAVASCRIPT))
            if mime not in allowed:
                return {**result, "reason": "unexpected-content-type", "contentType": mime}
            if path in (PAGE, SYSTEMS):
                digest = hashlib.sha256()
                size = 0
                while size <= MAX_FILE:
                    if monotonic() - started > timeout:
                        return {**result, "reason": "timeout"}
                    chunk = response.read1(min(16384, MAX_FILE + 1 - size))
                    if not chunk:
                        break
                    size += len(chunk)
                    digest.update(chunk)
                if size > MAX_FILE:
                    return {**result, "reason": "size-mismatch"}
                observed = digest.hexdigest()
                if size == expected["size"] and observed == expected["sha256"]:
                    return {**result, "ok": True, "size": size, "sha256": observed}
                if observed == expected.get("previousSha256"):
                    reason = "known-unversioned-landing" if path == PAGE else "known-prior-v3"
                    return {**result, "reason": reason, "sha256": observed}
                reason = "unexpected-landing-bytes" if path == PAGE else "unexpected-v3-bytes"
                return {**result, "reason": reason, "sha256": observed}
            declared = response.headers.get_all("Content-Length", [])
            if declared and (len(declared) != 1 or declared[0] != str(expected["size"])):
                return {**result, "reason": "size-mismatch"}
            digest = hashlib.sha256()
            total = 0
            while total <= expected["size"]:
                if monotonic() - started > timeout:
                    return {**result, "reason": "timeout"}
                chunk = response.read1(min(16384, expected["size"] + 1 - total))
                if not chunk:
                    break
                total += len(chunk)
                digest.update(chunk)
            if total != expected["size"]:
                return {**result, "reason": "size-mismatch"}
            if digest.hexdigest() != expected["sha256"]:
                return {**result, "reason": "sha256-mismatch"}
            return {**result, "ok": True, "size": total, "sha256": digest.hexdigest()}
    except HTTPError as error:
        error.close()
        return {**result, "reason": "http-status", "status": error.code}
    except (URLError, OSError, ValueError, HTTPException) as error:
        return {**result, "reason": "request-failed", "errorType": type(error).__name__}


def verify_public(manifest: dict, origin: str = ORIGIN) -> list[dict]:
    token = uuid4().hex
    with ThreadPoolExecutor(max_workers=min(6, len(PATHS))) as pool:
        return list(pool.map(lambda path: check_response(origin, path, manifest["files"][path], token), PATHS))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--archive-sha256", required=True, help="Expected SHA-256 from the trusted qualification step")
    args = parser.parse_args()
    try:
        manifest = qualified_manifest(args.archive, args.archive_sha256)
        results = verify_public(manifest)
    except (ValueError, OSError, zipfile.BadZipFile, RuntimeError, NotImplementedError) as error:
        print(f"Atlas readback refused: {error}", file=sys.stderr)
        return 2
    ok = len(results) == len(PATHS) and all(item["ok"] for item in results)
    print(json.dumps({
        "ok": ok,
        "sourceRevision": manifest["sourceRevision"],
        "canonicalToolsRevision": manifest["canonicalToolsRevision"],
        "archiveSha256": args.archive_sha256,
        "responses": results,
    }, sort_keys=True))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
