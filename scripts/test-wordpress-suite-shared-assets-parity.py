#!/usr/bin/env python3
"""Require package and WordPress bridge shared-asset allowlists to stay synchronized."""

from __future__ import annotations

import ast
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "scripts" / "package-public-suite-wordpress.py"
BRIDGE = ROOT / "scripts" / "wordpress_suite_registry_patch.py"
PUBLIC_ROOT = ROOT / "site" / "public-route-patch"
ASSET_ROOT = PUBLIC_ROOT / "assets"
PUBLIC_ASSET_REFERENCE = re.compile(r"/assets/(thc-[a-z0-9-]+\.(?:mjs|js|css))")
LOCAL_MODULE_IMPORT = re.compile(r"(?:from\s+|import\s*)[\"']\./([^\"']+\.mjs)[\"']")


def literal_collection(path: Path, name: str) -> list[str]:
    tree = ast.parse(path.read_text(), filename=str(path))
    for node in tree.body:
        if not isinstance(node, (ast.Assign, ast.AnnAssign)):
            continue
        targets = node.targets if isinstance(node, ast.Assign) else [node.target]
        if not any(isinstance(target, ast.Name) and target.id == name for target in targets):
            continue
        value = node.value
        if not isinstance(value, (ast.List, ast.Tuple)):
            raise SystemExit(f"{path.name}:{name} must remain a literal list or tuple")
        result: list[str] = []
        for element in value.elts:
            if not isinstance(element, ast.Constant) or not isinstance(element.value, str):
                raise SystemExit(f"{path.name}:{name} contains a non-literal value")
            result.append(element.value)
        return result
    raise SystemExit(f"{path.name}:{name} was not found")


package_allowed = literal_collection(PACKAGE, "allowed")
bridge_shared = literal_collection(BRIDGE, "SHARED_EXACT_FILES")

mime_policy = ASSET_ROOT / ".htaccess"
if not mime_policy.is_file():
    raise SystemExit("shared assets MIME policy is missing")
mime_text = mime_policy.read_text()
if "AddType application/javascript .js .mjs" not in mime_text:
    raise SystemExit("shared assets MIME policy must serve .js and .mjs as application/javascript")
if 'X-Content-Type-Options "nosniff"' not in mime_text:
    raise SystemExit("shared assets MIME policy must enforce nosniff")

package_exact = {
    path
    for path in package_allowed
    if path.startswith("assets/")
    and path != "assets/vendor"
    and not path.startswith("assets/images/")
}
bridge_exact = {path for path in bridge_shared if not path.startswith("assets/vendor/")}


# This public Atlas illustration is owned as a single shared asset. Do not
# admit the full Education assets directory into this transaction.
chlorosis = "assets/education/infographics/chlorosis-pattern-check.svg"
chlorosis_page = PUBLIC_ROOT / "atlas/leaf-module/chlorosis/index.html"
if f'src="/{chlorosis}"' not in chlorosis_page.read_text() or not (PUBLIC_ROOT / chlorosis).is_file():
    raise SystemExit("Atlas chlorosis route must reference its checked-in illustration")
for contract, paths in {
    "package allowlist": package_exact,
    "package required": literal_collection(PACKAGE, "required"),
    "WordPress bridge": bridge_exact,
}.items():
    if chlorosis not in paths:
        raise SystemExit(f"Atlas chlorosis illustration missing from {contract}")
workflow = (ROOT / ".github/workflows/deploy-public-suite-wordpress-v2.yml").read_text()
if workflow.splitlines().count(f"            {chlorosis}") != 1 or workflow.splitlines().count(f"                  '{chlorosis}',") != 1:
    raise SystemExit("Atlas chlorosis illustration missing from archive and deployment verification")

atlas_step = workflow.split("      - name: Verify Atlas live routes", 1)[1].split("\n      - name:", 1)[0]
for required_check in (
    f"asset_path='{chlorosis}'",
    "/atlas/leaf-module/chlorosis/",
    r"image/svg\+xml",
    'cmp "site/public-route-patch/$asset_path" "$live_svg"',
):
    if required_check not in atlas_step:
        raise SystemExit(f"Atlas live verification omits {required_check}")

# Atlas imports live outside /assets; preserve the scoped MIME policy end to end.
atlas_policy = "atlas/.htaccess"
atlas_mime = (PUBLIC_ROOT / atlas_policy).read_text()
for directive in ("AddType application/javascript .js .mjs", 'X-Content-Type-Options "nosniff"'):
    if directive not in atlas_mime:
        raise SystemExit(f"Atlas MIME policy missing {directive}")
if atlas_policy not in literal_collection(PACKAGE, "required") or "atlas" not in package_allowed:
    raise SystemExit("Atlas MIME policy is not required in release package")
if "atlas/" not in literal_collection(BRIDGE, "ATLAS_PREFIXES"):
    raise SystemExit("Atlas policy outside bridge scope")
if workflow.splitlines().count(f"            {atlas_policy}") != 1 or workflow.splitlines().count(f"                  '{atlas_policy}',") != 1:
    raise SystemExit("Atlas MIME policy missing from staged and archive checks")
if "z.read('atlas/.htaccess') == source.read()" not in workflow or "node scripts/verify-atlas-runtime-live.mjs" not in atlas_step:
    raise SystemExit("Atlas MIME policy or live module verification missing")

referenced_assets: set[str] = set()
for suffix in ("*.html", "*.js", "*.mjs"):
    for source in PUBLIC_ROOT.rglob(suffix):
        referenced_assets.update(
            f"assets/{match}" for match in PUBLIC_ASSET_REFERENCE.findall(source.read_text())
        )

pending_modules = [path for path in referenced_assets if path.endswith(".mjs")]
seen_modules: set[str] = set()
while pending_modules:
    module = pending_modules.pop()
    if module in seen_modules:
        continue
    seen_modules.add(module)
    source = ASSET_ROOT / Path(module).name
    if not source.is_file():
        raise SystemExit(f"referenced first-party module is missing from source: {module}")
    for dependency in LOCAL_MODULE_IMPORT.findall(source.read_text()):
        dependency_path = f"assets/{dependency}"
        referenced_assets.add(dependency_path)
        if dependency_path not in seen_modules:
            pending_modules.append(dependency_path)

missing_referenced_from_package = sorted(referenced_assets - package_exact)
missing_referenced_from_bridge = sorted(referenced_assets - bridge_exact)

missing_from_bridge = sorted(package_exact - bridge_exact)
missing_from_package = sorted(bridge_exact - package_exact)
if (
    missing_from_bridge
    or missing_from_package
    or missing_referenced_from_package
    or missing_referenced_from_bridge
):
    raise SystemExit(
        "public-suite shared-asset allowlist drift: "
        + json.dumps(
            {
                "missingFromBridge": missing_from_bridge,
                "missingFromPackage": missing_from_package,
                "referencedMissingFromPackage": missing_referenced_from_package,
                "referencedMissingFromBridge": missing_referenced_from_bridge,
            },
            sort_keys=True,
        )
    )

print(
    json.dumps(
        {
            "ok": True,
            "sharedExactFiles": sorted(package_exact),
            "count": len(package_exact),
            "referencedAssetCount": len(referenced_assets),
        },
        separators=(",", ":"),
    )
)
