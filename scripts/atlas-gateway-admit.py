#!/usr/bin/env python3
"""Refuse inconclusive public observations; admit only a missing SVG or stale bytes."""
from __future__ import annotations
import json
import os
from pathlib import Path
import re
from runpy import run_path
import sys

pack = run_path(str(Path(__file__).with_name("package-atlas-runtime-patch.py")))
PATHS = set(pack["PAYLOAD_PATHS"])
PAGE = pack["PAGE"]
SYSTEMS = pack["SYSTEMS"]
SVG = pack["SVG"]


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def admit(review: dict, transaction: dict, public: dict, head: str) -> dict:
    require(bool(re.fullmatch(r"[0-9a-f]{40}", head)), "expected a full source SHA")
    require(all(receipt["sourceRevision"] == head for receipt in (review, transaction, public)),
            "Atlas receipt source mismatch")
    require(set(review["files"]) == PATHS, "Atlas review does not match the exact release scope")
    require(review["canonicalToolsRevision"] == public["canonicalToolsRevision"], "canonical Tools pin mismatch")
    review_sha, upload_sha = review["archiveSha256"], transaction["transactionSha256"]
    require(review_sha == transaction["reviewSha256"] == public["archiveSha256"], "Atlas review digest mismatch")
    require(all(re.fullmatch(r"[0-9a-f]{64}", digest) for digest in (review_sha, upload_sha)), "invalid Atlas digest")
    rows = public["responses"]
    require(len(rows) == len(PATHS) and {row["path"] for row in rows} == {"/" + path for path in PATHS},
            "Atlas readback path set mismatch")
    changed = False
    for row in rows:
        path = row["path"][1:]
        if row.get("ok") is True:
            expected = review["files"][path]
            require(row.get("sha256") == expected["sha256"] and row.get("size") == expected["size"],
                    f"verified bytes do not match qualification: {path}")
            continue
        require(row.get("ok") is False, f"missing validation outcome: {path}")
        reason = row.get("reason")
        if path == PAGE:
            previous = review["files"][PAGE].get("previousSha256")
            require(reason == "known-unversioned-landing" and previous == pack["PRIOR_PAGE_SHA256"]
                    and row.get("sha256") == previous,
                    "Atlas landing differs beyond its qualified predecessor; refusing to publish")
            changed = True
            continue
        if path == SYSTEMS:
            previous = review["files"][SYSTEMS].get("previousSha256")
            require(reason == "known-prior-v3" and previous == pack["PRIOR_SYSTEMS_SHA256"]
                    and row.get("sha256") == previous,
                    "Atlas v3 differs beyond its qualified predecessor; refusing to publish")
            changed = True
            continue
        require(reason in ("size-mismatch", "sha256-mismatch") or
                (path == SVG and reason == "http-status" and row.get("status") == 404),
                f"readback is inconclusive; refusing to publish {path}: {reason}")
        changed = True
    require(public.get("ok") is (not changed), "Atlas report contradicts its per-file evidence")
    return {"changed": str(changed).lower(), "review_sha": review_sha, "transaction_sha": upload_sha}


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("expected review, transaction and public receipts")
    try:
        review, transaction, public = [json.loads(Path(p).read_text()) for p in sys.argv[1:]]
        result = admit(review, transaction, public, os.environ.get("GITHUB_SHA", ""))
        expected = (os.environ.get("ATLAS_APPROVED_REVIEW_SHA"), os.environ.get("ATLAS_APPROVED_TRANSACTION_SHA"))
        if any(value is not None for value in expected):
            require((result["review_sha"], result["transaction_sha"]) == expected,
                    "requalified Atlas bytes differ from the approved preflight")
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            for key, value in result.items():
                print(f"{key}={value}", file=out)
        print(json.dumps(result, sort_keys=True))
    except (OSError, KeyError, TypeError, ValueError) as error:
        raise SystemExit(f"Atlas preflight refused: {error}") from None


if __name__ == "__main__":
    main()
