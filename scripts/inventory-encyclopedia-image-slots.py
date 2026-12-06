#!/usr/bin/env python3
"""Inventory exact chapter slots without promoting unreviewed imagery."""
import hashlib
import json
import re
from pathlib import Path

PLAN=Path("docs/encyclopedia-visual-placement-plan.json")
CANON=Path("site/wordpress/assets/infographics")
STAGING=Path("content/encyclopedia/visual-source-candidates")
OUT=Path("docs/encyclopedia-visual-gap-inventory.json")
EXT={".png",".jpg",".jpeg",".webp"}

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def inventory(plan, canonical, staging):
    chapters=plan["chapters"]
    assert len(chapters)==420
    canonical_files={}
    for f in canonical.iterdir():
        if f.is_file() and f.suffix.lower() in EXT:
            canonical_files.setdefault(f.stem.lower(),[]).append(f)
    candidates={}
    holds=[]
    for report in sorted([*staging.glob("volume-*/source-import-report*.json"), *staging.glob("cross-volume-source-import-report*.json")]):
        for row in json.loads(report.read_text())["candidates"]:
            key=(row["lessonId"],row["slot"])
            if not row["downloaded"]:
                holds.append({"id":key[0],"slot":key[1],"status":row["status"]})
                continue
            f=Path(row["candidatePath"])
            if not f.resolve().is_relative_to(staging.resolve()) or not f.is_file():
                raise ValueError(f"invalid candidate location: {f}")
            if digest(f)!=row["candidateSha256"] or f.stat().st_size!=row["candidateBytes"]:
                raise ValueError(f"candidate integrity mismatch: {f}")
            if key in candidates:
                raise ValueError(f"duplicate candidate slot: {key}")
            candidates[key]=str(f)
    results=[]
    used=set()
    for c in chapters:
        slots=[]
        for index, filename in enumerate(c["slots"],1):
            stem=Path(filename).stem.lower()
            existing=sorted(str(f) for f in canonical_files.get(stem,[]))
            used.update(existing)
            candidate=candidates.pop((c["id"],index),None)
            if candidate and Path(candidate).stem.lower()!=stem:
                raise ValueError(f"candidate slot mismatch: {candidate}")
            state="canonical_and_candidate" if existing and candidate else "canonical_only" if existing else "candidate_only" if candidate else "no_exact_role_asset"
            slots.append({"slot":index,"role":plan["roles"][index-1]["role"],"target":str(canonical/filename),"canonical":existing,"candidate":candidate,"state":state})
        results.append({"id":c["id"],"title":c["title"],"part":c["part"],"slots":slots})
    if candidates:
        raise ValueError("unknown candidate slots")
    flat=[s for c in results for s in c["slots"]]
    assert len(flat)==4200 and len({s["target"] for s in flat})==4200
    states={k:sum(s["state"]==k for s in flat) for k in ("canonical_and_candidate","canonical_only","candidate_only","no_exact_role_asset")}
    per_volume=[]
    for n in range(1,22):
        ss=[s for c in results if c["part"]==n for s in c["slots"]]
        assert len(ss)==200
        per_volume.append({"part":n,"canonical_slots":sum(bool(s["canonical"]) for s in ss),"staged_candidate_slots":sum(bool(s["candidate"]) for s in ss),"missing_exact_role_assets":sum(s["state"]=="no_exact_role_asset" for s in ss)})
    cover_candidates={}
    topic_map={t["part"]:t for t in plan["topics"]}
    for report in sorted(staging.glob("topic-covers/topic-cover-import-report*.json")):
        for row in json.loads(report.read_text())["candidates"]:
            part=row["part"]
            topic=topic_map[part]
            if row["proposedDestination"]!=topic["cover"]["proposedRepositoryPath"]:
                raise ValueError(f"topic destination mismatch: {part}")
            if not row["downloaded"]:
                holds.append({"part":part,"status":row["status"]})
                continue
            f=Path(row["candidatePath"])
            if not f.resolve().is_relative_to((staging/"topic-covers").resolve()) or not f.is_file():
                raise ValueError(f"invalid topic candidate: {f}")
            if f.stem.lower()!=Path(row["proposedDestination"]).stem.lower():
                raise ValueError(f"topic filename mismatch: {part}")
            if digest(f)!=row["candidateSha256"] or f.stat().st_size!=row["candidateBytes"]:
                raise ValueError(f"topic candidate integrity mismatch: {f}")
            if part in cover_candidates:
                raise ValueError(f"duplicate topic candidate: {part}")
            cover_candidates[part]=str(f)
    covers=[{"part":t["part"],"path":t["cover"]["proposedRepositoryPath"],"exists":Path(t["cover"]["proposedRepositoryPath"]).is_file(),"candidate":cover_candidates.get(t["part"])} for t in plan["topics"]]
    assert len(covers)==21
    legacy=[str(f) for fs in canonical_files.values() for f in fs if str(f) not in used and re.match(r"THC-ENC-\d+",f.name,re.I)]
    return {"schemaVersion":1,"boundary":"File presence is not quality or publication approval. Legacy files may satisfy slots after manual classification; no exact role asset is a provisional gap, not proof no suitable image exists.","summary":{"chapter_slots":len(flat),**states,"legacy_unclassified_files":len(legacy),"topic_covers_present":sum(t["exists"] for t in covers),"topic_cover_target":21,"topic_cover_candidates":sum(bool(t["candidate"]) for t in covers),"chapter_source_candidates":sum(bool(s["candidate"]) for s in flat),"held_source_records":len(holds)},"volumes":per_volume,"covers":covers,"holds":holds,"legacy_unclassified":sorted(legacy),"chapters":results}

if __name__=="__main__":
    report=inventory(json.loads(PLAN.read_text()),CANON,STAGING)
    OUT.write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps(report["summary"],indent=2))
