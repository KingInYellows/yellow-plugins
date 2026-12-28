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
    return _exploratory_events_ok(target, seen_events, browser_steps)


def _exploratory_events_ok(target, seen_events, browser_steps):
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


def valid_count(value, minimum=0):
    # JSON booleans are Python integers but never valid counters.
    return isinstance(value, int) and not isinstance(value, bool) and value >= minimum


def token_counts_ok(channel, output, *inputs):
    return valid_count(channel.get(output), 1) and all(valid_count(channel.get(key)) for key in inputs)


def successful_terminal(record):
    # Some clients omit the secondary diagnostics. Reject contradictory values.
    return (record.get("type") == "result" and record.get("subtype") == "success"
            and record.get("is_error") is False and record.get("stop_reason") == "end_turn"
            and record.get("terminal_reason", "completed") == "completed"
            and record.get("api_error_status") is None and isinstance(record.get("result"), str))


def first_party_usage(record, expected):
    models = record.get("modelUsage")
    if not isinstance(models, dict) or list(models) != [expected]:
        return None
    model = models[expected]
    if (not isinstance(model, dict) or model.get("canonicalModel") != expected
            or model.get("provider") != "firstParty"):
        return None
    return model


def tools_ok(record, usage, model):
    tools = usage.get("server_tool_use")
    if not isinstance(tools, dict) or set(tools) != {"web_search_requests", "web_fetch_requests"}:
        return False
    counts = (*tools.values(), model.get("webSearchRequests"), model.get("webFetchRequests", 0),
              record.get("safety_stops", 0))
    return record.get("permission_denials") == [] and all(valid_count(n) and n == 0 for n in counts)


def usage_ok(record, model):
    # The terminal usage may cover fewer turns than the per-model totals.
    usage = record.get("usage")
    return (isinstance(usage, dict) and tools_ok(record, usage, model)
            and token_counts_ok(usage, "output_tokens", "input_tokens", "cache_read_input_tokens",
                                "cache_creation_input_tokens")
            and token_counts_ok(model, "outputTokens", "inputTokens", "cacheReadInputTokens",
                                "cacheCreationInputTokens"))


def cost_ok(record, model, budget):
    cost = record.get("total_cost_usd")
    amounts = (cost, model.get("costUSD"), budget)
    return (all(isinstance(n, (int, float)) and not isinstance(n, bool) for n in amounts)
            and 0 < cost <= budget <= 0.75 and model["costUSD"] == cost)


# Register one exact first-party ID per arm. Recheck the aliases on a
# client change and prepare fresh arms. This file is a fingerprinted input.
BROWSER_MODELS = {"sonnet": "claude-sonnet-5-6", "haiku": "claude-haiku-5-5"}


def receipt_ok(record, row, token, budget):
    if not _valid_attempt(record, row[2], row[8]):
        return False
    if row[3] not in BROWSER_MODELS:
        return False
    model = first_party_usage(record, BROWSER_MODELS[row[3]])
    return (model is not None and record["eval_browser_attempt"] == token
            and valid_count(record["eval_rc"]) and successful_terminal(record)
            and usage_ok(record, model) and cost_ok(record, model, budget))


def _canary_proof(record, row, spec):
    proof = record.get("eval_canary")
    return (isinstance(proof, dict) and proof.get("protocol") == harness.BROWSER_PROTOCOL
            and bool(spec.get("eval_inputs")) and proof.get("inputs") == spec["eval_inputs"]
            and receipt_ok(record, row, proof.get("attempt"), proof.get("budget_usd")))


def _qualified(record, row, spec):
    agent = spec["agents"][row[6]]
    if not agent.get("eval_browser") or not _valid_attempt(record, row[2], row[8]):
        return False
    if not harness.needs_canary(agent, row[8]):
        return "eval_canary" not in record
    return (agent.get("browser_protocol") == harness.BROWSER_PROTOCOL
            and row[8].startswith(harness.BROWSER_PROTOCOL + ":") and _canary_proof(record, row, spec))


def _grade_row(row, spec, out_dir, events):
    rid, _, wt, model, effort, _, aid, target, _ = row
    if target not in ("explore", "quiet", "tr1"):
        sys.exit(f"exploration_grade: unsupported browser case {target}")
    record = _load_run_record(out_dir, rid)
    key = (aid, model, effort, target)
    if not _qualified(record, row, spec):
        return False, True, key
    token = record["eval_browser_attempt"]
    agent = spec["agents"][aid]
    reply_ok = harness.case_passes(agent["expect"][target], record.get("result") or "")
    files_ok = not agent.get("isolated") or harness.files_pass(
        agent["expect"][target], wt
    )
    events_ok = required_events_ok(target, events.get(token, []), record.get("eval_browser_steps"))
    return reply_ok and files_ok and events_ok and not record.get("permission_denials"), False, key


def _check_canary_inputs(work, spec, rows):
    if not any(harness.needs_canary(spec["agents"][r[6]], r[8]) for r in rows):
        return
    # Regrade using the recorded installation, without probing or launching it.
    harness.check_spec(spec)
    if spec.get("eval_allow_bash") != "1" or spec.get("eval_inputs") != harness.inputs_digest(spec, rows, "1"):
        sys.exit("exploration_grade: missing or stale canary inputs, use the matching prepared arm")

    from browser_canary import reset_marker, verify_matrix
    verify_matrix(work, spec, rows)
    return os.path.lexists(reset_marker(work))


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
    if _check_canary_inputs(Path(work), spec, rows):
        return {}, [], 1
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
