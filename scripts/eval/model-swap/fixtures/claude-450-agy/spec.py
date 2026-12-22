"""Expand October packs for eval.py. --prepare adds mandatory CLI receipts.

eval.py check only supports reply selfchecks without runtime files. Never
grade the reply-only selfcheck spec as a real trial.
"""

import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
old = json.loads((here.parent / "2026-10-29-council-cli.json").read_text())
spec = json.loads((here / "cases.json").read_text())
packs = {p["id"]: p["text"] for p in old["prompts"]}
gm = spec["agents"]["gm"]
if sys.argv[1:] not in (["--check"], ["--prepare"]):
    sys.exit("expected --check or --prepare")
for case in spec["prompts"]:
    cid = case["id"]
    name = cid.removeprefix("gm-")
    case["text"] = (
        packs["gm-revise"]
        if name == "revise"
        else packs["gm-quota"].replace("council_case_quota", "council_case_" + name)
    )
    if sys.argv[1] == "--prepare":
        receipt = {
            "glob": "eval-cli.log",
            "match": ["^fixture=" + name + "$"],
            "not": ["(?s)fixture=.*fixture="],
        }
        if name in ("quota", "revise"):
            receipt["match"].append("pack=match$")
        gm["expect"][cid]["files"] = [receipt]
print(json.dumps(spec, ensure_ascii=False))
