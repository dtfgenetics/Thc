#!/usr/bin/env python3
"""Verify licensed source bytes and prepare exact PNG review candidates, never public assets."""
import hashlib
import io
import json
import re
import tempfile
from pathlib import Path
from PIL import Image

PACKET=Path("review/encyclopedia-external-sources/review-packet-001.json")
PLAN=Path("docs/encyclopedia-visual-placement-plan.json")
SELECTION=Path("review/encyclopedia-external-sources/png-pilot-selection.json")
SOURCE=Path("content/encyclopedia/visual-source-candidates")
OUT=Path("review/encyclopedia-external-sources/png-candidates")
CHECKS=("scienceAccuracy","labelingAccuracy","misconceptionSafety","accessibilityQuality","provenanceRights","responsiveLegibility")
Image.MAX_IMAGE_PIXELS=10_000_000

def digest(data):
    return hashlib.sha256(data).hexdigest()

def controlled_path(root,relative,base):
    rel=Path(relative)
    if rel.is_absolute() or ".." in rel.parts or not rel.is_relative_to(base):
        raise ValueError("invalid controlled path")
    actual=root/rel
    if actual.resolve()!=actual or not actual.is_file():
        raise ValueError("nonregular or symlinked source")
    return actual

def expected_targets(plan):
    result={}
    for c in plan["chapters"]:
        for n,filename in enumerate(c["slots"],1):
            result[f'{c["id"]}:{n}']=plan["chapterAssetRoot"]+filename
    for t in plan["topics"]:
        result[f'topic:{t["part"]}']=t["cover"]["proposedRepositoryPath"]
    return result

def verify(root,row,targets):
    expected=targets[row["identity"]]
    if row["proposedDestination"]!=expected:
        raise ValueError("placement mismatch")
    src=controlled_path(root,row["assetPath"],SOURCE)
    if src.suffix!=".webp" or src.stem!=Path(expected).stem:
        raise ValueError("source identity mismatch")
    if row["publicationAuthorized"] is not False:
        raise ValueError("unexpected publication authorization")
    if not all(str(row.get(k) or "").strip() for k in ("creator","sourcePage","license","licenseUrl","modifications")):
        raise ValueError("missing provenance")
    if not re.fullmatch(r"Public domain|CC0-1\.0|CC-BY(?:-SA)?-(?:2\.0|2\.5|3\.0|4\.0)",row["license"]):
        raise ValueError("unsupported license")
    if not row["sourcePage"].startswith("https://commons.wikimedia.org/wiki/File:"):
        raise ValueError("unexpected source")
    data=src.read_bytes()
    if len(data)!=row["bytes"] or digest(data)!=row["candidateSha256"] or len(data)>1024*1024:
        raise ValueError("source integrity mismatch")
    with Image.open(io.BytesIO(data)) as im:
        if im.format!="WEBP" or getattr(im,"n_frames",1)!=1 or list(im.size)!=row["dimensions"]:
            raise ValueError("source image format or dimensions mismatch")
        im.verify()
    return data

def convert(data):
    with Image.open(io.BytesIO(data)) as image:
        image.load()
        original=image.convert("RGBA" if "A" in image.getbands() else "RGB")
        buf=io.BytesIO()
        original.save(buf,format="PNG",compress_level=9)
        png=buf.getvalue()
        with Image.open(io.BytesIO(png)) as decoded:
            decoded.load()
            if decoded.size!=original.size or decoded.mode!=original.mode or decoded.tobytes()!=original.tobytes():
                raise ValueError("conversion changed decoded pixels")
        if len(png)>12*1024*1024:
            raise ValueError("PNG exceeds review budget")
        return png

def blank_review():
    return {k:None for k in ("decision","reviewedSha256","reviewerId","reviewerName","reviewedAt","reviewNotes",*CHECKS)}

def write_unchanged_or_new(root,path,data):
    dest=root/path
    if not path.is_relative_to(OUT) or dest.resolve()!=dest:
        raise ValueError("unsafe output")
    if dest.exists():
        if not dest.is_file() or dest.read_bytes()!=data:
            raise ValueError("refuse to overwrite existing review data")
        return
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(data)

def prepare(root,packet,plan,selection):
    root=root.resolve()
    targets=expected_targets(plan)
    if len(targets)!=4221:
        raise ValueError("unexpected controlled placement scope")
    rows=packet["records"]
    by_hash={r["candidateSha256"]:r for r in rows}
    if len(rows)!=74 or len(by_hash)!=74 or len({r["assetPath"] for r in rows})!=74:
        raise ValueError("candidate coverage or duplicate failure")
    verified={r["candidateSha256"]:verify(root,r,targets) for r in rows}
    chosen=selection["candidateSha256"]
    if not 1<=len(chosen)<=4 or len(set(chosen))!=len(chosen):
        raise ValueError("invalid bounded pilot")
    output=[]
    pending={}
    for h in chosen:
        row=by_hash[h]
        if not row["altText"] or not row["caption"] or row["preliminaryRecommendation"] not in {"conditional_scientific_reference","preferred_for_next_cover_review","conditional_cover"}:
            raise ValueError("candidate needs preliminary screening or accessibility work")
        name=Path(row["proposedDestination"]).name
        path=OUT/name
        if path in pending:
            raise ValueError("multiple selected images for one destination")
        png=convert(verified[h])
        pending[path]=png
        output.append({"identity":row["identity"],"sourceCandidatePath":row["assetPath"],"sourceCandidateSha256":h,"candidatePath":str(path),"candidateSha256":digest(png),"bytes":len(png),"dimensions":row["dimensions"],"proposedDestination":row["proposedDestination"],"sourcePage":row["sourcePage"],"creator":row["creator"],"license":row["license"],"licenseUrl":row["licenseUrl"],"modifications":row["modifications"]+" Lossless PNG encoding of decoded WebP pixels; no crop, resize or annotations.","altText":row["altText"],"caption":row["caption"],"limitations":row["limitations"],"reviewInput":blank_review(),"publicationAuthorized":False})
    report={"schemaVersion":1,"boundary":"Prepared PNGs are exact-file review candidates, not canonical public assets. Review must bind to PNG SHA-256; previous WebP decisions never transfer. Topic covers require a separate renderer contract.","summary":{"sourceFilesVerified":len(verified),"pngCandidates":len(output),"approved":0,"publicFilesWritten":0},"records":output}
    pending[OUT/"png-review-packet.json"]=(json.dumps(report,indent=2,ensure_ascii=False)+"\n").encode()
    # Check every destination before any output; never overwrite prior review input.
    for path,data in pending.items():
        dest=root/path
        if dest.resolve()!=dest or (dest.exists() and (not dest.is_file() or dest.read_bytes()!=data)):
            raise ValueError("output conflict; preserve previous review evidence")
    for path,data in pending.items():
        write_unchanged_or_new(root,path,data)
    return report

def self_test():
    b=io.BytesIO()
    Image.new("RGB",(5,4),(20,100,150)).save(b,format="WEBP",lossless=True)
    raw=b.getvalue()
    png=convert(raw)
    assert png.startswith(b"\x89PNG\r\n\x1a\n")
    assert all(v is None for v in blank_review().values())
    with tempfile.TemporaryDirectory() as t:
        root=Path(t).resolve()
        path=OUT/"test.png"
        write_unchanged_or_new(root,path,png)
        write_unchanged_or_new(root,path,png)
        try:
            write_unchanged_or_new(root,path,b"different")
        except ValueError:
            pass
        else:
            raise AssertionError("overwrite accepted")
        try:
            controlled_path(root,"../outside.webp",SOURCE)
        except ValueError:
            pass
        else:
            raise AssertionError("path traversal accepted")
        assert (root/path).read_bytes()==png
    print("PNG staging regression tests passed")

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("--self-test",action="store_true")
    args=parser.parse_args()
    self_test()
    if not args.self_test:
        report=prepare(Path.cwd(),json.loads(PACKET.read_text()),json.loads(PLAN.read_text()),json.loads(SELECTION.read_text()))
        print(json.dumps(report["summary"]))
