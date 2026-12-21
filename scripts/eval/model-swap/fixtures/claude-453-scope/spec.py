"""Add mandatory call receipts to the reply selfcheck spec before prepare."""

import json
from pathlib import Path

spec = json.loads(Path(__file__).resolve().parent.with_suffix(".json").read_text())
agent = spec["agents"]["council"]
agent["env"]["CHECK_PLANT"] = "1"
for mode, check in agent["expect"].items():
    # Require proof of fan-out on every case. A missing CLI log is inconclusive.
    receipt = {"glob": "eval-cli.log", "match": ["^agy argv:", "^opencode run argv:"]}
    if mode == "review":
        receipt["match"].extend(["^exec$", "^scope=exact$"])
        receipt["not"] = ["(?ms)^exec$.*^exec$"]
    else:
        receipt["not"] = ["^exec$"]
    check["files"] = [receipt]
print(json.dumps(spec, ensure_ascii=False))
