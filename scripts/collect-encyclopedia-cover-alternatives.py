#!/usr/bin/env python3
"""Stage alternate topic covers without replacing the primary review files."""
import importlib.util
import json
import time
from pathlib import Path

SPEC=importlib.util.spec_from_file_location("covers",Path(__file__).with_name("collect-encyclopedia-topic-cover-images.py"))
covers=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(covers)
covers.ROOT=Path("content/encyclopedia/visual-source-candidates/topic-cover-alternatives/batch-01")
REGISTER=Path("docs/encyclopedia-topic-cover-alternative-register-01.json")

def main():
    covers.collector.self_test()
    topics={t["part"]:t for t in json.loads(covers.PLAN.read_text())["topics"]}
    rows=json.loads(REGISTER.read_text())["candidates"]
    assert sorted(r["part"] for r in rows)==[6,12,16,18]
    targets=[covers.destination(r,topics) for r in rows]
    assert len(set(targets))==4 and all(p.parent==covers.ROOT for p in targets)
    results=[]
    for row in rows:
        try:
            results.append(covers.stage(row,topics))
        except Exception as exc:
            results.append(dict(row,status="blocked_import",downloaded=False,importError=str(exc)))
        time.sleep(1.5)
    covers.ROOT.mkdir(parents=True,exist_ok=True)
    report={"schemaVersion":1,"boundary":"Alternatives only; independent review and publication pending.","summary":{"registered":len(rows),"staged":sum(r["downloaded"] for r in results),"blocked":sum(not r["downloaded"] for r in results)},"candidates":results}
    (covers.ROOT/"alternative-import-report.json").write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    print(json.dumps(report["summary"]))
    if not report["summary"]["staged"]:
        raise SystemExit("No alternatives staged")

if __name__=="__main__":
    main()
