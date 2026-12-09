#!/usr/bin/env python3
"""Stage registered Wikimedia botanical images. Never write public assets or approvals."""
import argparse
import hashlib
import io
import json
import re
import time
from pathlib import Path
from urllib.parse import urlencode, unquote, urlsplit
from urllib.request import Request, urlopen
from PIL import Image, ImageOps

REGISTER=Path("docs/encyclopedia-image-source-register-volume-01-batch-01.json")
ROOT=Path("content/encyclopedia/visual-source-candidates/volume-01")
MAX_BYTES=12*1024*1024
HOSTS={"commons.wikimedia.org","upload.wikimedia.org","thumb.wikimedia.org"}
AGENT="THC-Encyclopedia-SourceCollector/1.0 (https://github.com/dtfgenetics/Thc)"
Image.MAX_IMAGE_PIXELS=50_000_000

def fetch(url,limit):
    parsed=urlsplit(url)
    if parsed.scheme!="https" or parsed.hostname not in HOSTS or parsed.username or parsed.password:
        raise ValueError("unexpected source URL")
    with urlopen(Request(url,headers={"User-Agent":AGENT}),timeout=45) as response:
        end=urlsplit(response.geturl())
        if end.scheme!="https" or end.hostname not in HOSTS:
            raise ValueError("unexpected redirect")
        data=response.read(limit+1)
        if len(data)>limit:
            raise ValueError("download exceeds limit")
        return data

def metadata(row):
    path=urlsplit(row["sourcePage"]).path
    title=unquote(path.removeprefix("/wiki/"))
    if not title.startswith("File:") or urlsplit(row["sourcePage"]).hostname!="commons.wikimedia.org":
        raise ValueError("invalid Commons file")
    url="https://commons.wikimedia.org/w/api.php?"+urlencode({"action":"query","format":"json","formatversion":"2","titles":title,"prop":"imageinfo","iiprop":"url|size|sha1|extmetadata","iiurlwidth":1600})
    page=json.loads(fetch(url,2*1024*1024))["query"]["pages"][0]
    info=page["imageinfo"][0]
    actual=info["extmetadata"]["LicenseShortName"]["value"]
    return info,actual

def normalized(s):
    return re.sub(r"[^a-z0-9]","",s.lower())

def license_matches(expected,actual):
    a,e=normalized(actual),normalized(expected)
    return a in {"publicdomain","pd","pdold","pdself","publicdomainmark","pdm"} if e=="publicdomain" else a==e or (e=="cc010" and a in {"cc0","cczero"})

def candidate_path(row):
    name=Path(row["proposedDestination"]).stem
    prefix=f'{row["lessonId"]}_{row["slot"]:02d}_{row["role"]}'
    if not re.fullmatch(r"THC-ENC-\d{3}_\d{2}_[a-z0-9-]+",name) or name!=prefix:
        raise ValueError("invalid destination identity")
    return ROOT/(name+".webp")

def stage(row):
    target=candidate_path(row)
    info,actual=metadata(row)
    if not license_matches(row["license"],actual):
        raise ValueError(f"license mismatch: {actual}")
    url=info["url"] if info["size"]<=MAX_BYTES and info["width"]*info["height"]<=Image.MAX_IMAGE_PIXELS and max(info["width"],info["height"])<=3000 else info["thumburl"]
    raw=fetch(url,MAX_BYTES)
    with Image.open(io.BytesIO(raw)) as original:
        original.verify()
    with Image.open(io.BytesIO(raw)) as original:
        image=ImageOps.exif_transpose(original).convert("RGB")
        image.thumbnail((1600,1600),Image.Resampling.LANCZOS)
        out=io.BytesIO()
        image.save(out,format="WEBP",quality=88,method=6)
        dimensions=list(image.size)
    payload=out.getvalue()
    if min(dimensions)<200 or len(payload)>1024*1024:
        raise ValueError("candidate dimensions or byte budget failed")
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists() and target.read_bytes()!=payload:
        raise ValueError("existing candidate differs; refuse overwrite")
    if not target.exists():
        target.write_bytes(payload)
    return dict(row,status="staged_pending_science_and_visual_review",downloaded=True,approved=False,publicationAuthorized=False,candidatePath=str(target),downloadUrl=url,verifiedLicenseStatement=actual,sourceRevisionSha1=info["sha1"],downloadSha256=hashlib.sha256(raw).hexdigest(),candidateSha256=hashlib.sha256(payload).hexdigest(),candidateBytes=len(payload),candidateDimensions=dimensions,modifications="Orientation normalization, aspect-preserving resize and WebP encoding; no crop or annotations.")

def self_test():
    assert license_matches("CC-BY-SA-3.0","CC BY-SA 3.0")
    assert license_matches("Public domain","Public domain")
    assert license_matches("CC0-1.0","CC0")
    assert not license_matches("CC-BY-4.0","CC BY-NC 4.0")
    row={"lessonId":"THC-ENC-007","slot":2,"role":"labeled-anatomy-or-structure","proposedDestination":"site/wordpress/assets/infographics/THC-ENC-007_02_labeled-anatomy-or-structure.png"}
    assert candidate_path(row).parent==ROOT
    try:
        candidate_path(dict(row,slot=3))
    except ValueError:
        pass
    else:
        raise AssertionError("wrong slot accepted")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--self-test",action="store_true")
    parser.add_argument("--batch",choices=["01","02","03"],default="01")
    args=parser.parse_args()
    self_test()
    if args.self_test:
        print("Source collector self-test passed")
        return
    register_path=REGISTER if args.batch=="01" else REGISTER.with_name(REGISTER.name.replace("batch-01","batch-"+args.batch))
    register=json.loads(register_path.read_text())
    rows=register["candidates"]
    expected={"01":12,"02":8,"03":5}[args.batch]
    if len(rows)!=expected or len({(r["lessonId"],r["slot"]) for r in rows})!=expected:
        raise ValueError("unexpected register scope")
    result=[]
    for row in rows:
        if row["status"].startswith("hold"):
            result.append(dict(row,downloaded=False))
            continue
        try:
            result.append(stage(row))
            print("STAGED",row["lessonId"],row["slot"],flush=True)
        except Exception as exc:
            result.append(dict(row,status="blocked_import",importError=str(exc),downloaded=False))
            print("BLOCKED",row["lessonId"],row["slot"],str(exc),flush=True)
        time.sleep(1.5)
    ROOT.mkdir(parents=True,exist_ok=True)
    report={"schemaVersion":1,"boundary":"Review candidates only. Not public, not independently approved.", "summary":{"registered":len(rows),"staged":sum(r["downloaded"] for r in result),"held":sum(r["status"].startswith("hold") for r in result),"blocked":sum(r["status"]=="blocked_import" for r in result)},"candidates":result}
    (ROOT/("source-import-report.json" if args.batch=="01" else f"source-import-report-batch-{args.batch}.json")).write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    print(json.dumps(report["summary"]))
    if not report["summary"]["staged"]:
        raise SystemExit("No images staged; inspect blockers")

if __name__=="__main__":
    main()
