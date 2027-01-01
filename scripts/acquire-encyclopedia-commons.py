"""Download Commons botanical candidates into quarantine, never publish."""
import argparse, hashlib, io, json, time
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from PIL import Image, ImageOps

API = "https://commons.wikimedia.org/w/api.php"
LICENSES = {"CC0", "CC BY 4.0", "CC BY 3.0", "Public domain"}
QUERIES = {
    "THC-ENC-006": "annual plant life cycle botanical illustration",
    "THC-ENC-009": "root cross section microscopy",
    "THC-ENC-010": "dicot stem vascular bundle microscopy",
    "THC-ENC-012": "leaf epidermis stomata microscopy",
    "THC-ENC-017": "female flower stigma bract botany macro",
    "THC-ENC-026": "seed imbibition germination stages botany",
    "THC-ENC-028": "seed germination temperature experiment",
    "THC-ENC-031": "root hair microscopy plant",
    "THC-ENC-032": "root tip elongation zone microscopy",
    "THC-ENC-098": "greenhouse carbon dioxide ventilation",
    "THC-ENC-103": "photosynthetically active radiation light meter greenhouse",
    "THC-ENC-268": "plant heat stress leaf symptoms",
    "THC-ENC-269": "plant chilling injury leaf symptoms",
    "THC-ENC-270": "photoinhibition high light plant leaf",
    "THC-ENC-362": "photoperiod daylength flowering plant",
}
Image.MAX_IMAGE_PIXELS = 40000000

def get(url, agent, host, cap):
    p = urlparse(url)
    if p.scheme != "https" or p.hostname != host:
        raise ValueError("unexpected source")
    time.sleep(1)
    with urlopen(Request(url, headers={"User-Agent": agent}), timeout=45) as r:
        if urlparse(r.geturl()).hostname != host:
            raise ValueError("unexpected redirect")
        data = r.read(cap + 1)
    if len(data) > cap:
        raise ValueError("response too large")
    return data

def api_payload(params, agent):
    delay = 5
    for attempt in range(6):
        payload = json.loads(get(API+"?"+urlencode(params), agent, "commons.wikimedia.org", 4000000))
        error = payload.get("error", {})
        if error.get("code") not in {"cirrussearch-too-busy-error", "maxlag"}:
            return payload
        if attempt == 5:
            raise RuntimeError(str(error))
        time.sleep(delay)
        delay = min(delay * 2, 60)
    raise RuntimeError("API retry loop exhausted")

def acquire(out, limit, agent):
    out.mkdir(parents=True, exist_ok=True)
    manifest = out / "manifest.json"
    rows = json.loads(manifest.read_text()) if manifest.exists() else []
    seen = {r["sha256"] for r in rows}
    count = 0
    for lesson, query in QUERIES.items():
        continuation = {}
        for _ in range(20):
            params = dict(action="query", format="json", generator="search", gsrsearch=query, gsrnamespace=6, gsrlimit=10, prop="imageinfo", iiprop="url|size|mime|extmetadata", iiurlwidth=1600)
            params.update(continuation)
            payload = json.loads(get(API+"?"+urlencode(params), agent, "commons.wikimedia.org", 4000000))
            if "error" in payload:
                raise RuntimeError(str(payload["error"]))
            for page in payload.get("query", {}).get("pages", {}).values():
                if count >= limit:
                    return count
                info = page.get("imageinfo", [{}])[0]
                meta = info.get("extmetadata", {})
                license = meta.get("LicenseShortName", {}).get("value")
                if license not in LICENSES or not meta.get("Artist", {}).get("value") or info.get("mime") not in ("image/jpeg", "image/png"):
                    continue
                if meta.get("Restrictions", {}).get("value"):
                    continue
                try:
                    raw = get(info.get("thumburl", info["url"]), agent, "upload.wikimedia.org", 20000000)
                    with Image.open(io.BytesIO(raw)) as im:
                        im = ImageOps.exif_transpose(im).convert("RGB")
                        if min(im.size) < 300:
                            continue
                        im.thumbnail((1600,1600))
                        buf = io.BytesIO()
                        im.save(buf, "WEBP", quality=85)
                    data = buf.getvalue()
                except (OSError, ValueError, KeyError) as exc:
                    print("Skipped", page.get("title"), str(exc))
                    continue
                digest = hashlib.sha256(data).hexdigest()
                if digest in seen:
                    continue
                filename = digest+".webp"
                (out/filename).write_bytes(data)
                rows.append(dict(file=filename, sha256=digest, source=info["descriptionurl"], original=info["url"], title=page["title"], metadata=meta, license=license, candidateLesson=lesson, status="review_pending", publicationEnabled=False))
                temp = manifest.with_suffix(".tmp")
                temp.write_text(json.dumps(rows, indent=2, ensure_ascii=False))
                temp.replace(manifest)
                seen.add(digest)
                count += 1
            continuation = payload.get("continue")
            if not continuation:
                break
    return count

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--limit", type=int, default=100, choices=range(1,101), metavar="1-100")
    p.add_argument("--user-agent", required=True)
    a = p.parse_args()
    n = acquire(a.output, a.limit, a.user_agent)
    print(f"New quarantined images: {n}")
    if not n:
        raise SystemExit("No new images acquired")
