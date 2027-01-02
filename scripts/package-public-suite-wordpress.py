#!/usr/bin/env python3
"""Build an allowlisted DTFSeeds public-app archive for WordPress-mediated deployment.

The package intentionally excludes the WordPress-owned root and direct /learn/ routes so a
static suite deployment cannot recreate the shadowing incident fixed on 2026-08-21.
Dtf420 child routes are built from a pinned source revision, verified against a reviewed
cross-repository ownership contract, and staged below /dtf-content-overlay/ for a later
atomic promotion step. The transactional publisher therefore never receives direct
ownership of /learn/, /community/, /games/, or the site root.
Registered local static game routes are derived from the canonical public-app registry.
Reviewed external game contracts are rebuilt from pinned commits into the release tree
so generated bundles remain out of source control while deployment stays reproducible.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile
from wordpress_suite_registry_patch import registered_local_static_apps
from directory_artwork_scope import directory_artwork_paths

if len(sys.argv) != 3:
    raise SystemExit("usage: package-public-suite-wordpress.py RELEASE_DIR OUTPUT_ZIP")

root = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
repo_root = Path(__file__).resolve().parents[1]
if not root.is_dir():
    raise SystemExit(f"release directory not found: {root}")

# Build the reviewed Dtf420 child-route export into an isolated staging namespace.
# Direct WordPress-owned paths remain forbidden below when the archive is assembled.
subprocess.run(
    [sys.executable, str(repo_root / "scripts" / "stage-dtf420-static-overlay.py"), str(root)],
    check=True,
)

overlay_manifest_path = root / "dtf-content-overlay" / "overlay-manifest.json"
if not overlay_manifest_path.is_file() or overlay_manifest_path.stat().st_size == 0:
    raise SystemExit("Dtf420 overlay staging did not produce overlay-manifest.json")
overlay_manifest = json.loads(overlay_manifest_path.read_text())
if overlay_manifest.get("canonicalOrigin") != "https://dtfseeds.com":
    raise SystemExit("Dtf420 staged overlay has the wrong canonical origin")
if overlay_manifest.get("repository") != "dtfgenetics/Dtf420":
    raise SystemExit("Dtf420 staged overlay has the wrong source repository")
if not str(overlay_manifest.get("commit") or "").isalnum() or len(str(overlay_manifest.get("commit") or "")) != 40:
    raise SystemExit("Dtf420 staged overlay does not record a 40-character source revision")


def apply_sitewide_shell_to_external_game(destination: Path) -> None:
    shell_script = repo_root / "scripts" / "apply-sitewide-header.mjs"
    if not shell_script.is_file():
        raise SystemExit(f"sitewide shell script is missing: {shell_script}")
    subprocess.run(
        ["node", str(shell_script), str(destination)],
        cwd=repo_root,
        check=True,
    )
    subprocess.run(
        ["node", str(shell_script), str(destination), "--check"],
        cwd=repo_root,
        check=True,
    )
    index = destination / "index.html"
    html = index.read_text() if index.is_file() else ""
    required_markers = (
        'data-dtf-shell="header-v6"',
        'data-dtf-sitewide-header="canonical-five-v1"',
        'data-dtf-shell="footer-v6"',
        'data-dtf-sitewide-footer="canonical-eight-v1"',
        'id="dtf-responsive-layout-v1"',
        'id="dtf-sitewide-ux-polish-v1"',
    )
    missing = [marker for marker in required_markers if marker not in html]
    if missing:
        raise SystemExit(
            f"external game shell reconciliation failed for {destination}: "
            + ", ".join(missing)
        )


def parse_revision_file(path: Path) -> dict[str, str]:
    if not path.is_file():
        raise SystemExit(f"external game source revision missing: {path}")
    values: dict[str, str] = {}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep:
            raise SystemExit(f"malformed source revision line in {path}: {line!r}")
        values[key.strip()] = value.strip()
    return values


def stage_external_game(contract_path: Path) -> dict[str, str]:
    contract = json.loads(contract_path.read_text())
    if contract.get("status") not in {"release-candidate", "ready-to-package"}:
        raise SystemExit(f"external game contract is not promotable: {contract_path.name}")
    route = str(contract.get("route") or "")
    repository = str(contract.get("repository") or "")
    if not route.startswith("/games/") or not route.endswith("/") or route.count("/") != 3:
        raise SystemExit(f"unsafe external game route in {contract_path.name}: {route!r}")
    if not repository.startswith("dtfgenetics/"):
        raise SystemExit(f"unsafe external game repository in {contract_path.name}: {repository!r}")
    target = route.strip("/")
    revision_path = repo_root / "site" / "public-route-patch" / target / "source-revision.txt"
    revision = parse_revision_file(revision_path)
    if revision.get("repository") != repository:
        raise SystemExit(f"external game repository/source pin mismatch for {target}")
    commit = revision.get("commit", "")
    if len(commit) != 40 or any(ch not in "0123456789abcdef" for ch in commit):
        raise SystemExit(f"invalid pinned commit for {target}: {commit!r}")
    if revision.get("route") != route:
        raise SystemExit(f"external game route/source pin mismatch for {target}")

    with tempfile.TemporaryDirectory(prefix=f"dtf-{contract['id']}-") as temp:
        checkout = Path(temp) / "repo"
        subprocess.run(["git", "init", str(checkout)], check=True)
        subprocess.run(["git", "-C", str(checkout), "remote", "add", "origin", f"https://github.com/{repository}.git"], check=True)
        subprocess.run(["git", "-C", str(checkout), "fetch", "--depth=1", "origin", commit], check=True)
        subprocess.run(["git", "-C", str(checkout), "checkout", "--detach", "FETCH_HEAD"], check=True)
        actual = subprocess.check_output(["git", "-C", str(checkout), "rev-parse", "HEAD"], text=True).strip()
        if actual != commit:
            raise SystemExit(f"external game checkout drift for {target}: expected {commit}, got {actual}")

        subprocess.run(["npm", "install", "--ignore-scripts"], cwd=checkout, check=True)
        subprocess.run(["npm", "test"], cwd=checkout, check=True)
        package_json_path = checkout / "package.json"
        package_json = json.loads(package_json_path.read_text()) if package_json_path.is_file() else {}
        package_scripts = package_json.get("scripts") if isinstance(package_json.get("scripts"), dict) else {}
        if "validate:ui" in package_scripts:
            subprocess.run(["npm", "run", "validate:ui"], cwd=checkout, check=True)
        subprocess.run(["npm", "run", "build"], cwd=checkout, check=True)
        subprocess.run(["npm", "run", "validate:release"], cwd=checkout, check=True)

        dist = checkout / "dist"
        if not (dist / "index.html").is_file():
            raise SystemExit(f"external game build did not produce index.html: {target}")
        destination = root / target
        if destination.exists():
            shutil.rmtree(destination)
        shutil.copytree(dist, destination)
        shutil.copy2(revision_path, destination / "source-revision.txt")
        # Canonical external builds intentionally do not carry the DTFSeeds global
        # shell. Reapply it after restaging so production packaging cannot overwrite
        # the shell-wrapped public-suite artifact with raw external HTML.
        apply_sitewide_shell_to_external_game(destination)

    return {
        "id": str(contract["id"]),
        "target": target,
        "route": route,
        "repository": repository,
        "commit": commit,
        "artifact": str(contract.get("artifact") or ""),
    }


external_contracts_dir = repo_root / "site" / "deployment" / "external-games"
external_games: list[dict[str, str]] = []
if external_contracts_dir.is_dir():
    for contract_path in sorted(external_contracts_dir.glob("*.json")):
        external_games.append(stage_external_game(contract_path))
external_targets = [game["target"] for game in external_games]
if len(external_targets) != len(set(external_targets)):
    raise SystemExit("duplicate external game deployment targets")

allowed = [
    "dtf-build.json",
    "sitemap.xml",
    "data/research/evidence/latest.json",
    "games/index.html",
    "games/assets/high-land-board-hub-720.webp",
    "games/dtf-route.css",
    "games/dtf-shell.css",
    "games/high-land",
    "games/high-iq",
    "games/high-life",
    "games/grower-conversations",
    "games/seed-man-platformer",
    "games/protect-the-plants",
    "games/bud-or-bluff",
    "games/strain-showdown",
    "games/terpocalypse",
    "games/phenoquest",
    "games/strain-match",
    "games/lost-in-the-terps",
    "games/weedopolis",
    "games/crossword",
    "games/who-took-it",
    "growlens",
    "thc-grow-doc",
    "tools",
    "projects",
    "puzzles",
    "atlas",
    "terpene-atlas",
    "ph-meter",
    "tds-meter",
    "vpd-chart",
    "ppfd-chart",
    "unit-converter",
    "dilution-calculator",
    "root-zone-temperature",
    "plant-growth-tracker",
    "photoperiod-planner",
    "co2-ventilation",
    "substrate-calculator",
    "dry-cure-lab",
    "environment-control",
    "dew-point",
    "dryback-lab",
    "fertigation-lab",
    "water-quality-lab",
    "ipm-scout",
    "grow-planner",
    "breeder-pedigree",
    "applied-learning",
    "assets/images/atlas",
    "assets/education/infographics/chlorosis-pattern-check.svg",
    "assets/.htaccess",
    "assets/project-os-release-fingerprint.json",
    "assets/thc-measurement-journal-v1.js",
    "assets/thc-tool-suite-v1.js",
    "assets/thc-tool-suite-v1.css",
    "assets/thc-cultivation-data-bridge-v1.mjs",
    "assets/thc-cultivation-data-core-v1.mjs",
    "assets/thc-cultivation-data-store-v1.mjs",
    "assets/thc-cultivation-data-ui-v1.mjs",
    "assets/thc-cultivation-math-v1.mjs",
    "assets/thc-chemistry-formula-v1.mjs",
    "assets/thc-fertigation-compatibility-v1.mjs",
    "assets/thc-fertigation-solver-v1.mjs",
    "assets/thc-fertigation-audit-v1.mjs",
    "assets/thc-history-core-v1.mjs",
    "assets/thc-light-lab-math-v1.mjs",
    "assets/thc-light-lab-device-policy-v1.mjs",
    "assets/thc-light-lab-browser-calibration-v1.mjs",
    "assets/thc-light-lab-calibration-session-v1.mjs",
    "assets/thc-light-lab-calibration-ui-v1.mjs",
    "assets/thc-light-lab-external-meter-ui-v1.mjs",
    "assets/thc-light-lab-external-meter-v1.mjs",
    "assets/thc-light-lab-navigation-v1.mjs",
    "assets/thc-light-lab-optical-v1.mjs",
    "assets/thc-light-lab-shell-v1.css",
    "assets/thc-light-lab-guided-map-v1.mjs",
    "assets/thc-light-lab-guided-map-ui-v1.mjs",
    "assets/thc-light-lab-history-db-v1.mjs",
    "assets/thc-light-lab-reading-v1.mjs",
    "assets/thc-native-light-import-v1.mjs",
    "assets/thc-light-lab-native-ambient-v1.js",
    "assets/thc-live-data-core-v1.mjs",
    "assets/thc-live-tool-adapter-v1.mjs",
    "assets/thc-image-measurement-v1.mjs",
    "assets/thc-irrigation-event-detection-v1.mjs",
    "assets/thc-light-transition-v1.mjs",
    "assets/thc-solar-time-v1.mjs",
    "assets/thc-measurement-core-v1.mjs",
    "assets/thc-meter-core-v1.mjs",
    "assets/thc-provider-client-v1.mjs",
    "assets/thc-research-evidence-v1.mjs",
    "assets/thc-reviewed-evidence-v1.mjs",
    "assets/thc-solution-irrigation-core-v1.mjs",
    "assets/thc-telemetry-alert-board-v1.mjs",
    "assets/thc-telemetry-dashboard-core-v1.mjs",
    "assets/thc-telemetry-dashboard-v1.mjs",
    "assets/thc-telemetry-rules-core-v1.mjs",
    "assets/thc-timeseries-chart-v1.mjs",
    "assets/thc-timeseries-core-v1.mjs",
    "assets/thc-workflow-core-v1.mjs",
    "assets/breeder-pedigree-graph-v1.js",
    "assets/vendor",
    "dtf-content-overlay",
]
for target in external_targets:
    if target not in allowed:
        allowed.append(target)

public_apps_path = repo_root / "site" / "deployment" / "public-apps.json"
public_apps = json.loads(public_apps_path.read_text())
registered_local_game_targets: list[str] = []
for app in public_apps.get("apps", []):
    source = str(app.get("sourcePath") or "").rstrip("/")
    route = str(app.get("route") or "")
    if (
        app.get("repository") == "dtfgenetics/Thc"
        and app.get("runtime") == "static"
        and app.get("status") == "ready-to-package"
        and source.startswith("site/public-route-patch/games/")
        and route.startswith("/games/")
        and route.endswith("/")
    ):
        target = route.strip("/")
        if target.count("/") != 1 or not target.startswith("games/"):
            raise SystemExit(f"unsafe registered local game route: {route}")
        registered_local_game_targets.append(target)
        if target not in allowed:
            allowed.append(target)

if len(registered_local_game_targets) != len(set(registered_local_game_targets)):
    raise SystemExit("duplicate registered local game targets in public-app registry")

required = [
    "dtf-build.json",
    "sitemap.xml",
    "data/research/evidence/latest.json",
    "ph-meter/index.html",
    "tds-meter/index.html",
    "vpd-chart/index.html",
    "ppfd-chart/index.html",
    "unit-converter/index.html",
    "dilution-calculator/index.html",
    "root-zone-temperature/index.html",
    "plant-growth-tracker/index.html",
    "photoperiod-planner/index.html",
    "co2-ventilation/index.html",
    "substrate-calculator/index.html",
    "dry-cure-lab/index.html",
    "environment-control/index.html",
    "dew-point/index.html",
    "dryback-lab/index.html",
    "fertigation-lab/index.html",
    "water-quality-lab/index.html",
    "ipm-scout/index.html",
    "grow-planner/index.html",
    "breeder-pedigree/index.html",
    "applied-learning/index.html",
    "applied-learning/app.js",
    "applied-learning/styles.css",
    "applied-learning/data.json",
    "applied-learning/source-revision.txt",
    "games/index.html",
    "games/assets/high-land-board-hub-720.webp",
    "games/dtf-shell.css",
    "games/high-land/index.html",
    "games/high-land/play/index.html",
    "games/high-iq/index.html",
    "games/high-iq/app.js",
    "games/high-iq/app-v3.js",
    "games/high-iq/game-core.mjs",
    "games/high-iq/high-iq.css",
    "games/high-iq/high-iq-v3.css",
    "games/high-iq/data/manifest.json",
    "games/high-iq/data/questions-001-010.v2.2.json",
    "games/high-iq/data/questions-011-020.v2.2.json",
    "games/high-iq/data/questions-021-030.v2.2.json",
    "games/high-iq/data/questions-031-040.v2.2.json",
    "games/high-iq/data/questions-041-050.v2.2.json",
    "games/high-iq/data/questions-051-060.v2.2.json",
    "games/high-iq/data/questions-061-070.v2.2.json",
    "games/high-iq/data/questions-071-080.v2.2.json",
    "games/high-iq/data/sources-001-025.v2.2.json",
    "games/high-iq/data/sources-026-050.v2.2.json",
    "games/high-life/index.html",
    "games/grower-conversations/index.html",
    "games/seed-man-platformer/index.html",
    "games/protect-the-plants/index.html",
    "games/protect-the-plants/api.php",
    "games/protect-the-plants/presence.php",
    "games/protect-the-plants/gameplay-v3.js",
    "games/protect-the-plants/gameplay-v3.css",
    "games/bud-or-bluff/index.html",
    "games/bud-or-bluff/app-v2.js",
    "games/bud-or-bluff/styles.css",
    "games/bud-or-bluff/v2.css",
    "games/bud-or-bluff/api-v2.php",
    "games/strain-showdown/index.html",
    "games/strain-showdown/app.js",
    "games/strain-showdown/engine.mjs",
    "games/strain-showdown/styles.css",
    "games/strain-showdown/data/families.json",
    "games/strain-showdown/data/roster/kush.json",
    "games/strain-showdown/data/roster/haze.json",
    "games/strain-showdown/data/roster/skunk.json",
    "games/strain-showdown/data/roster/gas.json",
    "games/strain-showdown/data/roster/cookies.json",
    "games/strain-showdown/data/roster/fruit.json",
    "games/strain-showdown/data/roster/purple.json",
    "games/strain-showdown/data/roster/frost.json",
    "games/terpocalypse/index.html",
    "games/terpocalypse/main.js",
    "games/terpocalypse/game-data.js",
    "games/terpocalypse/styles.css",
    "games/phenoquest/index.html",
    "games/phenoquest/game.js",
    "games/phenoquest/lineage-runtime.js",
    "games/phenoquest/style.css",
    "games/phenoquest/build-meta.json",
    "games/strain-match/index.html",
    "games/strain-match/app.js",
    "games/strain-match/strain-match.css",
    "games/strain-match/data/decks.json",
    "games/lost-in-the-terps/index.html",
    "games/lost-in-the-terps/app.js",
    "games/lost-in-the-terps/terps.css",
    "games/lost-in-the-terps/data/puzzles.json",
    "games/weedopolis/index.html",
    "games/crossword/index.html",
    "games/who-took-it/index.html",
    "growlens/index.html",
    "thc-grow-doc/index.html",
    "thc-grow-doc/api/visual-observations.php",
    "tools/index.html",
    "projects/index.html",
    "puzzles/current.json",
    "atlas/index.html",
    "atlas/.htaccess",
    "atlas/assets/THC-ENC-068_Stomata_Guard_Cells_and_Gas_Exchange.jpg",
    "atlas/assets/THC-ENC-041_Root_Tip_Development_and_Functional_Zones.jpg",
    "atlas/assets/THC-ENC-001_VIS-07_Trichomes_on_Cannabis_Surfaces_v3.0.0.jpg",
    "atlas/assets/THC-ENC-001_VIS-06_Achene_Embryo_Germination_v3.0.0.jpg",
    "atlas/assets/THC-ENC-001_VIS-05_Reproductive_Structures_v3.0.0.jpg",
    "atlas/assets/THC-ENC-001_VIS-03_Nodes_Internodes_Branching_v3.0.0.jpg",
    "atlas/atlas-v5.css",
    "atlas/atlas-anatomy-index-v1.js",
    "atlas/atlas-guided-tour-v1.js",
    "atlas/atlas-v3.js",
    "atlas/atlas-3d.js",
    "atlas/atlas-3d-bootstrap.js",
    "atlas/atlas-performance-governor.js",
    "atlas/atlas-3d-v4.js",
    "atlas/atlas-specimen-context-v1.mjs",
    "atlas/atlas-learning-panel-v1.mjs",
    "atlas/atlas-specimen-generator-v1.mjs",
    "atlas/atlas-standard-features-v1.mjs",
    "atlas/atlas-visual-assets-v1.mjs",
    "atlas/atlas-pbr-textures-v1.mjs",
    "atlas/assets/atlas-visual-manifest-v1.json",
    "atlas/module.js",
    "atlas/data/systems.json",
    "atlas/data/hotspots-v4.json",
    "atlas/models/model-manifest-v4.json",
    "terpene-atlas/index.html",
    "terpene-atlas/terpene-atlas-v1.css",
    "terpene-atlas/terpene-atlas-v1.js",
    "terpene-atlas/data/terpene-catalog-v1.json",
    "terpene-atlas/data/sources-v1.json",
    "terpene-atlas/data/population-summary-v1.json",
    "terpene-atlas/data/sample-profiles-v1.json",
    "terpene-atlas/data/terpene-schema-v1.json",
    "terpene-atlas/data/identity-audit-v1.json",
    "terpene-atlas/data/analyte-normalization-v1.json",
    "atlas/leaf-module/index.html",
    "atlas/root-system/index.html",
    "atlas/root-system/rhizosphere/index.html",
    "atlas/downloads/index.html",
    "assets/images/atlas/root-system/rhizosphere-microbe-interaction.svg",
    "assets/education/infographics/chlorosis-pattern-check.svg",
    "assets/.htaccess",
    "assets/project-os-release-fingerprint.json",
    "assets/thc-measurement-journal-v1.js",
    "assets/thc-tool-suite-v1.js",
    "assets/thc-tool-suite-v1.css",
    "assets/thc-cultivation-data-bridge-v1.mjs",
    "assets/thc-cultivation-data-core-v1.mjs",
    "assets/thc-cultivation-data-store-v1.mjs",
    "assets/thc-cultivation-data-ui-v1.mjs",
    "assets/thc-cultivation-math-v1.mjs",
    "assets/thc-fertigation-compatibility-v1.mjs",
    "assets/thc-fertigation-solver-v1.mjs",
    "assets/thc-history-core-v1.mjs",
    "assets/thc-light-lab-math-v1.mjs",
    "assets/thc-light-lab-device-policy-v1.mjs",
    "assets/thc-light-lab-browser-calibration-v1.mjs",
    "assets/thc-light-lab-calibration-session-v1.mjs",
    "assets/thc-light-lab-calibration-ui-v1.mjs",
    "assets/thc-light-lab-external-meter-ui-v1.mjs",
    "assets/thc-light-lab-external-meter-v1.mjs",
    "assets/thc-light-lab-navigation-v1.mjs",
    "assets/thc-light-lab-optical-v1.mjs",
    "assets/thc-light-lab-shell-v1.css",
    "assets/thc-light-lab-guided-map-v1.mjs",
    "assets/thc-light-lab-guided-map-ui-v1.mjs",
    "assets/thc-light-lab-history-db-v1.mjs",
    "assets/thc-light-lab-reading-v1.mjs",
    "assets/thc-native-light-import-v1.mjs",
    "assets/thc-light-lab-native-ambient-v1.js",
    "assets/thc-live-data-core-v1.mjs",
    "assets/thc-live-tool-adapter-v1.mjs",
    "assets/thc-image-measurement-v1.mjs",
    "assets/thc-irrigation-event-detection-v1.mjs",
    "assets/thc-light-transition-v1.mjs",
    "assets/thc-solar-time-v1.mjs",
    "assets/thc-measurement-core-v1.mjs",
    "assets/thc-meter-core-v1.mjs",
    "assets/thc-provider-client-v1.mjs",
    "assets/thc-research-evidence-v1.mjs",
    "assets/thc-reviewed-evidence-v1.mjs",
    "assets/thc-solution-irrigation-core-v1.mjs",
    "assets/thc-telemetry-alert-board-v1.mjs",
    "assets/thc-telemetry-dashboard-core-v1.mjs",
    "assets/thc-telemetry-dashboard-v1.mjs",
    "assets/thc-telemetry-rules-core-v1.mjs",
    "assets/thc-timeseries-chart-v1.mjs",
    "assets/thc-timeseries-core-v1.mjs",
    "assets/thc-workflow-core-v1.mjs",
    "assets/breeder-pedigree-graph-v1.js",
    "assets/vendor/cytoscape-3.34.3.min.js",
    "assets/vendor/cytoscape-3.34.3.LICENSE.txt",
    "assets/vendor/papaparse-5.7.0.min.js",
    "assets/vendor/uplot-1.6.32.min.js",
    "assets/vendor/uplot-1.6.32.min.css",
    "dtf-content-overlay/overlay-manifest.json",
    "dtf-content-overlay/favicon",
    "dtf-content-overlay/learn/academy/index.html",
    "dtf-content-overlay/learn/atlas/seed-germination/seed-anatomy/index.html",
    "dtf-content-overlay/learn/cultivation-science/outdoor-site-and-sun-mapping/index.html",
    "dtf-content-overlay/learn/glossary/index.html",
    "dtf-content-overlay/learn/plant-health/two-spotted-spider-mite/index.html",
    "dtf-content-overlay/learn/sops/ph-meter-calibration-and-measurement/index.html",
    "dtf-content-overlay/learn/symptoms/lower-leaf-yellowing/index.html",
    "dtf-content-overlay/learn/tools/plant-health-intake/index.html",
    "dtf-content-overlay/community/grow-offs/solo-cup-grow-off/index.html",
    "dtf-content-overlay/games/seed-ascent/index.html",
    "dtf-content-overlay/seed-ascent.html",
    "dtf-content-overlay/seed-ascent/engine.js",
]
# The existing app packager admits exact approved image files only.
for artwork_path in directory_artwork_paths(repo_root, root):
    if artwork_path not in allowed:
        allowed.append(artwork_path)
    if artwork_path not in required:
        required.append(artwork_path)
for target in registered_local_static_apps(repo_root):
    if target not in allowed:
        allowed.append(target)
    if f"{target}/index.html" not in required:
        required.append(f"{target}/index.html")
for target in registered_local_game_targets:
    index_path = f"{target}/index.html"
    if index_path not in required:
        required.append(index_path)
for target in external_targets:
    for rel in (f"{target}/index.html", f"{target}/source-revision.txt"):
        if rel not in required:
            required.append(rel)

for rel in required:
    path = root / rel
    if not path.is_file() or path.stat().st_size == 0:
        raise SystemExit(f"required deploy file missing or empty: {rel}")

for forbidden in ["index.html", "learn/index.html", "blog/index.html"]:
    if forbidden in allowed:
        raise SystemExit(f"forbidden WordPress-owned route entered allowlist: {forbidden}")

files: dict[str, dict[str, int | str]] = {}


def add_file(path: Path, rel: str) -> None:
    pure = PurePosixPath(rel)
    if pure.is_absolute() or ".." in pure.parts or rel.startswith("./"):
        raise SystemExit(f"unsafe archive path: {rel}")
    st = path.lstat()
    if stat.S_ISLNK(st.st_mode):
        raise SystemExit(f"symlinks are not permitted in public suite archive: {rel}")
    if not stat.S_ISREG(st.st_mode):
        raise SystemExit(f"non-regular archive entry rejected: {rel}")
    data = path.read_bytes()
    files[rel] = {"size": len(data), "sha256": hashlib.sha256(data).hexdigest()}


for item in allowed:
    src = root / item
    if not src.exists():
        raise SystemExit(f"allowlisted release path missing: {item}")
    if src.is_file():
        add_file(src, item)
    elif src.is_dir():
        for path in sorted(src.rglob("*")):
            if path.is_dir():
                continue
            rel = path.relative_to(root).as_posix()
            # Atlas plate .b64 payloads ship via the atlasRuntime patch lane
            # (package-atlas-runtime-patch.py), not the 96MiB public suite.
            if rel.startswith("atlas/assets/") and rel.endswith(".b64"):
                continue
            add_file(path, rel)
    else:
        raise SystemExit(f"unsupported allowlisted release path: {item}")

for rel in files:
    if rel == "index.html" or rel.startswith("learn/") or rel.startswith("blog/"):
        raise SystemExit(f"WordPress-owned route cannot be included directly in static app package: {rel}")

manifest = {
    "schemaVersion": 1,
    "purpose": "dtfseeds-public-apps-only",
    "wordPressOwnedRoutesExcluded": ["/", "/learn/", "/blog/"],
    "targets": allowed,
    "registeredLocalGameTargets": sorted(registered_local_game_targets),
    "externalGames": external_games,
    "dtf420Overlay": {
        "repository": overlay_manifest["repository"],
        "commit": overlay_manifest["commit"],
        "canonicalOrigin": overlay_manifest["canonicalOrigin"],
        "routePrefixes": overlay_manifest["routePrefixes"],
        "sharedPaths": overlay_manifest["sharedPaths"],
    },
    "required": required,
    "fileCount": len(files),
    "uncompressedBytes": sum(int(meta["size"]) for meta in files.values()),
    "files": files,
}
manifest_bytes = (json.dumps(manifest, sort_keys=True, separators=(",", ":")) + "\n").encode()
manifest["manifestSha256"] = hashlib.sha256(manifest_bytes).hexdigest()
manifest_bytes = (json.dumps(manifest, sort_keys=True, separators=(",", ":")) + "\n").encode()

out.parent.mkdir(parents=True, exist_ok=True)
if out.exists():
    out.unlink()
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True) as zf:
    for rel in sorted(files):
        zf.write(root / rel, arcname=rel)
    info = zipfile.ZipInfo(".dtf-suite-manifest.json")
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (0o100644 & 0xFFFF) << 16
    zf.writestr(info, manifest_bytes, compresslevel=9)

archive_sha = hashlib.sha256(out.read_bytes()).hexdigest()
summary = {
    "archive": str(out),
    "archiveBytes": out.stat().st_size,
    "archiveSha256": archive_sha,
    "fileCount": len(files),
    "uncompressedBytes": manifest["uncompressedBytes"],
    "targets": allowed,
    "registeredLocalGameTargets": sorted(registered_local_game_targets),
    "externalGames": external_games,
    "dtf420Overlay": manifest["dtf420Overlay"],
}
print(json.dumps(summary, separators=(",", ":")))
