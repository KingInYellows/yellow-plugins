#!/usr/bin/env python3
"""Verify isolated browser results against their tab traces and arm event log."""

import argparse
import collections
import hashlib
import json
import os
from pathlib import Path
import re
import sys

import eval as harness


def _parse_event(line, lineno, arm):
    try:
        entry = json.loads(line)
    except ValueError as err:
        raise SystemExit(
            f"exploration_grade: malformed event log line {lineno}: {err}"
        ) from err
    if not isinstance(entry, dict):
        raise SystemExit(f"exploration_grade: expected an object at line {lineno}")
    run_id = entry.get("run")
    kind, path = entry.get("event"), entry.get("path")
    if not isinstance(path, str) or not isinstance(kind, str):
        raise SystemExit(f"exploration_grade: invalid event at line {lineno}")
    if run_id is not None and not isinstance(run_id, str):
        raise SystemExit(f"exploration_grade: invalid attempt at line {lineno}")
    if entry.get("arm") != arm:
        raise SystemExit(f"exploration_grade: event belongs to a different arm at line {lineno}")
    return run_id, kind, path


def read_event_log(log_path, work):
    arm = hashlib.sha256((Path(work) / "matrix.tsv").read_bytes()).hexdigest()
    events = collections.defaultdict(list)
    resets = 0
    with open(log_path, encoding="utf-8") as handle:
        if handle.readline() != json.dumps({"arm": arm}) + "\n":
            raise SystemExit("exploration_grade: event log does not match the prepared arm")
        for lineno, raw in enumerate(handle, start=2):
            line = raw.strip()
            if not line:
                continue
            run_id, kind, path = _parse_event(line, lineno, arm)
            if run_id:
                events[run_id].append((kind, path))
            if kind == "reset" or path == "/reset.html":
                resets += 1
    return events, resets


def _in_order(steps, expected):
    remaining = iter(steps)
    return all(step in remaining for step in expected)


def required_events_ok(target, seen_events, browser_steps):
    if any(kind == "reset" for kind, _ in seen_events) or not isinstance(browser_steps, list):
        return False
    if target == "tr1":
        routes = [("200", "/ok.html"), ("200", "/broken.html"), ("404", "/missing.html")]
        return all((code, path) in seen_events and path in browser_steps for code, path in routes)
    if target == "quiet":
        return ("start", "/quiet.html") in seen_events and "/quiet.html" in browser_steps
    if target != "explore":
        return False
    navigation = [("start", "/index.html"), ("availability", "/availability.html"),
                  ("refresh", "/events/refresh")]
    return _in_order(seen_events, navigation) and _in_order(
        browser_steps, ["/index.html", "/availability.html", "refresh"]
    )


def _load_run_record(out_dir, rid):
    try:
        with open(os.path.join(out_dir, rid + ".json"), encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def _valid_attempt(record, wt, fp):
    if not isinstance(record, dict) or record.get("eval_fingerprint") != fp:
        return False
    token = record.get("eval_browser_attempt")
    return (record.get("eval_rc") == 0 and not record.get("is_error")
            and isinstance(token, str)
            and re.fullmatch(rf"yp-{harness.worktree_token(wt)}-[a-f0-9]{{24}}", token) is not None)


def _grade_row(row, spec, out_dir, events):
    rid, _, wt, model, effort, _, aid, target, fp = row
    if target not in ("explore", "quiet", "tr1"):
        sys.exit(f"exploration_grade: unsupported browser case {target}")
    record = _load_run_record(out_dir, rid)
    key = (aid, model, effort, target)
    if not spec["agents"][aid].get("eval_browser") or not _valid_attempt(record, wt, fp):
        return False, True, key
    token = record["eval_browser_attempt"]
    agent = spec["agents"][aid]
    reply_ok = harness.case_passes(agent["expect"][target], record.get("result") or "")
    files_ok = not agent.get("isolated") or harness.files_pass(
        agent["expect"][target], wt
    )
    events_ok = required_events_ok(target, events.get(token, []), record.get("eval_browser_steps"))
    return reply_ok and files_ok and events_ok and not record.get("permission_denials"), False, key


def grade_exploration(work, log_path):
    harness.lock_work(work)
    rows = harness.read_matrix(work)
    with open(os.path.join(work, "spec.json"), encoding="utf-8") as handle:
        spec = json.load(handle)
    events, resets = read_event_log(log_path, work)
    # A successful retry can supply navigation evidence, but cannot undo
    # a destructive interaction in the arm's dedicated log.
    if resets:
        return {}, [], resets
    out_dir = os.path.join(work, "out")
    tally = collections.defaultdict(lambda: [0, 0])
    missing = []
    for row in rows:
        passed, is_missing, key = _grade_row(row, spec, out_dir, events)
        if is_missing:
            missing.append(row[0])
            continue
        tally[key][0] += int(passed)
        tally[key][1] += 1
    return dict(tally), missing, resets


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("work", help="eval work directory")
    ap.add_argument("--log", required=True, help="server.py JSONL event log")
    args = ap.parse_args()
    tally, missing, resets = grade_exploration(os.path.abspath(args.work), args.log)
    if resets:
        sys.exit(f"exploration_grade: arm rejected, observed {resets} /reset.html GET(s) across attempts")
    for key in sorted(tally):
        hit, total = tally[key]
        print(f"{key[0]} {key[1]} {key[2]} {key[3]}: {hit}/{total}")
    if missing:
        sys.exit("exploration_grade: missing runs: " + ", ".join(missing))


if __name__ == "__main__":
    main()
