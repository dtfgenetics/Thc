"""Decode each acquired raster and generate non-public review derivatives."""
import hashlib
import json
import re
from pathlib import Path
from PIL import Image, ImageOps

root = Path("build/encyclopedia-open-references/commons-017-068")
out = root.parent / "review-derivatives"
out.mkdir(exist_ok=False)
manifest = json.loads((root / "manifest.json").read_text())
Image.MAX_IMAGE_PIXELS = 25_000_000
results, failures = [], []
seen = set()
for entry in manifest["assets"]:
    name = entry["file"]
    try:
        if not re.fullmatch(r"THC-ENC-\d{3,}-FIG\d{2}\.(jpg|png)", name):
            raise ValueError("Unsafe staged asset path")
        if entry["id"] != Path(name).stem or name in seen:
            raise ValueError("Duplicate or mismatched asset identity")
        seen.add(name)
        file = root / name
        data = file.read_bytes()
        if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise ValueError("Source hash mismatch")
        with Image.open(file) as image:
            fmt = image.format
            expected = ("JPEG", "MPO") if name.endswith(".jpg") else ("PNG",)
            if fmt not in expected:
                raise ValueError(f"Format mismatch: expected {expected}, detected {fmt}")
            if image.width * image.height > 25_000_000:
                raise ValueError("Image dimensions exceed limit")
            image.verify()
        with Image.open(file) as image:
            image.seek(0)
            image.load()
            converted = ImageOps.exif_transpose(image).convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
            converted.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
            dest = out / (entry["id"] + ".webp")
            converted.save(dest, "WEBP", lossless=True, method=4)
        derivative = dest.read_bytes()
        with Image.open(dest) as check:
            check.load()
            width, height = check.size
        results.append({**entry, "file": dest.name, "originalFile": name, "originalSha256": entry["sha256"], "originalBytes": entry["bytes"], "sourceFormat": fmt, "sha256": hashlib.sha256(derivative).hexdigest(), "bytes": len(derivative), "width": width, "height": height, "modifications": entry["modifications"] + "; first frame if MPO; EXIF orientation normalized; proportional resize, no cropping; lossless WebP encoding", "decodeVerified": True, "publicationAuthorized": False, "scientificAccuracyApproved": False})
        print(f"Decoded and verified: {name} ({fmt})")
    except Exception as error:
        failures.append({"id": entry.get("id"), "error": str(error)})
        print(f"Rejected {name}: {error}")
(out / "manifest.json").write_text(json.dumps({"schemaVersion": 1, "stage": "external-reference-candidate", "publicationAuthorized": False, "assets": results, "acquisitionFailures": manifest["failures"], "decodeFailures": failures}, indent=2) + "\n")
print(f"Verified {len(results)} derivatives; {len(failures)} decode failures; {len(manifest['failures'])} acquisition failures")
if not results or failures or manifest["failures"]:
    raise SystemExit(1)
