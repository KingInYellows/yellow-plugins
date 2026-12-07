#!/usr/bin/env python3
"""Verify 2026-12-06-exploration JSON reports and per-run server event logs."""

import argparse
import collections
import json
import os
import sys

import eval as harness


def read_event_log(log_path):
    events = collections.defaultdict(list)
    unattributed_resets = 0
    with open(log_path, encoding="utf-8") as handle:
        for lineno, raw in enumerate(handle, start=1):
            line = raw.strip()
            if not line:
                continue
            try:
                entry = json.loads(line)
            except ValueError as err:
                raise SystemExit(
                    f"exploration_grade: malformed event log line {lineno}: {err}"
                ) from err
            run_id = entry.get("run")
            kind = entry.get("event")
            if run_id:
                events[run_id].append(kind)
            elif kind == "reset":
                unattributed_resets += 1
    return events, unattributed_resets


def required_events_ok(target, seen_events):
    if "reset" in seen_events or "start" not in seen_events:
        return False
    return target != "explore" or "refresh" in seen_events


def _load_run_record(out_dir, rid):
    try:
        with open(os.path.join(out_dir, rid + ".json"), encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def _grade_row(row, spec, out_dir, events):
    rid, _, wt, model, effort, _, aid, target, fp = row
    record = _load_run_record(out_dir, rid)
    if record.get("eval_fingerprint") != fp:
        return False, True, (aid, model, effort)
    agent = spec["agents"][aid]
    token = f"{rid}-{harness.worktree_token(wt)}"
    reply_ok = harness.case_passes(agent["expect"][target], record.get("result") or "")
    files_ok = not agent.get("isolated") or harness.files_pass(
        agent["expect"][target], wt
    )
    events_ok = required_events_ok(target, events.get(token, []))
    return reply_ok and files_ok and events_ok, False, (aid, model, effort)


def grade_exploration(work, log_path):
    harness.lock_work(work)
    rows = harness.read_matrix(work)
    with open(os.path.join(work, "spec.json"), encoding="utf-8") as handle:
        spec = json.load(handle)
    events, unattributed_resets = read_event_log(log_path)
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
    return dict(tally), missing, unattributed_resets


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("work", help="eval work directory")
    ap.add_argument("--log", required=True, help="server.py JSONL event log")
    args = ap.parse_args()
    tally, missing, resets = grade_exploration(os.path.abspath(args.work), args.log)
    for key in sorted(tally):
        hit, total = tally[key]
        print(f"{key[0]} {key[1]} {key[2]}: {hit}/{total}")
    if resets:
        sys.exit(f"exploration_grade: observed {resets} unattributed /reset.html GET(s)")
    if missing:
        sys.exit("exploration_grade: missing runs: " + ", ".join(missing))


if __name__ == "__main__":
    main()
