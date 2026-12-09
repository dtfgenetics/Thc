#!/usr/bin/env python3
"""Stage a fixed cross-volume collection, never promote public images."""
import argparse
import hashlib
import html
import importlib.util
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path

SPEC=importlib.util.spec_from_file_location("source_collector",Path(__file__).with_name("collect-encyclopedia-volume01-source-images.py"))
collector=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(collector)
PLAN=Path("docs/encyclopedia-visual-placement-plan.json")
REGISTER=Path("docs/encyclopedia-cross-volume-source-register-batch-01.json")
ROOT=Path("content/encyclopedia/visual-source-candidates")
REPORT=ROOT/"cross-volume-source-import-report-batch-01.json"

def validate(row,chapters,roles,asset_root):
    c=chapters[row["lessonId"]]
    slot=row["slot"]
    if not isinstance(slot,int) or not 1<=slot<=10:
        raise ValueError("invalid slot")
    if c["part"]!=row["part"] or c["title"]!=row["chapterTitle"] or roles[slot-1]["role"]!=row["role"]:
        raise ValueError("chapter identity mismatch")
    if row["proposedDestination"]!=asset_root+c["slots"][slot-1]:
        raise ValueError("destination mismatch")
    return ROOT/f'volume-{c["part"]:02d}'/(Path(c["slots"][slot-1]).stem+".webp")

def stage(row,chapters,roles,asset_root):
    target=validate(row,chapters,roles,asset_root)
    info,actual=collector.metadata(row)
    if not collector.license_matches(row["license"],actual):
        raise ValueError(f"license mismatch: {actual}")
    artist=html.unescape(re.sub(r"<[^>]+>"," ",info.get("extmetadata",{}).get("Artist",{}).get("value","")))
    artist=" ".join(artist.split())
    if not artist:
        if not (row.get("creator") and row.get("creatorEvidence") and row.get("creatorEvidenceUrl")==row["sourcePage"] and row.get("sourceSha1")==info["sha1"]):
            raise ValueError("missing creator")
        artist=row["creator"]
        row=dict(row,creatorMetadataFallback="Source-page credit bound to exact source SHA-1")
    row=dict(row,creator=artist,sourceCreatorStatement=artist,sourceDimensions=[info["width"],info["height"]],accessedOn=datetime.now(timezone.utc).date().isoformat())
    # Reuse tested download/encoding path, retaining its refusal to overwrite.
    original_root=collector.ROOT
    try:
        collector.ROOT=target.parent
        result=collector.stage(row)
    finally:
        collector.ROOT=original_root
    if result["candidatePath"]!=str(target) or hashlib.sha256(target.read_bytes()).hexdigest()!=result["candidateSha256"]:
        raise ValueError("staged file integrity mismatch")
    return result

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--batch",choices=["01","02","03","04","05","06","07","08","09"],default="01")
    args=parser.parse_args()
    expected={"01":14,"02":6,"03":6,"04":5,"05":12,"06":13,"07":9,"08":9,"09":8}[args.batch]
    register=REGISTER.with_name(REGISTER.name.replace("batch-01","batch-"+args.batch))
    report_path=REPORT.with_name(REPORT.name.replace("batch-01","batch-"+args.batch))
    collector.self_test()
    plan=json.loads(PLAN.read_text())
    chapters={c["id"]:c for c in plan["chapters"]}
    rows=json.loads(register.read_text())["candidates"]
    if len(chapters)!=420 or len(rows)!=expected:
        raise ValueError("unexpected collection scope")
    paths=[validate(r,chapters,plan["roles"],plan["chapterAssetRoot"]) for r in rows]
    if len(set(paths))!=expected or len({r["sourcePage"] for r in rows})!=expected:
        raise ValueError("duplicate candidate")
    try:
        validate(dict(rows[0],slot=1),chapters,plan["roles"],plan["chapterAssetRoot"])
    except ValueError:
        pass
    else:
        raise AssertionError("wrong slot accepted")
    results=[]
    for row in rows:
        try:
            results.append(stage(row,chapters,plan["roles"],plan["chapterAssetRoot"]))
            print("STAGED",row["lessonId"],row["slot"],flush=True)
        except Exception as exc:
            results.append(dict(row,status="blocked_import",downloaded=False,importError=str(exc)))
            print("BLOCKED",row["lessonId"],str(exc),flush=True)
        time.sleep(1.5)
    ROOT.mkdir(parents=True,exist_ok=True)
    report={"schemaVersion":1,"boundary":"Staged candidates; no public promotion or approval.","summary":{"registered":len(rows),"staged":sum(r["downloaded"] for r in results),"blocked":sum(not r["downloaded"] for r in results)},"candidates":results}
    report_path.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    print(json.dumps(report["summary"]))
    if not report["summary"]["staged"]:
        raise SystemExit("No source files staged")

if __name__=="__main__":
    main()
