#!/usr/bin/env python3
"""Exercise the nine-file Atlas transaction against a disposable WordPress stand-in.

This is not a publisher. It has no website, credential, or transaction-artifact
inputs. The qualified review ZIP remains separate from this fixture archive.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import tempfile
import zipfile

SCRIPTS = Path(__file__).resolve().parent
MANIFEST = ".dtf-suite-manifest.json"
PURPOSE = "dtfseeds-atlas-runtime-patch-rehearsal"
ID = "a" * 24

spec = importlib.util.spec_from_file_location("atlas_package", SCRIPTS / "package-atlas-runtime-patch.py")
atlas_package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(atlas_package)
PATHS = atlas_package.PAYLOAD_PATHS


def replace_once(source: str, pattern: str, replacement: str) -> str:
    result, count = re.subn(pattern, lambda _: replacement, source, flags=re.M | re.S)
    if count != 1:
        raise ValueError(f"Expected one bridge source block, found {count}: {pattern}")
    return result


def scope_bridge(php: str, purpose: str) -> str:
    if not re.fullmatch(r"dtfseeds-atlas-runtime-patch-[a-z-]+", purpose):
        raise ValueError("invalid Atlas transaction purpose")
    paths = "[" + ", ".join("'" + path + "'" for path in PATHS) + "]"
    for name, value in (("targets", paths), ("required", paths), ("exact_files", paths), ("prefixes", "[]")):
        php = replace_once(php, rf"^    \${name} = \[.*?\];", f"    ${name} = {value};")
    php = replace_once(php, r"^    \$allowed_dir = .*?^    };", "    $allowed_dir = static fn($rel) => false;")
    php = replace_once(php, r"^    \$max_archive = .*?;", "    $max_archive = 3 * 1024 * 1024;")
    php = replace_once(php, r"^    \$max_uncompressed = .*?;", "    $max_uncompressed = 3 * 1024 * 1024;")
    php = replace_once(php, r"^    \$max_file = .*?;", f"    $max_file = {atlas_package.MAX_PAYLOAD_FILE};")
    php = replace_once(php, r"^    \$max_manifest = .*?;", "    $max_manifest = 16 * 1024;")
    php = replace_once(php, r"^    \$max_files = .*?;", f"    $max_files = {len(PATHS)};")
    php = replace_once(php, r"'dtfseeds-public-apps-only'", "'" + purpose + "'")
    # Reject directories and linked target/parent paths before the first swap.
    # A nominally nine-file archive must never move a tree or write outside root.
    marker = r"^            \$current_bytes = 0; foreach \(\$targets as \$rel\).*?;$"
    preflight = """            $current_bytes = 0;
            foreach ($targets as $rel) {
                $dst = wp_normalize_path(ABSPATH . $rel);
                if (is_link($dst) || (file_exists($dst) && !is_file($dst))) {
                    return new WP_Error('dtf_atlas_target_type', 'Atlas target must be an ordinary file or absent.', ['status'=>409,'path'=>$rel]);
                }
                for ($parent = dirname($dst); $parent !== rtrim(ABSPATH, '/'); $parent = dirname($parent)) {
                    if ($parent === dirname($parent) || is_link($parent) || (file_exists($parent) && !is_dir($parent))) {
                        return new WP_Error('dtf_atlas_target_parent', 'Atlas parent must be a directory or absent.', ['status'=>409,'path'=>$rel]);
                    }
                }
                if (in_array($rel, ['atlas/index.html','atlas/atlas-v3.js'], true)) {
                    $actual = is_file($dst) ? hash_file('sha256', $dst) : false;
                    $before = $manifest['files'][$rel]['previousSha256'] ?? null;
                    $after = $manifest['files'][$rel]['sha256'] ?? null;
                    if (!$actual || ($actual !== $before && $actual !== $after)) {
                        return new WP_Error($rel === 'atlas/index.html' ? 'dtf_atlas_landing_changed' : 'dtf_atlas_v3_changed', 'Atlas file changed since approval.', ['status'=>409,'path'=>$rel]);
                    }
                }
                $current_bytes += $dir_size($dst);
            }"""
    php = replace_once(php, marker, preflight)
    # Other reviewed files might already be current. Do not swap identical bytes.
    php = replace_once(php, r"^                \$had = file_exists\(\$dst\) .*?;$",
        """                if (is_file($dst) && hash_file('sha256', $dst) === $manifest['files'][$rel]['sha256']) continue;
                $had = file_exists($dst) || is_link($dst);""")
    return php


def local_bridge(js: str) -> str:
    # Use the real, hash-checked WordPress bridge callbacks, not a Python
    # imitation of staging, atomic renames, or rollback.
    php = re.findall(r"const snippetCode = String.raw`\n(.*?)\n`\.trim\(\);", js, re.S)
    if len(php) != 1:
        raise ValueError("Expected exactly one generated PHP bridge")
    php = php[0].replace("${tokenLiteral}", "'fixture-token'").replace("${deploymentId}", ID)
    if "${" in php:
        raise ValueError("Bridge contains unknown JavaScript substitutions")
    php = scope_bridge(php, PURPOSE)
    return "<?php\nnamespace DtfAtlasRehearsal;\nuse \\ZipArchive;\n" + php + "\n"


def build_zip(path: Path, scenario: str) -> None:
    data = {rel: f"candidate: {rel}\n".encode() for rel in PATHS}
    if scenario == "unrelated":
        del data[PATHS[1]]  # Same entry count, so this exercises the path allowlist.
        data["games/index.html"] = b"must never publish"
    if scenario == "missing":
        del data[PATHS[1]]
    manifest = {
        "schemaVersion": 1,
        "purpose": "dtfseeds-atlas-runtime-patch-review" if scenario == "review" else PURPOSE,
        "wordPressOwnedRoutesExcluded": ["/", "/learn/", "/blog/"],
        "fileCount": len(data),
        "files": {rel: {"size": len(blob), "sha256": hashlib.sha256(blob).hexdigest()} for rel, blob in data.items()},
    }
    for rel in (atlas_package.PAGE, atlas_package.SYSTEMS):
        if rel in manifest["files"]:
            manifest["files"][rel]["previousSha256"] = hashlib.sha256(f"original: {rel}\n".encode()).hexdigest()
    if scenario == "corrupt":
        data[atlas_package.STYLE] = b"stale stylesheet bytes"
    with zipfile.ZipFile(path, "w") as archive:
        for rel, blob in data.items():
            archive.writestr(rel, blob)
        archive.writestr(MANIFEST, json.dumps(manifest))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    php = shlex.split(os.environ.get("PHP_CLI", "php"))
    if not php:
        parser.error("PHP_CLI is empty")
    with tempfile.TemporaryDirectory(prefix="atlas-transaction-") as name:
        root = Path(name)
        js = root / "bridge.mjs"
        subprocess.run(["python3", str(SCRIPTS / "assemble-wordpress-suite-v2.py"), str(js)], check=True)
        bridge = root / "bridge.php"
        bridge.write_text(local_bridge(js.read_text()), encoding="utf-8")
        subprocess.run([*php, "-l", str(bridge)], check=True)
        for scenario in ("finalize", "rollback", "interrupted", "unrelated", "missing", "corrupt", "review", "linked-parent", "directory-target", "landing-drift", "v3-drift", "only-landing", "landing-and-v3"):
            fixture = root / scenario
            fixture.mkdir()
            archive = fixture / "fixture.zip"
            build_zip(archive, scenario)
            subprocess.run([
                *php, str(SCRIPTS / "fixtures/atlas-runtime-transaction.php"), str(bridge),
                str(fixture), scenario, json.dumps(PATHS),
            ], check=True)


if __name__ == "__main__":
    main()
