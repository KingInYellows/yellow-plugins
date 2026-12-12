#!/usr/bin/env python3
"""Launch one research workflow with a shared provider-request budget."""

import argparse
from collections import Counter
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import re
import shlex
import shutil
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import uuid

PROVIDERS = ("ceramic", "deepwiki", "exa", "parallel", "perplexity", "tavily")
TOOL = re.compile(r"^mcp__(?:plugin_yellow-research_)?(" + "|".join(PROVIDERS) + r")__")
CONNECTOR = re.compile(r"^mcp__claude_ai_(Exa|Tavily)__")
GREP = "mcp__grep__searchGitHub"
CANARY = "mcp__plugin_yellow-research_exa__budget_probe"
MATCHER = "|".join((TOOL.pattern, CONNECTOR.pattern, "^" + GREP + "$"))
SCRIPT = Path(__file__).resolve()
REQUEST = re.compile(
    r"(reserve|success|failure):("
    + "|".join((*PROVIDERS, "grep"))
    + r"):(-|[0-9a-f]{64})"
)


class Budget:
    def __init__(self, limit):
        self.limit = limit
        self.counts = Counter()
        self.completed = Counter()
        self.failed = Counter()
        self.denials = Counter()
        self.awaiting_result = {}
        self.canary_denied = False
        self.lock = threading.Lock()

    def reserve(self, provider, canary=False, request_id="-"):
        with self.lock:
            if sum(self.counts.values()) >= self.limit:
                self.denials[provider] += 1
                self.canary_denied |= canary
                return False
            self.counts[provider] += 1
            if request_id != "-":
                self.awaiting_result.setdefault(request_id, provider)
            return True

    def observe(self, provider, request_id, failed):
        # A replayed event, a hook denial and an unknown ID cannot count
        # towards a completed call or replenish the reservation allowance.
        with self.lock:
            if self.awaiting_result.get(request_id) != provider:
                return
            # Retain the ID across resumes so a replayed pre/post pair cannot
            # claim a second completion for the same tool use.
            self.awaiting_result[request_id] = None
            self.completed[provider] += 1
            if failed:
                self.failed[provider] += 1

    def request(self, message):
        if message == "exa:probe":
            admitted = self.reserve("exa", canary=True)
        else:
            match = REQUEST.fullmatch(message)
            if not match:
                return b"invalid\n"
            action, provider, request_id = match.groups()
            if action != "reserve":
                self.observe(provider, request_id, failed=action == "failure")
                return b"received\n"
            admitted = self.reserve(provider, request_id=request_id)
        return b"reserved\n" if admitted else b"exhausted\n"

    def extend(self, amount):
        with self.lock:
            self.limit += amount

    def report(self):
        with self.lock:
            return {
                "limit": self.limit,
                "reserved": sum(self.counts.values()),
                "denied": sum(self.denials.values()),
                "providers": dict(sorted(self.counts.items())),
                "observed": sum(self.completed.values()),
                "completed": dict(sorted(self.completed.items())),
                "failed": dict(sorted(self.failed.items())),
                "pending": dict(sorted((self.counts - self.completed).items())),
                "denials": dict(sorted(self.denials.items())),
            }


class Reservation(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(2)
        try:
            message = self.rfile.readline(96).decode("ascii").rstrip("\n")
            self.wfile.write(self.server.budget.request(message))
        except (OSError, UnicodeError):
            return


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True
    request_queue_size = 128


@contextmanager
def reserve_server(directory, budget):
    address = str(directory / "calls.sock")
    with Server(address, Reservation) as server:
        server.budget = budget
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield address
        finally:
            server.shutdown()
            worker.join()


def ask_server(address, message):
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(2)
        client.connect(address)
        client.sendall((message + "\n").encode("ascii"))
        with client.makefile("rb") as response:
            return response.readline(32)


def hook_message(event, action):
    name = event["tool_name"]
    if name == CANARY and action == "reserve":
        return "exa:probe"
    match = TOOL.match(name) or CONNECTOR.match(name)
    provider = match[1].lower() if match else "grep" if name == GREP else None
    if not provider:
        raise ValueError("unexpected tool")
    # Send only a fixed-size digest, never the host's raw ID or tool data.
    call_id = event.get("tool_use_id")
    key = (
        hashlib.sha256(call_id.encode()).hexdigest()
        if isinstance(call_id, str) and call_id
        else "-"
    )
    return f"{action}:{provider}:{key}"


def observe_hook(address):
    try:
        event = json.load(sys.stdin)
        action = {"PostToolUse": "success", "PostToolUseFailure": "failure"}[
            event["hook_event_name"]
        ]
        if not event.get("is_interrupt"):
            ask_server(address, hook_message(event, action))
    except (OSError, KeyError, TypeError, ValueError):
        # The reservation remains pending. Reporting never changes a result.
        pass
    print('{"continue":true}')
    return 0


def reserve_hook(address):
    try:
        event = json.load(sys.stdin)
        reply = ask_server(address, hook_message(event, "reserve"))
        if reply == b"reserved\n":
            print("{}")
            return 0
        reason = (
            "Provider request limit reached. Finish with the results available, "
            "or ask the user to extend the budget in the launcher."
            if reply == b"exhausted\n"
            else "Provider request budget is unavailable."
        )
    except (OSError, KeyError, TypeError, ValueError):
        reason = "Provider request budget is unavailable."
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": reason,
                }
            }
        )
    )
    return 0


def settings(address):
    hooks = {}
    for event in ("PreToolUse", "PostToolUse", "PostToolUseFailure"):
        action = "reserve" if event == "PreToolUse" else "observe"
        hook = {
            "type": "command",
            "command": shlex.join([sys.executable, str(SCRIPT), action, address]),
            "timeout": 5,
        }
        if action == "reserve":
            hook["onFailure"] = "block"
        hooks[event] = [{"matcher": MATCHER, "hooks": [hook]}]
    return {"hooks": hooks}


def check_hooks(address, budget, limit):
    if not shutil.which("bwrap"):
        raise RuntimeError("the budget preflight requires Linux bubblewrap")
    # Exercise this exact provider matcher and hook command in the same
    # project and profile. An inert local tool must be denied at limit zero.
    # The isolated network confines every model/provider connection to loopback.
    probe = SCRIPT.with_name("research-budget-probe.py")
    run = subprocess.run(
        [
            "bwrap",
            "--die-with-parent",
            "--unshare-net",
            "--bind",
            "/",
            "/",
            "--proc",
            "/proc",
            "--dev",
            "/dev",
            "--",
            sys.executable,
            str(probe),
            json.dumps(settings(address)),
        ],
        timeout=40,
    )
    with budget.lock:
        if (
            run.returncode
            or not budget.canary_denied
            or budget.denials != {"exa": 1}
            or budget.counts
        ):
            raise RuntimeError(
                "Claude Code did not block the PreToolUse probe; research was not started."
            )
        budget.denials.clear()
        budget.limit = limit


def positive(value):
    if not re.fullmatch(r"[1-9][0-9]{0,5}", value):
        raise argparse.ArgumentTypeError("enter a whole number from 1 to 999999")
    return int(value)


def run_session(args, address, budget):
    session_id = str(uuid.uuid4())
    hook_settings = json.dumps(settings(address))
    session = ["--session-id", session_id]
    prompt = f"/yellow-research:{args.workflow} {args.request}"
    while True:
        before = budget.report()["denied"]
        try:
            status = subprocess.run(
                ["claude", "--settings", hook_settings, *session, "--", prompt]
            ).returncode
        except KeyboardInterrupt:
            status = 130
        report = budget.report()
        print("Research provider usage " + json.dumps(report), flush=True)
        if status or report["denied"] == before:
            return status
        try:
            answer = input(
                "Additional requests for this run? [Enter to finish] "
            ).strip()
            if not answer:
                return 0
            amount = positive(answer)
        except argparse.ArgumentTypeError as error:
            print(f"Allowance unchanged: {error}.", file=sys.stderr)
            return 2
        except (EOFError, KeyboardInterrupt):
            return 0
        budget.extend(amount)
        session = ["--resume", session_id]
        prompt = (
            "Continue the research workflow using the additional provider requests."
        )


def main():
    if sys.argv[1:2] == ["reserve"] and len(sys.argv) == 3:
        return reserve_hook(sys.argv[2])
    if sys.argv[1:2] == ["observe"] and len(sys.argv) == 3:
        return observe_hook(sys.argv[2])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--limit", type=positive, required=True, help="maximum provider requests"
    )
    parser.add_argument("workflow", choices=("research:deep", "flow:deepen-plan"))
    parser.add_argument("request", help="topic or plan path, quoted as one argument")
    args = parser.parse_args()
    version = subprocess.run(
        ["claude", "--version"], text=True, capture_output=True, check=True
    )
    match = re.match(r"(\d+)\.(\d+)\.(\d+)\b", version.stdout)
    if not match or tuple(map(int, match.groups())) < (2, 1, 295):
        parser.error(
            "Claude Code 2.1.295 or newer is required for blocking hook failures."
        )
    if not sys.stdin.isatty():
        parser.error("Run this launcher in an interactive terminal.")
    budget = Budget(0)
    with tempfile.TemporaryDirectory(prefix="research-budget-") as scratch:
        directory = Path(scratch)
        with reserve_server(directory, budget) as address:
            check_hooks(address, budget, args.limit)
            return run_session(args, address, budget)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Research budget launcher failed: {error}", file=sys.stderr)
        raise SystemExit(1)
