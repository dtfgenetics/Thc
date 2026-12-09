#!/usr/bin/env python3
"""Persist verified external reference rasters in lesson-specific review locations."""
import hashlib
import json
import re
import shutil
from pathlib import Path
from PIL import Image

ROOT = Path.cwd()
STAGED = ROOT / "build/encyclopedia-open-references/review-derivatives"
RECORDS = ROOT / "content/encyclopedia/visual-placement-candidates"
DEST = ROOT / "content/encyclopedia/review/open-references"
INDEX = DEST / "placement-index.json"

def sha(data):
    return hashlib.sha256(data).hexdigest()

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

def normalized_license(value):
    aliases = {
        "Public domain (author dedication)": "Public domain",
        "https://creativecommons.org/publicdomain/zero/1.0/": "CC0",
        "https://creativecommons.org/licenses/by/4.0/": "CC BY 4.0",
        "https://creativecommons.org/licenses/by-sa/3.0/": "CC BY-SA 3.0",
        "https://creativecommons.org/licenses/by-sa/4.0/": "CC BY-SA 4.0",
    }
    return aliases.get(value, value)

def assert_placement_match(asset, fig):
    for key in ("source", "credit", "caption", "alt", "placement"):
        if asset.get(key) != fig.get(key):
            raise ValueError(f"Source or placement mismatch: {asset['id']} field={key}")
    if normalized_license(asset.get("license")) != normalized_license(fig.get("license")):
        raise ValueError(f"License mismatch: {asset['id']}")
    if normalized_license(asset.get("license")) not in ("Public domain", "CC0", "CC BY 4.0", "CC BY-SA 3.0", "CC BY-SA 4.0"):
        raise ValueError(f"License is not permitted: {asset['id']}")

def place():
    if DEST.exists():
        raise RuntimeError("Refusing to overwrite an existing reference review batch")
    manifest = read(STAGED / "manifest.json")
    if manifest.get("publicationAuthorized") is not False:
        raise ValueError("Invalid review boundary")
    candidates = {}
    for path in sorted(RECORDS.glob("*.json")):
        record = read(path)
        for fig in record.get("figures", []):
            fid = fig.get("id")
            if isinstance(fid, str):
                if fid in candidates:
                    raise ValueError("Duplicate placement ID: " + fid)
                candidates[fid] = (path, record, fig)
    plan = []
    seen = set()
    for asset in manifest["assets"]:
        fid = asset["id"]
        if not re.fullmatch(r"THC-ENC-\d{3,}-FIG\d{2}", fid) or fid in seen:
            raise ValueError("Invalid or duplicate figure: " + fid)
        seen.add(fid)
        lesson = fid.split("-FIG")[0]
        path, record, fig = candidates[fid]
        if record["lessonId"] != lesson or asset["file"] != fid + ".webp":
            raise ValueError("Lesson/file mismatch: " + fid)
        assert_placement_match(asset, fig)
        if asset.get("decodeVerified") is not True or asset.get("publicationAuthorized") is not False or asset.get("scientificAccuracyApproved") is not False:
            raise ValueError("Unverified or falsely approved asset: " + fid)
        if not asset.get("licenseUrl") and asset["license"] != "Public domain":
            raise ValueError("Missing license URL: " + fid)
        src = STAGED / asset["file"]
        data = src.read_bytes()
        if len(data) != asset["bytes"] or sha(data) != asset["sha256"]:
            raise ValueError("Derivative hash mismatch: " + fid)
        with Image.open(src) as im:
            im.load()
            if im.format != "WEBP" or im.size != (asset["width"], asset["height"]) or im.width * im.height > 3_240_000:
                raise ValueError("Invalid review derivative: " + fid)
        target = DEST / "assets" / lesson / asset["file"]
        plan.append((asset, path, record, fig, src, target))
    if not plan:
        raise ValueError("No verified images to integrate")
    rows = []
    updated = {}
    for asset, path, record, fig, src, target in plan:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)
        relative = target.relative_to(ROOT).as_posix()
        fig.update({"candidateRepositoryPath": relative, "candidateAssetSha256": asset["sha256"],
                    "candidateAssetBytes": asset["bytes"], "candidateAssetWidth": asset["width"],
                    "candidateAssetHeight": asset["height"], "candidateAssetDecodeVerified": True,
                    "status": "candidate_uploaded_pending_review"})
        updated[path] = record
        rows.append({**asset, "lessonId": record["lessonId"], "repositoryPath": relative,
                     "placementRecord": path.relative_to(ROOT).as_posix(),
                     "scientificAccuracyApproved": False, "publicationAuthorized": False})
        print(f"Placed {asset['id']} -> {relative}")
    for path, record in updated.items():
        write(path, record)
    write(INDEX, {"schemaVersion": 1, "stage": "lesson-linked-review-assets",
                  "publicationAuthorized": False, "assets": rows,
                  "acquisitionFailures": manifest.get("acquisitionFailures", []),
                  "decodeFailures": manifest.get("decodeFailures", [])})
    print(f"Integrated {len(rows)} verified images across {len(updated)} lesson records")

if __name__ == "__main__":
    place()
