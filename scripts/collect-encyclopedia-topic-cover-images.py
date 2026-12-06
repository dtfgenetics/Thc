#!/usr/bin/env python3
"""Import topic-cover candidates into private-to-publication review staging."""
import argparse
import hashlib
import html
import re
from datetime import datetime, timezone
import importlib.util
import io
import json
import time
from pathlib import Path
from PIL import Image, ImageOps

SPEC=importlib.util.spec_from_file_location("source_collector",Path(__file__).with_name("collect-encyclopedia-volume01-source-images.py"))
collector=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(collector)
ROOT=Path("content/encyclopedia/visual-source-candidates/topic-covers")
PLAN=Path("docs/encyclopedia-visual-placement-plan.json")
REGISTER=Path("docs/encyclopedia-topic-cover-source-register-batch-01.json")

def destination(row, topics):
    topic=topics[row["part"]]
    if row["slug"]!=topic["slug"] or row["title"]!=topic["title"] or row["proposedDestination"]!=topic["cover"]["proposedRepositoryPath"]:
        raise ValueError("topic identity or destination mismatch")
    name=Path(row["proposedDestination"]).stem
    if name!=f'THC-TOPIC-{row["part"]:02d}-{row["slug"]}':
        raise ValueError("unexpected topic filename")
    return ROOT/(name+".webp")

def stage(row,topics):
    target=destination(row,topics)
    info,actual=collector.metadata(row)
    if not collector.license_matches(row["license"],actual) and not (row["license"]=="Public domain" and collector.normalized(actual) in {"pdm","publicdomainmark","publicdomainmark10"}):
        raise ValueError(f"license mismatch: {actual}")
    if row.get("sourceDimensions") and [info["width"],info["height"]]!=row["sourceDimensions"]:
        raise ValueError("source dimensions changed")
    artist=html.unescape(re.sub(r"<[^>]+>"," ",info.get("extmetadata",{}).get("Artist",{}).get("value",""))).strip()
    artist=" ".join(artist.split())
    if not artist:
        raise ValueError("missing creator attribution")
    row=dict(row,creator=row.get("creator") or artist,sourceCreatorStatement=artist,sourceDimensions=[info["width"],info["height"]],accessedOn=datetime.now(timezone.utc).date().isoformat())
    url=info["url"] if info["size"]<=collector.MAX_BYTES and info["width"]*info["height"]<=Image.MAX_IMAGE_PIXELS else info["thumburl"]
    raw=collector.fetch(url,collector.MAX_BYTES)
    with Image.open(io.BytesIO(raw)) as image:
        image.verify()
    with Image.open(io.BytesIO(raw)) as source:
        image=ImageOps.exif_transpose(source)
        rights=str(source.getexif().get(33432,""))
        if "CC BY-NC" in rights.upper() or "CC-BY-NC" in rights.upper():
            raise ValueError("embedded noncommercial copyright statement requires review")
        image=image.convert("RGB")
        image.thumbnail((1600,1600),Image.Resampling.LANCZOS)
        dimensions=list(image.size)
        buf=io.BytesIO()
        image.save(buf,format="WEBP",quality=88,method=6)
    payload=buf.getvalue()
    if min(dimensions)<500 or len(payload)>1024*1024:
        raise ValueError("insufficient resolution or excessive size")
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists() and target.read_bytes()!=payload:
        raise ValueError("refuse to overwrite differing candidate")
    if not target.exists():
        target.write_bytes(payload)
    return dict(row,status="staged_pending_science_and_visual_review",downloaded=True,approved=False,publicationAuthorized=False,candidatePath=str(target),verifiedLicenseStatement=actual,downloadUrl=url,sourceRevisionSha1=info["sha1"],downloadSha256=hashlib.sha256(raw).hexdigest(),candidateSha256=hashlib.sha256(payload).hexdigest(),candidateBytes=len(payload),candidateDimensions=dimensions,modifications="EXIF orientation normalization, proportion-preserving resize and WebP encoding; no cropping or annotations.")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--batch",choices=["01","02","03"],default="01")
    args=parser.parse_args()
    collector.self_test()
    topics={t["part"]:t for t in json.loads(PLAN.read_text())["topics"]}
    register=REGISTER.with_name(REGISTER.name.replace("batch-01","batch-"+args.batch))
    rows=json.loads(register.read_text())["candidates"]
    expected={"01":[1,2,3],"02":[4,5,6,7],"03":list(range(8,22))}[args.batch]
    if len(topics)!=21 or sorted(r["part"] for r in rows)!=expected:
        raise ValueError("unexpected topic batch scope")
    assert len({destination(r,topics) for r in rows})==len(expected)
    try:
        destination(dict(rows[0],slug="unrelated"),topics)
    except ValueError:
        pass
    else:
        raise AssertionError("wrong topic accepted")
    result=[]
    for row in rows:
        try:
            result.append(stage(row,topics))
            print("STAGED",row["part"],flush=True)
        except Exception as exc:
            result.append(dict(row,status="blocked_import",downloaded=False,importError=str(exc)))
            print("BLOCKED",row["part"],str(exc),flush=True)
        time.sleep(1.5)
    ROOT.mkdir(parents=True,exist_ok=True)
    report={"schemaVersion":1,"boundary":"Topic review candidates only; public asset paths not modified.","summary":{"registered":len(rows),"staged":sum(r["downloaded"] for r in result),"blocked":sum(not r["downloaded"] for r in result)},"candidates":result}
    (ROOT/f"topic-cover-import-report-batch-{args.batch}.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(report["summary"]))
    if not report["summary"]["staged"]:
        raise SystemExit("No candidates staged")

if __name__=="__main__":
    main()
