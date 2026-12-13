#!/usr/bin/env python3
"""Prepare one test-runner arm or check a row. Only 'launch' spends model usage."""

import argparse
from contextlib import ExitStack
import json
import os
from pathlib import Path
import re
import runpy
import sys
import threading
import urllib.request

import eval as harness
from exploration_grade import _grade_row, _load_run_record, read_event_log, receipt_ok, valid_count

FIXTURES = Path(harness.HERE) / "fixtures"
SERVER = FIXTURES / "2026-12-06-exploration/server.py"
# An import can write __pycache__ inside a fingerprinted fixture directory.
fixture = runpy.run_path(str(SERVER))


def arm_spec(suite, model, reps):
    if model not in ("sonnet", "haiku") or not valid_count(reps, 1):
        sys.exit("canary: expected sonnet/haiku and a positive rep count")
    if suite == "tr1":
        old = json.loads((FIXTURES / "2026-10-28-haiku-phase3b.json").read_text())
        agent = old["agents"]["tr"]
        del agent["env"]  # The harness binds a verified browser and unique session.
        agent.update(browser_session=True, require_bash=True, substitute_case_files=True)
        agent["fixtures"].append(str(SERVER.relative_to(harness.REPO)))
        spec = dict(agents={"tr": agent}, prompt_commit=old["prompt_commit"],
                    prompts=[p for p in old["prompts"] if p["id"] == "tr1"])
    else:
        spec = json.loads((FIXTURES / "2026-12-06-exploration.json").read_text())
    # Bind both suites to the launcher and the offline receipt checks.
    agent = spec["agents"]["tr"]
    agent["browser_protocol"] = harness.BROWSER_PROTOCOL
    for path in (Path(__file__), Path(harness.HERE) / "exploration_grade.py", Path(harness.HERE) / "eval.py"):
        agent["fixtures"].append(str(path.relative_to(harness.REPO)))
    key = agent["configs"]
    spec["configs"] = {key: [dict(model=model, effort="medium", reps=reps)]}
    return spec


def verify_spec(spec):
    """Require the registered suite, one model, and an identified browser."""
    harness.check_spec(spec)
    agent = spec["agents"].get("tr", {})
    configs = spec["configs"].get(agent.get("configs"), [])
    if set(spec["agents"]) != {"tr"} or not spec.get("eval_inputs") or len(configs) != 1:
        sys.exit("canary: prepare one browser arm first")
    model, reps = configs[0]["model"], configs[0]["reps"]
    suite = "tr1" if "tr1" in agent.get("expect", {}) else "explore"
    expected = arm_spec(suite, model, reps)
    harness.check_spec(expected)
    expected["agents"]["tr"]["eval_browser"] = agent.get("eval_browser")
    expected.update(eval_allow_bash="1", eval_inputs=spec["eval_inputs"])
    if spec != expected or not agent.get("eval_browser"):
        sys.exit("canary: unsupported or changed browser spec, prepare a fresh arm")
    return model, reps


def registered_matrix(work, spec, cases, model, reps):
    agent = spec["agents"]["tr"]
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
            fp = harness.prompt_fingerprint(
                agent, agent["expect"][target], cases[target], spec["prompt_commit"],
                model, "medium", system, prompt, {}, True, harness.worktree_token(tree), *inputs)
            registered.append([name, system, tree, model, "medium", prompt, "tr", target, fp])
    return registered


def verify_matrix(work, spec, rows):
    """Reconstruct the whole matrix before selecting a single owned directory."""
    model, reps = verify_spec(spec)
    cases = {case["id"]: case for case in spec["prompts"]}
    if len(rows) != reps * len(cases):
        sys.exit("canary: incomplete matrix")
    if rows != registered_matrix(work, spec, cases, model, reps):
        sys.exit("canary: matrix or prompt changed since prepare")
    return cases


def select_row(work, spec, rows, rid):
    cases = verify_matrix(work, spec, rows)
    harness.verify_run_inputs(spec, rows)
    for row in rows:
        if row[0] == rid:
            return row, cases
    sys.exit("canary: unknown row, choose a run ID from the prepared matrix")


class CanaryHandler(fixture["ExplorationHandler"]):
    # A client that stalls mid-header must not hold up server_close forever.
    timeout = 5


class StructuredHandler(CanaryHandler):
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


def reset_marker(work):
    import hashlib
    arm = hashlib.sha256((work / "matrix.tsv").read_bytes()).hexdigest()
    return work / (".reset-" + arm)


def remember_reset(work):
    # Exclusive creation makes repeated observations idempotent.
    try:
        reset_marker(work).touch(exist_ok=False)
    except FileExistsError:
        pass


def verified_events(log, work, prior=b""):
    if not log.is_file() or log.is_symlink():
        sys.exit("canary: missing or invalid prior arm log")
    if prior and not log.read_bytes().startswith(prior):
        sys.exit("canary: prior arm log was truncated or replaced")
    events, resets = read_event_log(log, work)
    if resets:
        remember_reset(work)
        sys.exit("canary: Reset observed, this arm is disqualified")
    return events


def serve_one(work, log, row, spec, token, budget, prior):
    def validate(record):
        # Stop accepting, then drain all admitted requests before checking
        # for Reset. This runs after browser cleanup, before publication.
        stack.close()
        verified_events(log, work, prior)
        if not receipt_ok(record, row, token, budget):
            # Keep the captured tab trace for diagnosis only. A raw receipt
            # survives even if the enriched write is interrupted.
            bad = work / "out" / (row[0] + ".bad")
            os.replace(bad.with_suffix(".json"), bad)
            harness.write_atomic(str(bad), json.dumps(record) + "\n")
            sys.exit("canary: invalid attempt, model, tool use or cost. Check the saved receipt")
        record["eval_canary"] = dict(protocol=harness.BROWSER_PROTOCOL, inputs=spec["eval_inputs"],
                                     attempt=token, budget_usd=budget)

    structured = row[7] == "tr1"
    port = 8765 if structured else 8766
    # The fixture creates a missing log. Never restart an existing arm that way.
    if prior:
        verified_events(log, work, prior)
    with ExitStack() as stack:
        server = stack.enter_context(fixture["create_server"](port, log, work))
        write = server.events.write

        def record(event, route, query):
            if event == "reset" or route == "/reset.html":
                remember_reset(work)
            write(event, route, query)

        server.events.write = record
        server.daemon_threads = False  # server_close joins non-daemon handlers.
        server.RequestHandlerClass = CanaryHandler
        if structured:
            server.attempt = token
            server.RequestHandlerClass = StructuredHandler
        worker = threading.Thread(target=server.serve_forever)
        worker.start()
        stack.callback(worker.join)
        stack.callback(server.shutdown)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f"http://127.0.0.1:{server.server_port}/ready", timeout=5) as response:
            if response.read() != (server.events.arm + "\n").encode():
                sys.exit("canary: unexpected readiness identity")
        verified_events(log, work, prior)
        _, rc = harness._run_row(row, spec["agents"], str(work / "out"), "1", token,
                                 validate_browser=validate)
    events = verified_events(log, work, prior)
    if rc:
        sys.exit("canary: launch, capture or close failed, preserve the attempt before retrying")
    return events


def budget_cap():
    budget = os.environ.get("EVAL_MAX_BUDGET_USD", "")
    if not re.fullmatch(r"0\.\d+", budget) or not 0 < float(budget) <= 0.75:
        sys.exit("canary: set EVAL_MAX_BUDGET_USD to an approved positive cap up to 0.75")
    return float(budget)


def arm_evidence(work, rid):
    log = work.with_name(work.name + "-events.jsonl")
    out = work / "out"
    if log.is_symlink() or out.resolve() != out:
        sys.exit("canary: expected plain evidence paths")
    prior = b""
    if log.is_file():
        prior = log.read_bytes()
        verified_events(log, work, prior)
    elif log.exists() or any(out.iterdir()) or any((work / "prompts").glob("*.attempt.txt")):
        sys.exit("canary: missing arm log for existing attempts")
    if os.path.lexists(reset_marker(work)):
        sys.exit("canary: Reset observed, this arm is disqualified")
    if any(out.glob(rid + ".*")):
        sys.exit("canary: row has evidence, grade it or archive a failed attempt before retrying")
    return log, prior


def canary(work, rid, launch):
    work = Path(work).resolve()
    budget = budget_cap()
    harness.lock_work(str(work))
    spec = json.loads((work / "spec.json").read_text())
    row, cases = select_row(work, spec, harness.read_matrix(str(work)), rid)
    log, prior = arm_evidence(work, rid)
    if not launch:
        print(f"{rid}: preflight only, no launch. Arm log: {log}")
        return
    token = harness._refresh_isolated_trees([row], spec["agents"], cases, str(work), spec)[rid]
    events = serve_one(work, log, row, spec, token, budget, prior)
    out = work / "out"
    record = _load_run_record(out, rid)
    passed, missing, _ = _grade_row(row, spec, out, events)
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
