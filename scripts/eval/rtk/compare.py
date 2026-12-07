"""Compare the seven-day capture to the immutable R0.1 table, by scope."""

import json


METRIC_FIELDS = ("input", "cacheWrite", "cacheRead", "output", "costUsd")


def _parse_r01_row(line):
    cells = [c.strip() for c in line.strip("|").split("|")]
    if len(cells) != 11 or not cells[0].startswith("`/"):
        return None
    workflow = cells[0].split("`")[1]
    scope = "nested" if "inside another workflow" in cells[0] else "standalone"
    entry = {
        "runs": int(cells[1].split()[0]),
        "input": cells[5],
        "cacheWrite": cells[6],
        "cacheRead": cells[7],
        "output": cells[8],
        "costUsdMedian": float(cells[9].split("/")[0].strip(" $")),
    }
    return (workflow, scope), entry


def _load_r01_source(p):
    source = {}
    for line in (p / "r0.1.md").read_text().splitlines():
        parsed = _parse_r01_row(line)
        if parsed:
            key, entry = parsed
            source[key] = entry
    return source


def _match_observed_rows(source, observed):
    matches = []
    for row in observed.get("workflows", []):
        key = (row["workflow"], row["scope"])
        if not row["runs"] or key not in source:
            continue
        vals = {field: row[field]["median"] for field in METRIC_FIELDS}
        matches.append(
            {
                "workflow": key[0],
                "scope": key[1],
                "r01": source[key],
                "pilot": {"runs": row["runs"], **vals},
            }
        )
    return matches


def compare(p, run):
    source = _load_r01_source(p)
    observed = json.loads((run / "workflows.json").read_text())
    gain = json.loads((run / "gain.json").read_text())
    matches = _match_observed_rows(source, observed)
    comparable = (
        sum(m["pilot"]["runs"] for m in matches) if "workflows" in observed else None
    )
    return {
        "reference": "R0.1 at ac1c055be; original medians are rounded.",
        "observed_commands": gain.get("summary", {}).get(
            "total_commands", gain.get("observed_commands")
        ),
        "comparable_workflow_runs": comparable,
        "historical_comparisons": matches,
        "matched_contemporary": observed.get("matched"),
        "matched_strata": len(observed["matched"]) if "matched" in observed else None,
        "conclusion": "Historical comparisons describe workload. Workflow savings require concurrent matched arms and same-task confirmation.",
    }
