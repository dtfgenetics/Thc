#!/usr/bin/env python3
"""Build a review-only Atlas runtime patch from an exact, canonical-mirrored commit."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

MIRROR_ROOT = "site/public-route-patch/"
TOOLS_PIN = MIRROR_ROOT + "assets/release-source-revisions/tools.txt"
V4_RENDERER = "atlas/atlas-3d-v4.js"
FALLBACK = "atlas/atlas-3d.js"
SYSTEMS = "atlas/atlas-v3.js"
# Exact production predecessor, also the v3 blob in THC ba9dbeee.
PRIOR_SYSTEMS_SHA256 = "43ded77ad07189cb78dbef20f72e2b9797710a81f22db9f665e7bafa024fa714"
ATLAS_SCRIPTS = (
    "atlas/atlas-3d-bootstrap.js",
    FALLBACK,
    "atlas/atlas-anatomy-index-v1.js",
    "atlas/atlas-guided-tour-v1.js",
    V4_RENDERER,
    SYSTEMS,
    "atlas/atlas-specimen-controller-v1.js",
    "atlas/atlas-sectioning-v1.js",
    "atlas/atlas-annotation-v1.js",
    "atlas/atlas-material-library-v1.js",
    "atlas/atlas-microscopy-v1.js",
    "atlas/atlas-context-recovery-v1.js",
    "atlas/atlas-specimen-ui-v1.js",
    "atlas/atlas-glb-loader-v1.js",
    "atlas/atlas-perf-monitor-v1.js",
    "atlas/atlas-specimen-context-v1.mjs",
    "atlas/atlas-learning-panel-v1.mjs",
    "atlas/atlas-specimen-generator-v1.mjs",
    "atlas/atlas-standard-features-v1.mjs",
    "atlas/atlas-visual-assets-v1.mjs",
    "atlas/atlas-pbr-textures-v1.mjs",
    "atlas/atlas-photo-textures-v1.mjs",
    "atlas/atlas-leaf-geometry.mjs",
    "atlas/atlas-observation-status-v1.js",
    "atlas/atlas-plate-explorer-v1.mjs",
    "atlas/atlas-structure-gallery-v1.mjs",
    "atlas/atlas-journey-v1.mjs",
)
SVG = "assets/education/infographics/chlorosis-pattern-check.svg"
PAGE = "atlas/index.html"
STYLE = "atlas/atlas-v5.css"
PLATE_STYLE = "atlas/atlas-plate-explorer-v1.css"
GALLERY_STYLE = "atlas/atlas-structure-gallery-v1.css"
PLATE_CONTENT = "atlas/data/atlas-plate-content-v1.json"
SPECIMEN_PAGE = "atlas/specimen/index.html"
SPECIMEN_VIEWER = "atlas/specimen/viewer.html"
# Exact unversioned landing produced for ba9dbeee and observed in production.
# The current shared shell has changed; stripping versions from the new page
# cannot reconstruct the installed landing.
PRIOR_PAGE_SHA256 = "94e0ac69ca84dd14c45665e3e4209e54fbb6e954e3b8b26534dd10dd77ba720e"
INDEX = "atlas/atlas-anatomy-index-v1.js"
EVIDENCE = "atlas/data/evidence-registry-v1.json"
VISUAL_MANIFEST = "atlas/assets/atlas-visual-manifest-v1.json"
VISUAL_PAYLOADS = (
    "atlas/assets/ATLAS-REF-WHOLE-PLANT-V02.webp.b64",
    "atlas/assets/ATLAS-REF-LEAF-ANATOMY-V03.webp.b64",
    "atlas/assets/ATLAS-REF-ROOT-ARCH-V03.webp.b64",
    "atlas/assets/ATLAS-REF-FLOWER-TRICHOME-V03.webp.b64",
    "atlas/assets/ANA-001-STEM-TRANSVERSE-V02.webp.b64",
    "atlas/assets/ANA-002-STEM-NODE-LONGITUDINAL-V03.webp.b64",
    "atlas/assets/ANA-003-ROOT-TRANSVERSE-V02.webp.b64",
    "atlas/assets/ANA-004-LEAF-TISSUE-BLOCK-V02.webp.b64",
    "atlas/assets/ANA-005-PISTILLATE-FLOWER-V02.webp.b64",
    "atlas/assets/ANA-006-MALE-FLOWER-POLLEN-V03.webp.b64",
    "atlas/assets/ANA-007-STIPULES-V01.webp.b64",
    "atlas/assets/ANA-008-PETIOLE-SECTION-V01.webp.b64",
    "atlas/assets/ANA-009-AXILLARY-BUD-V02.webp.b64",
    "atlas/assets/ANA-010-APICAL-MERISTEM-V01.webp.b64",
    "atlas/assets/ANA-011-XYLEM-PHLOEM-V01.webp.b64",
    "atlas/assets/ANA-012-OVARY-OVULE-V02.webp.b64",
    "atlas/assets/DEV-001-SEED-ACHENE-EMBRYO-V03.webp.b64",
    "atlas/assets/DEV-002-GERMINATION-SEQUENCE-V02.webp.b64",
    "atlas/assets/DEV-003-SEEDLING-EMERGENCE-V01.webp.b64",
    "atlas/assets/DEV-004-VEGETATIVE-STAGES-V03.webp.b64",
    "atlas/assets/DEV-005-FLOWERING-TRANSITION-PREFLOWER-V02.webp.b64",
    "atlas/assets/DEV-006-FLOWERING-WHOLE-PLANT-V02.webp.b64",
    "atlas/assets/DEV-007-SEED-DEVELOPMENT-V01.webp.b64",
    "atlas/assets/DEV-008-SENESCENCE-V02.webp.b64",
    "atlas/assets/PHY-001-PHOTOSYNTHESIS-V01.webp.b64",
    "atlas/assets/PHY-002-TRANSPIRATION-STOMATA-V01.webp.b64",
    "atlas/assets/PHY-003-VASCULAR-TRANSPORT-V01.webp.b64",
    "atlas/assets/PHY-004-ROOT-WATER-UPTAKE-V01.webp.b64",
    "atlas/assets/MIC-001-LEAF-CYSTOLITH-HAIRS-SECTION-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-001-SPIDER-MITES-THRIPS-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-002-POWDERY-MILDEW-BOTRYTIS-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-003-ROOT-STEM-ROT-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-004-RUSSET-MITE-OEDEMA-SYMPTOMS-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-005-NUTRIENT-DEFICIENCY-PATTERNS-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-006-DAMPING-OFF-COMPARISON-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-007-HEALTHY-SPECIMEN-TRAY-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DEV-009-POLLINATION-SEED-DEVELOPMENT-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DEV-010-SEEDLING-VEGETATIVE-SEQUENCE-PHOTOREAL-V01.webp.b64",
    "atlas/assets/MIC-002-TRICHOME-MATURATION-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-008-APHIDS-WHITEFLY-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-009-VASCULAR-WILT-SIGNS-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DIA-010-NUTRIENT-DEFICIENCY-LEAVES-PHOTOREAL-V01.webp.b64",
    "atlas/assets/ANA-013-ROOT-CROWN-TAPROOT-PHOTOREAL-V01.webp.b64",
    "atlas/assets/ANA-014-STEM-FIBER-HURD-PHOTOREAL-V01.webp.b64",
    "atlas/assets/MIC-003-STOMATA-LEAF-SECTION-PHOTOREAL-V01.webp.b64",
    "atlas/assets/DEV-011-SEED-GERMINATION-EMBRYO-PHOTOREAL-V01.webp.b64",
    "atlas/assets/ANA-015-FEMALE-MALE-HERMAPHRODITE-PHOTOREAL-V01.webp.b64",
    "atlas/assets/ANA-016-LEAF-ABSCISSION-NODE-PHOTOREAL-V01.webp.b64",
    "atlas/assets/ATLAS-REF-WHOLE-PLANT-ROOTS-GLASS-V01.webp.b64",
    "atlas/assets/ATLAS-REF-WHOLE-PLANT-ROOTS-BLOCK-V01.webp.b64",
    "atlas/assets/ANA-017-ROOT-SYSTEM-QUAD-V01.webp.b64",
    "atlas/assets/ANA-018-TAPROOT-QUAD-V01.webp.b64",
    "atlas/assets/ANA-019-ROOT-MACRO-QUAD-V01.webp.b64",
    "atlas/assets/ANA-020-APICAL-MERISTEM-QUAD-V01.webp.b64",
    "atlas/assets/ANA-021-MALE-PREFLOWER-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-022-FEMALE-PREFLOWER-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-023-WHOLE-MALE-PLANT-HABIT-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-024-WHOLE-FEMALE-PLANT-HABIT-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-025-OPENING-POLLEN-SACS-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-026-MONOECIOUS-NODE-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-027-SEEDED-FLOWER-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-028-UNSEEDED-FLOWER-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-029-MALE-FLOWER-DISSECTION-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-030-FEMALE-FLOWER-DISSECTION-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-031-SATIVA-TYPE-WHOLE-PLANT-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-032-SATIVA-TYPE-FAN-LEAF-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-033-SATIVA-TYPE-FLOWER-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-034-SATIVA-TYPE-NODE-AND-INTERNODE-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-035-SATIVA-TYPE-SEED-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-036-INDICA-TYPE-WHOLE-PLANT-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-037-INDICA-TYPE-FAN-LEAF-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-038-INDICA-TYPE-FLOWER-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-039-INDICA-TYPE-NODE-AND-INTERNODE-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-040-INDICA-TYPE-SEED-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-005-OPTIMAL-ENVIRONMENT-PHENOTYPE-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-006-COLD-AND-UV-ENVIRONMENT-PHENOTYPE-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-007-LOW-LIGHT-ENVIRONMENT-PHENOTYPE-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-008-DROUGHT-AND-LOW-NITROGEN-PHENOTYPE-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-009-BROAD-LEAF-GENOTYPE-WARM-ENVIRONMENT-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-010-NARROW-LEAF-GENOTYPE-WARM-ENVIRONMENT-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-011-BROAD-LEAF-GENOTYPE-COLD-ENVIRONMENT-GEMINI-V01.webp.b64",
    "atlas/assets/PHY-012-NARROW-LEAF-GENOTYPE-COLD-ENVIRONMENT-GEMINI-V01.webp.b64",
    "atlas/assets/MIC-004-TRICHOME-TYPES-SIMULATED-MICROGRAPH-GEMINI-V01.webp.b64",
    "atlas/assets/MIC-005-CAPITATE-STALKED-TRICHOME-SIMULATED-MICROGRAPH-GEMINI-V01.webp.b64",
    "atlas/assets/MIC-006-STOMATA-SURFACE-SIMULATED-MICROGRAPH-GEMINI-V01.webp.b64",
    "atlas/assets/MIC-007-STOMA-GUARD-CELLS-SIMULATED-MICROGRAPH-GEMINI-V01.webp.b64",
    "atlas/assets/MIC-008-POLLEN-GRAINS-SIMULATED-MICROGRAPH-GEMINI-V01.webp.b64",
    "atlas/assets/MIC-009-POLLEN-GRAINS-LIGHT-VIEW-SIMULATED-MICROGRAPH-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-012-TIMELAPSE-FRAME-GERMINATION-AND-EMERGENCE-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-013-TIMELAPSE-FRAME-SEEDLING-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-014-TIMELAPSE-FRAME-VEGETATIVE-GROWTH-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-015-TIMELAPSE-FRAME-PRE-FLOWERING-TRANSITION-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-016-TIMELAPSE-FRAME-EARLY-FLOWERING-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-017-TIMELAPSE-FRAME-PEAK-BLOOM-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-018-TIMELAPSE-FRAME-MATURITY-AND-SENESCENCE-START-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-019-TIMELAPSE-FRAME-LATE-SENESCENCE-GEMINI-V01.webp.b64",
    "atlas/assets/ANA-041-MONOECIOUS-STEM-FEMALE-ABOVE-MALE-BELOW-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-020-TIMELAPSE-EARLY-FRAME-GERMINATION-HOOK-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-021-TIMELAPSE-EARLY-FRAME-COTYLEDONS-OPEN-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-022-TIMELAPSE-EARLY-FRAME-FIRST-TRUE-LEAVES-GEMINI-V01.webp.b64",
    "atlas/assets/DEV-023-TIMELAPSE-EARLY-FRAME-YOUNG-SEEDLING-GEMINI-V01.webp.b64",
    "atlas/assets/ATLAS-REF-WHOLE-PLANT-ROOTS-WHITE-V01.webp.b64",
)
PHOTO_TEXTURE_MANIFEST = "atlas/assets/atlas-photo-textures-v1.json"
PHOTO_TEXTURE_PAYLOADS = (
    "atlas/assets/atlas-tex-flower-albedo.webp.b64",
    "atlas/assets/atlas-tex-flower-normal.webp.b64",
    "atlas/assets/atlas-tex-flower-roughness.webp.b64",
    "atlas/assets/atlas-tex-leaf-albedo.webp.b64",
    "atlas/assets/atlas-tex-leaf-normal.webp.b64",
    "atlas/assets/atlas-tex-leaf-roughness.webp.b64",
    "atlas/assets/atlas-tex-root-albedo.webp.b64",
    "atlas/assets/atlas-tex-root-normal.webp.b64",
    "atlas/assets/atlas-tex-root-roughness.webp.b64",
    "atlas/assets/atlas-tex-stem-albedo.webp.b64",
    "atlas/assets/atlas-tex-stem-normal.webp.b64",
    "atlas/assets/atlas-tex-stem-roughness.webp.b64",
)
LESSON_FILES = (
    "atlas/assets/atlas-closeups/01-root-system-reconstruction.webp",
    "atlas/assets/atlas-closeups/02-primary-root-reconstruction.webp",
    "atlas/assets/atlas-closeups/03-lateral-roots-reconstruction.webp",
    "atlas/assets/atlas-closeups/04-root-hairs-Arabidopsis-micrograph.webp",
    "atlas/assets/atlas-closeups/05-root-tip-comparative-micrograph.webp",
    "atlas/assets/atlas-closeups/06-main-stem-reconstruction.webp",
    "atlas/assets/atlas-closeups/07-lateral-branch-reconstruction.webp",
    "atlas/assets/atlas-closeups/08-stem-node-reconstruction.webp",
    "atlas/assets/atlas-closeups/09-internode-reconstruction.webp",
    "atlas/assets/atlas-closeups/10-axillary-bud-reconstruction.webp",
    "atlas/assets/atlas-closeups/11-shoot-apex-reconstruction.webp",
    "atlas/assets/atlas-closeups/12-internal-stem-Cannabis-micrograph.webp",
    "atlas/assets/atlas-closeups/13-fan-leaf-reconstruction.webp",
    "atlas/assets/atlas-closeups/14-leaflet-reconstruction.webp",
    "atlas/assets/atlas-closeups/15-leaf-serration-reconstruction.webp",
    "atlas/assets/atlas-closeups/16-leaf-venation-reconstruction.webp",
    "atlas/assets/atlas-closeups/17-petiole-reconstruction.webp",
    "atlas/assets/atlas-closeups/18-stipules-reconstruction.webp",
    "atlas/assets/atlas-closeups/19-stomata-bok-choy-micrograph.webp",
    "atlas/assets/atlas-closeups/20-internal-leaf-comparative-micrograph.webp",
    "atlas/assets/atlas-closeups/21-female-inflorescence-reconstruction.webp",
    "atlas/assets/atlas-closeups/22-individual-female-flower-reconstruction.webp",
    "atlas/assets/atlas-closeups/23-floral-bract-reconstruction.webp",
    "atlas/assets/atlas-closeups/24-stigmas-reconstruction.webp",
    "atlas/assets/atlas-closeups/25-sugar-leaf-reconstruction.webp",
    "atlas/assets/atlas-closeups/26-male-flowers-reconstruction.webp",
    "atlas/assets/atlas-closeups/27-pollen-grains-Cannabis-micrograph.webp",
    "atlas/assets/atlas-closeups/28-seed-achene-reconstruction.webp",
    "atlas/assets/atlas-closeups/29-capitate-stalked-Cannabis-micrograph.webp",
    "atlas/assets/atlas-closeups/30-sessile-Cannabis-micrograph.webp",
    "atlas/assets/atlas-closeups/31-bulbous-Cannabis-micrograph.webp",
    "atlas/assets/atlas-closeups/32-non-glandular-Cannabis-micrograph.webp",
    "atlas/atlas-structure-info-v1.mjs",
    "atlas/data/anatomy-registry-v1.json",
    "atlas/data/hotspots-v4.json",
)
PAYLOAD_PATHS = (*ATLAS_SCRIPTS, *LESSON_FILES, PAGE, STYLE, PLATE_STYLE, GALLERY_STYLE, PLATE_CONTENT, SPECIMEN_PAGE, SPECIMEN_VIEWER, EVIDENCE, SVG, VISUAL_MANIFEST, *VISUAL_PAYLOADS, PHOTO_TEXTURE_MANIFEST, *PHOTO_TEXTURE_PAYLOADS)
SHELL_FILES = (
    "scripts/apply-sitewide-header.mjs",
    "scripts/lib/sitewide-header-template-v6.mjs",
    "scripts/lib/sitewide-header-template.mjs",
    "scripts/lib/sitewide-footer-template-v6.mjs",
    "scripts/lib/sitewide-content-density-v1.mjs",
    "scripts/lib/sitewide-visual-repair-v2.mjs",
    "scripts/lib/wordpress-safe-inline-script.mjs",
    "site/wordpress/assets/responsive-layout-v1.css",
    "site/wordpress/assets/sitewide-ux-polish-v1.css",
)
SHA = re.compile(r"[0-9a-f]{40}")
MAX_PAYLOAD_FILE = 2 * 1024 * 1024  # WebP .b64 plate payloads exceed 512KiB
MANIFEST = ".dtf-atlas-patch.json"


def git(repo: Path, *args: str) -> bytes:
    return subprocess.check_output(["git", "-C", str(repo), *args])


def exact_commit(repo: Path, revision: str) -> str:
    if not SHA.fullmatch(revision):
        raise ValueError("expected a full lowercase Git commit SHA")
    if git(repo, "rev-parse", "--verify", revision + "^{commit}").decode().strip() != revision:
        raise ValueError("resolved commit identity mismatch")
    return revision


def tracked_file(repo: Path, revision: str, path: str) -> bytes:
    records = git(repo, "ls-tree", "-z", revision, "--", path).split(b"\0")
    if len(records) != 2 or not records[0]:
        raise ValueError(f"expected exactly one tracked file: {path}")
    entry, name = records[0].split(b"\t", 1)
    mode, kind, blob = entry.split()
    if name.decode() != path or mode != b"100644" or kind != b"blob":
        raise ValueError(f"not a regular tracked file: {path}")
    size = int(git(repo, "cat-file", "-s", blob.decode()))
    if not 0 < size <= MAX_PAYLOAD_FILE:
        raise ValueError(f"invalid file size: {path}")
    return git(repo, "cat-file", "blob", blob.decode())


def tools_pin(thc: Path, revision: str) -> str:
    lines = tracked_file(thc, revision, TOOLS_PIN).decode().splitlines()
    repos = [line.removeprefix("repository=") for line in lines if line.startswith("repository=")]
    commits = [line.removeprefix("commit=") for line in lines if line.startswith("commit=")]
    if repos != ["dtfgenetics/Tools"] or len(commits) != 1 or not SHA.fullmatch(commits[0]):
        raise ValueError("invalid canonical Tools mirror pin")
    return commits[0]


def versioned_urls(path: str, script: bytes) -> tuple[bytes, bytes]:
    bare = b'src="/' + path.encode() + b'"'
    revision = hashlib.sha256(script).hexdigest()[:16].encode()
    return bare, bare[:-1] + b'?v=' + revision + b'"'


def require_versioned_landing(page: bytes, scripts: dict[str, bytes]) -> None:
    for path, label in ((INDEX, "Anatomy Index"), (SYSTEMS, "Systems script")):
        bare, versioned = versioned_urls(path, scripts[path])
        if page.count(versioned) != 1 or page.count(bare[:-1]) != 1:
            raise ValueError(f"Atlas landing must reference the exact versioned {label} once")


def atlas_style_ref(stylesheet: bytes) -> tuple[bytes, bytes]:
    bare = b'href="/' + STYLE.encode() + b'"'
    version = hashlib.sha256(stylesheet).hexdigest()[:16].encode()
    return bare, bare[:-1] + b'?v=' + version + b'"'


def require_versioned_style(page: bytes, stylesheet: bytes) -> None:
    bare, versioned = atlas_style_ref(stylesheet)
    if page.count(versioned) != 1 or page.count(bare[:-1]) != 1:
        raise ValueError("Atlas landing must reference the exact versioned stylesheet once")


def render_page(thc: Path, revision: str, source: bytes, scripts: dict[str, bytes]) -> bytes:
    require_versioned_landing(source, scripts)
    # Older canonical sources still use a bare link. Transform only that
    # exact link, never a stale versioned URL or a second stylesheet link.
    bare, versioned = atlas_style_ref(scripts[STYLE])
    if source.count(bare) == 1:
        source = source.replace(bare, versioned)
    require_versioned_style(source, scripts[STYLE])
    with tempfile.TemporaryDirectory(prefix="atlas-landing-shell-") as root:
        workspace = Path(root)
        for rel in SHELL_FILES:
            target = workspace / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(tracked_file(thc, revision, rel))
        page = workspace / "release" / PAGE
        page.parent.mkdir(parents=True)
        page.write_bytes(source)
        env = {
            **os.environ,
            "DTF_RESPONSIVE_LAYOUT_CSS": str(workspace / SHELL_FILES[-2]),
            "DTF_SITEWIDE_UX_POLISH_CSS": str(workspace / SHELL_FILES[-1]),
        }
        for args in ([], ["--check"]):
            subprocess.run(["node", SHELL_FILES[0], "release", *args], cwd=workspace,
                           env=env, stdout=subprocess.PIPE, check=True)
        output = page.read_bytes()
    if (len(output) > MAX_PAYLOAD_FILE
            or b'data-dtf-shell="header-v6"' not in output or b'data-dtf-shell="footer-v6"' not in output):
        raise ValueError("Rendered Atlas landing exceeds release limits or lost its expected shell or script")
    require_versioned_landing(output, scripts)
    require_versioned_style(output, scripts[STYLE])
    return output


def prepare(thc: Path, revision: str, tools: Path) -> tuple[dict, dict[str, bytes]]:
    revision = exact_commit(thc, revision)
    canonical = exact_commit(tools, tools_pin(thc, revision))
    payload = {path: tracked_file(thc, revision, MIRROR_ROOT + path) for path in PAYLOAD_PATHS}
    for path in (*ATLAS_SCRIPTS, *LESSON_FILES, PAGE, STYLE, SPECIMEN_PAGE, EVIDENCE):
        if payload[path] != tracked_file(tools, canonical, MIRROR_ROOT + path):
            raise ValueError(f"canonical Tools bytes do not match the THC mirror: {path}")
    if b"bindTextInspector" not in payload[ATLAS_SCRIPTS[0]]:
        raise ValueError("candidate does not contain the repaired text inspector")
    v4 = payload[V4_RENDERER]
    if not all(marker in v4 for marker in (b"contextLost", b"webglcontextrestored", b"controls.minDistance")):
        raise ValueError("candidate does not contain the V4 graphics recovery and bounded zoom")
    if not re.search(rb"<svg(?:\s|>)", payload[SVG][:1024]):
        raise ValueError("chlorosis illustration is not SVG")
    payload[PAGE] = render_page(thc, revision, payload[PAGE], payload)
    manifest = {
        "schemaVersion": 1,
        "purpose": "dtfseeds-atlas-runtime-patch-review",
        "sourceRevision": revision,
        "canonicalToolsRevision": canonical,
        "files": {
            path: {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
            for path, data in sorted(payload.items())
        },
    }
    manifest["files"][PAGE]["previousSha256"] = PRIOR_PAGE_SHA256
    manifest["files"][SYSTEMS]["previousSha256"] = PRIOR_SYSTEMS_SHA256
    return manifest, payload


def write_archive(out: Path, manifest: dict, payload: dict[str, bytes]) -> None:
    if set(payload) != set(PAYLOAD_PATHS):
        raise ValueError("Atlas patch has unexpected payload paths")
    out.parent.mkdir(parents=True, exist_ok=True)
    # Temporary output avoids leaving a partial archive if packaging fails.
    with tempfile.NamedTemporaryFile(dir=out.parent, delete=False) as f:
        temp = Path(f.name)
    try:
        with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_STORED) as archive:
            for path in sorted(payload):
                archive.writestr(zipfile.ZipInfo(path), payload[path])
            archive.writestr(zipfile.ZipInfo(MANIFEST), json.dumps(manifest, sort_keys=True, indent=2) + "\n")
        temp.replace(out)
    finally:
        temp.unlink(missing_ok=True)


def verify_archive(out: Path, manifest: dict, payload: dict[str, bytes]) -> None:
    with zipfile.ZipFile(out) as archive:
        if sorted(archive.namelist()) != sorted((*PAYLOAD_PATHS, MANIFEST)):
            raise ValueError("Atlas archive paths do not exactly match the exact Atlas release scope")
        expected_manifest = (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode()
        if archive.getinfo(MANIFEST).file_size != len(expected_manifest) or archive.read(MANIFEST) != expected_manifest:
            raise ValueError("Atlas archive provenance or checksums do not match")
        for path, expected in payload.items():
            if archive.getinfo(path).file_size != len(expected) or archive.read(path) != expected:
                raise ValueError(f"Atlas archive contents differ: {path}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision")
    parser.add_argument("archive", type=Path)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--tools-repo", type=Path)
    parser.add_argument("--print-tools-pin", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    try:
        if args.print_tools_pin:
            print(tools_pin(args.repo, exact_commit(args.repo, args.revision)))
            return
        if not args.tools_repo:
            parser.error("--tools-repo is required to verify the canonical scripts")
        manifest, payload = prepare(args.repo, args.revision, args.tools_repo)
        if not args.verify_only:
            write_archive(args.archive, manifest, payload)
        verify_archive(args.archive, manifest, payload)
        with args.archive.open("rb") as f:
            archive_sha = hashlib.file_digest(f, "sha256").hexdigest()
        print(json.dumps({"archiveBytes": args.archive.stat().st_size, "archiveSha256": archive_sha, **manifest}, sort_keys=True))
    except (ValueError, OSError, subprocess.CalledProcessError, zipfile.BadZipFile) as error:
        raise SystemExit(str(error)) from None


if __name__ == "__main__":
    main()
