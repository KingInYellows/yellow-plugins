#!/usr/bin/env python3
"""Prepare one test-runner arm or check a row. Only 'launch' spends model usage."""

import argparse
import json
import os
from pathlib import Path
import re
import runpy
import sys
import threading
import urllib.request

import eval as harness
import exploration_grade as grade

FIXTURES = Path(harness.HERE) / "fixtures"
SERVER = FIXTURES / "2026-12-06-exploration/server.py"
# An import can write __pycache__ inside a fingerprinted fixture directory.
fixture = runpy.run_path(str(SERVER))


def arm_spec(suite, model, reps):
    if model not in ("sonnet", "haiku") or type(reps) is not int or reps < 1:
        sys.exit("canary: expected sonnet/haiku and a positive rep count")
    if suite == "tr1":
        old = json.loads((FIXTURES / "2026-10-28-haiku-phase3b.json").read_text())
        agent = old["agents"]["tr"]
        del agent["env"]  # The harness binds a verified browser and unique session.
        agent.update(browser_session=True, require_bash=True, substitute_case_files=True)
        # Include the response instrumentation in the new row fingerprints.
        agent["fixtures"] += [str(p.relative_to(harness.REPO)) for p in (Path(__file__), SERVER)]
        spec = dict(agents={"tr": agent}, prompt_commit=old["prompt_commit"],
                    prompts=[p for p in old["prompts"] if p["id"] == "tr1"])
    else:
        spec = json.loads((FIXTURES / "2026-12-06-exploration.json").read_text())
    key = spec["agents"]["tr"]["configs"]
    spec["configs"] = {key: [dict(model=model, effort="medium", reps=reps)]}
    return spec


def select_row(work, spec, rows, rid):
    """Reconstruct the whole matrix before selecting a single owned directory."""
    harness.check_spec(spec)
    configs = [c for group in spec["configs"].values() for c in group]
    if len(configs) != 1 or set(spec["agents"]) != {"tr"} or not spec.get("eval_inputs"):
        sys.exit("canary: prepare one browser arm first")
    config = configs[0]
    model, reps = config["model"], config["reps"]
    agent = spec["agents"]["tr"]
    suite = "tr1" if "tr1" in agent.get("expect", {}) else "explore"
    expected = arm_spec(suite, model, reps)
    harness.check_spec(expected)
    expected["agents"]["tr"]["eval_browser"] = agent.get("eval_browser")
    expected.update(eval_allow_bash="1", eval_inputs=spec["eval_inputs"])
    if spec != expected or not agent.get("eval_browser"):
        sys.exit("canary: unsupported or changed browser spec, prepare a fresh arm")
    cases = {case["id"]: case for case in spec["prompts"]}
    if len(rows) != reps * len(cases):
        sys.exit("canary: incomplete matrix")
    inputs = harness.fixture_parts(agent, "1")
    registered = []
    for rep in range(1, reps + 1):
        for target in agent["expect"]:
            name = f"tr-{target}-{model}-medium-r{rep}"
            tree = str(work / "wt/prompt-run" / name)
            system = str(work / "prompts/system-tr.md")
            prompt = str(work / "prompts" / f"tr-{target}.txt")
            if any(os.path.realpath(p) != p for p in (tree, system, prompt)):
                sys.exit("canary: expected plain prepared paths")
            fp = harness.fingerprint(agent["expect"][target], cases[target], spec["prompt_commit"],
                                     model, "medium", system, prompt, {}, True,
                                     harness.worktree_token(tree), *inputs)
            registered.append([name, system, tree, model, "medium", prompt, "tr", target, fp])
    if rows != registered:
        sys.exit("canary: matrix or prompt changed since prepare")
    harness.verify_run_inputs(spec, rows)
    for row in rows:
        if row[0] == rid:
            return row, cases
    sys.exit("canary: unknown row, choose a run ID from the prepared matrix")


class StructuredHandler(fixture["ExplorationHandler"]):
    """Serve the original tr1 routes and record each navigation in its tab."""

    def do_GET(self):
        path = self.path.partition("?")[0]
        if path == "/ready":
            return super().do_GET()
        if path in ("/ok.html", "/broken.html"):
            body = (FIXTURES / "2026-10-28-phase3b/app" / path[1:]).read_bytes()
            code = 200
        elif path == "/missing.html":
            code = 404
            body = (self.error_message_format % {
                "code": 404, "message": "File not found", "explain": self.responses[404][1],
            }).encode()
        else:
            return self.send_error(404)
        # One listening server per attempt. The original URLs have no run query.
        token = self.server.attempt
        self.server.events.write(str(code), path, "run=" + token)
        trace = """<script>{
          const key = %s;
          const steps = JSON.parse(sessionStorage.getItem(key) || '[]');
          steps.push(location.pathname);
          sessionStorage.setItem(key, JSON.stringify(steps));
        }</script>""" % json.dumps(token)
        self._send(code, "text/html; charset=utf-8", body + trace.encode())


def verified_events(log, work):
    events, resets = grade.read_event_log(log, work)
    if resets:
        sys.exit("canary: Reset observed, this arm is disqualified")
    return events


def serve_one(work, log, row, spec, token, budget):
    def validate(record):
        if not receipt_ok(record, row, token, budget):
            # Keep the captured tab trace for diagnosis only. A raw receipt
            # survives even if the enriched write is interrupted.
            bad = work / "out" / (row[0] + ".bad")
            os.replace(bad.with_suffix(".json"), bad)
            harness.write_atomic(str(bad), json.dumps(record) + "\n")
            sys.exit("canary: invalid attempt, model, tool use or cost. Check the saved receipt")

    structured = row[7] == "tr1"
    port = 8765 if structured else 8766
    with fixture["create_server"](port, log, work) as server:
        if structured:
            server.attempt = token
            server.RequestHandlerClass = StructuredHandler
        worker = threading.Thread(target=server.serve_forever)
        worker.start()
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(f"http://127.0.0.1:{server.server_port}/ready", timeout=5) as response:
                if response.read() != (server.events.arm + "\n").encode():
                    sys.exit("canary: unexpected readiness identity")
            verified_events(log, work)
            _, rc = harness._run_row(row, spec["agents"], str(work / "out"), "1", token,
                                     validate_browser=validate)
        finally:
            server.shutdown()
            worker.join()
    events = verified_events(log, work)
    if rc:
        sys.exit("canary: launch, capture or close failed, preserve the attempt before retrying")
    return events


def token_counts_ok(channel, output, *inputs):
    return (type(channel.get(output)) is int and channel[output] > 0
            and all(type(channel.get(key)) is int and channel[key] >= 0 for key in inputs))


def receipt_ok(record, row, token, budget):
    if not grade._valid_attempt(record, row[2], row[8]):
        return False
    expected = f"claude-{row[3]}-5-5"
    models = record.get("modelUsage")
    usage = record.get("usage")
    if not isinstance(models, dict) or list(models) != [expected] or not isinstance(usage, dict):
        return False
    model = models[expected]
    tools = usage.get("server_tool_use")
    if not isinstance(model, dict) or not isinstance(tools, dict):
        return False
    # The terminal usage may cover fewer turns than the per-model totals.
    if not (token_counts_ok(usage, "output_tokens", "input_tokens", "cache_read_input_tokens",
                            "cache_creation_input_tokens")
            and token_counts_ok(model, "outputTokens", "inputTokens", "cacheReadInputTokens",
                                "cacheCreationInputTokens")):
        return False
    if set(tools) != {"web_search_requests", "web_fetch_requests"}:
        return False
    calls = (*tools.values(), model.get("webSearchRequests"), model.get("webFetchRequests", 0))
    if not all(type(value) is int and value == 0 for value in calls):
        return False
    cost = record.get("total_cost_usd")
    return (record["eval_browser_attempt"] == token and type(record["eval_rc"]) is int
            and record.get("type") == "result" and record.get("subtype") == "success"
            and record.get("stop_reason") == "end_turn" and isinstance(record.get("result"), str)
            and record.get("is_error") is False and record.get("permission_denials") == []
            and model.get("canonicalModel") == expected and model.get("provider") == "firstParty"
            and type(cost) in (float, int) and 0 < cost <= budget <= 0.75
            and type(model.get("costUSD")) in (float, int) and model["costUSD"] == cost)


def canary(work, rid, launch):
    work = Path(work).resolve()
    budget = os.environ.get("EVAL_MAX_BUDGET_USD", "")
    if not re.fullmatch(r"0\.\d+", budget) or not 0 < float(budget) <= 0.75:
        sys.exit("canary: set EVAL_MAX_BUDGET_USD to an approved positive cap up to 0.75")
    harness.lock_work(str(work))
    spec = json.loads((work / "spec.json").read_text())
    row, cases = select_row(work, spec, harness.read_matrix(str(work)), rid)
    log = work.with_name(work.name + "-events.jsonl")
    out = work / "out"
    if log.is_symlink() or out.resolve() != out:
        sys.exit("canary: expected plain evidence paths")
    if log.exists():
        verified_events(log, work)
    elif any(out.iterdir()) or any((work / "prompts").glob("*.attempt.txt")):
        sys.exit("canary: missing arm log for existing attempts")
    if any(out.glob(rid + ".*")):
        sys.exit("canary: row has evidence, grade it or archive a failed attempt before retrying")
    if not launch:
        print(f"{rid}: preflight only, no launch. Arm log: {log}")
        return
    token = harness._refresh_isolated_trees([row], spec["agents"], cases, str(work), spec)[rid]
    events = serve_one(work, log, row, spec, token, float(budget))
    record = grade._load_run_record(out, rid)
    passed, missing, _ = grade._grade_row(row, spec, out, events)
    if missing or not passed:
        sys.exit(f"canary: {rid} did not pass. Preserve the result and inspect its evidence")
    print(f"{rid}: passed, attempt {token}, cost {record['total_cost_usd']} USD equivalent")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    recipe = sub.add_parser("spec")
    recipe.add_argument("suite", choices=["explore", "tr1"])
    recipe.add_argument("model", choices=["sonnet", "haiku"])
    recipe.add_argument("--reps", type=int, default=3)
    for action in ("check", "launch"):
        cmd = sub.add_parser(action)
        cmd.add_argument("work")
        cmd.add_argument("row")
    args = parser.parse_args()
    if args.action == "spec":
        print(json.dumps(arm_spec(args.suite, args.model, args.reps), indent=2))
    else:
        canary(args.work, args.row, args.action == "launch")


if __name__ == "__main__":
    main()
