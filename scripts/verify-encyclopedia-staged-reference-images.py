"""Verify acquired candidate raster decoding and hashes; never authorize publication."""
import hashlib
import json
from pathlib import Path
from PIL import Image

root = Path("build/encyclopedia-open-references/commons-017-068")
manifest = json.loads((root / "manifest.json").read_text())
assets = manifest["assets"]
Image.MAX_IMAGE_PIXELS = 25_000_000
for entry in assets:
    name = entry["file"]
    if Path(name).name != name or not name.endswith((".jpg", ".png")):
        raise ValueError("Unsafe staged asset path")
    file = root / name
    data = file.read_bytes()
    if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
        raise ValueError(f"Hash mismatch: {name}")
    with Image.open(file) as image:
        if image.width * image.height > 25_000_000:
            raise ValueError(f"Image dimensions exceed limit: {name}")
        if image.format != ("JPEG" if name.endswith(".jpg") else "PNG"):
            raise ValueError(f"Format mismatch: {name}")
        image.verify()
    with Image.open(file) as image:
        image.load()
    print(f"Decoded and verified: {name}")
print(f"Decoded {len(assets)} staged images; {len(manifest['failures'])} acquisition failures")
if not assets or manifest["failures"]:
    raise SystemExit(1)
