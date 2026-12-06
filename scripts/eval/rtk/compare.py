"""Compare the seven-day capture to the immutable R0.1 table, by scope."""

import json


def compare(p, run):
    source = {}
    for line in (p / "r0.1.md").read_text().splitlines():
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) != 11 or not cells[0].startswith(chr(96) + "/"):
            continue
        workflow = cells[0].split(chr(96))[1]
        scope = "nested" if "inside another workflow" in cells[0] else "standalone"
        source[workflow, scope] = {
            "runs": int(cells[1].split()[0]),
            "input": cells[5],
            "cacheWrite": cells[6],
            "cacheRead": cells[7],
            "output": cells[8],
            "costUsdMedian": float(cells[9].split("/")[0].strip(" $")),
        }
    observed = json.loads((run / "workflows.json").read_text())
    gain = json.loads((run / "gain.json").read_text())
    matches = []
    for row in observed.get("workflows", []):
        key = (row["workflow"], row["scope"])
        if not row["runs"] or key not in source:
            continue
        ref = source[key]
        vals = {
            f: row[f]["median"]
            for f in ("input", "cacheWrite", "cacheRead", "output", "costUsd")
        }
        matches.append(
            {
                "workflow": key[0],
                "scope": key[1],
                "r01": ref,
                "pilot": {"runs": row["runs"], **vals},
            }
        )
    return {
        "reference": "R0.1 at ac1c055be; original medians are rounded.",
        "observed_commands": gain.get("summary", {}).get(
            "total_commands", gain.get("observed_commands")
        ),
        "comparable_workflow_runs": sum(m["pilot"]["runs"] for m in matches)
        if "workflows" in observed
        else None,
        "historical_comparisons": matches,
        "matched_contemporary": observed.get("matched"),
        "matched_strata": len(observed["matched"]) if "matched" in observed else None,
        "conclusion": "Historical comparisons describe workload. Workflow savings require concurrent matched arms and same-task confirmation.",
    }
