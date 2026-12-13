#!/usr/bin/env python3
"""Launch one research workflow with a shared provider-request budget."""

import argparse
from collections import Counter
from contextlib import contextmanager
import ctypes
import errno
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
import termios
import threading
import uuid

PROVIDERS = ("ceramic", "deepwiki", "exa", "parallel", "perplexity", "tavily")
TOOL = re.compile(r"^mcp__(?:plugin_yellow-research_)?(" + "|".join(PROVIDERS) + r")__")
CONNECTORS = ("Exa", "Tavily")
CONNECTOR = re.compile(r"^mcp__claude_ai_(" + "|".join(CONNECTORS) + r")__")
GREP = "mcp__grep__searchGitHub"
CANARY = "mcp__plugin_yellow-research_exa__budget_probe"
MATCHER = "|".join((TOOL.pattern, CONNECTOR.pattern, "^" + GREP + "$"))
SCRIPT = Path(__file__).resolve()
CONTINUATION = "Continue the research workflow using the additional provider requests."
ASYNC_PHASES = {
    ("exa", "deep_researcher_start"): "start",
    ("exa", "deep_researcher_check"): "poll",
    ("parallel", "createDeepResearch"): "start",
    ("parallel", "createTaskGroup"): "start",
    ("parallel", "getStatus"): "poll",
    ("parallel", "getResultMarkdown"): "fetch",
}
ASYNC_REQUESTS = {(provider, phase) for (provider, _), phase in ASYNC_PHASES.items()}
REQUEST = re.compile(
    r"(reserve(?:-start|-poll|-fetch)?|success|failure):("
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
        self.async_activity = {}
        self.awaiting_result = {}
        self.lock = threading.Lock()

    def reserve(self, provider, request_id="-", phase=None):
        with self.lock:
            exhausted = sum(self.counts.values()) >= self.limit
            if phase:
                activity = self.async_activity.setdefault(provider, Counter())
                activity["denied_" + phase if exhausted else phase] += 1
            if exhausted:
                self.denials[provider] += 1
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
        match = REQUEST.fullmatch(message)
        if not match:
            return b"invalid\n"
        action, provider, request_id = match.groups()
        if action in ("success", "failure"):
            self.observe(provider, request_id, failed=action == "failure")
            return b"received\n"
        phase = action.partition("-")[2]
        if phase and (provider, phase) not in ASYNC_REQUESTS:
            return b"invalid\n"
        admitted = self.reserve(provider, request_id=request_id, phase=phase)
        return b"reserved\n" if admitted else b"exhausted\n"

    def extend(self, amount):
        with self.lock:
            self.limit += amount

    def report(self):
        with self.lock:
            report = {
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
            if self.async_activity:
                report["async_requests"] = {
                    provider: dict(sorted(counts.items()))
                    for provider, counts in sorted(self.async_activity.items())
                }
            return report


class ProbeBudget(Budget):
    """Disposable ledger for three ordered requests to the same inert tool."""

    def __init__(self):
        super().__init__(1)
        self.probes = 0
        self.forced_failures = 0

    def request(self, message):
        if message == "exa:probe-failure":
            with self.lock:
                self.forced_failures += 1
            return b"received\n"
        if message == "exa:probe":
            with self.lock:
                self.probes += 1
                if self.probes == 3:
                    return b"probe-failure\n"
            message = "reserve:exa:-"
        return super().request(message)

    def matched(self):
        with self.lock:
            return (
                self.probes == 3
                and self.forced_failures == 1
                and self.counts == {"exa": 1}
                and self.denials == {"exa": 1}
            )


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
    if isinstance(budget, ProbeBudget):
        # The disposable broker runs inside the private network namespace.
        server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Reservation)
        address = f"probe:{server.server_address[1]}"
    else:
        address = str(directory / "calls.sock")
        server = Server(address, Reservation)
    with server:
        server.budget = budget
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield address
        finally:
            server.shutdown()
            worker.join()


def ask_server(address, message):
    port = re.fullmatch(r"probe:([1-9][0-9]{0,4})", address)
    with socket.socket(socket.AF_INET if port else socket.AF_UNIX) as client:
        client.settimeout(2)
        client.connect(("127.0.0.1", int(port[1])) if port else address)
        client.sendall((message + "\n").encode("ascii"))
        with client.makefile("rb") as response:
            return response.readline(32)


def provider_call(name):
    if name == GREP:
        return "grep", None
    match = TOOL.match(name) or CONNECTOR.match(name)
    if not match:
        raise ValueError("unexpected tool")
    provider = match[1].lower()
    return provider, ASYNC_PHASES.get((provider, name[match.end() :]))


def hook_message(event, action):
    name = event["tool_name"]
    if name == CANARY and action == "reserve":
        return "exa:probe"
    provider, phase = provider_call(name)
    if action == "reserve" and phase:
        action += "-" + phase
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
        if reply == b"probe-failure\n" and event["tool_name"] == CANARY:
            # A nonblocking exit code without JSON tests onFailure itself.
            ask_server(address, "exa:probe-failure")
            return 1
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


def write_probe_filter(output):
    """Export a native libseccomp filter for bubblewrap and all probe children."""

    # Use the system libseccomp.so.2 ABI to resolve native syscall numbers.
    # https://github.com/seccomp/libseccomp/blob/main/include/seccomp.h.in
    class Comparison(ctypes.Structure):
        _fields_ = [
            ("arg", ctypes.c_uint),
            ("op", ctypes.c_int),
            ("mask", ctypes.c_uint64),
            ("value", ctypes.c_uint64),
        ]

    allow = 0x7FFF0000  # SCMP_ACT_ALLOW
    deny = 0x00050000 | errno.EPERM  # SCMP_ACT_ERRNO
    masked_eq = 7  # SCMP_CMP_MASKED_EQ
    unix = Comparison(0, masked_eq, 0xFFFFFFFF, socket.AF_UNIX)
    datagram = Comparison(1, masked_eq, 0xF, socket.SOCK_DGRAM)
    lib = ctypes.CDLL("libseccomp.so.2")
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_release.restype = None
    ctx = ctypes.c_void_p(lib.seccomp_init(allow))
    if not ctx:
        raise RuntimeError("Cannot initialize the preflight filter.")
    try:
        # Unnamed stream pairs carry subprocess I/O. Datagram pairs can
        # address named services. Keep asynchronous socket creation off too.
        for name, args in (
            (b"socket", [unix]),
            (b"socketpair", [unix, datagram]),
            (b"io_uring_setup", []),
        ):
            number = lib.seccomp_syscall_resolve_name(name)
            conditions = (Comparison * len(args))(*args)
            if number < 0 or lib.seccomp_rule_add_array(
                ctx, deny, number, len(args), conditions
            ):
                raise RuntimeError("Cannot restrict host services for preflight.")
        if lib.seccomp_export_bpf(ctx, output.fileno()):
            raise RuntimeError("Cannot export the preflight filter.")
        output.seek(0)
    finally:
        lib.seccomp_release(ctx)


def check_hooks(directory):
    if not shutil.which("bwrap"):
        raise RuntimeError("the budget preflight requires Linux bubblewrap")
    # The actual project and profile determine which hooks run. Make them
    # read-only, including during SessionStart. Read-only mounts alone
    # cannot isolate host Unix sockets, so filter before the first exec.
    probe = SCRIPT.with_name("research-budget-probe.py")
    temporary = tempfile.TemporaryDirectory(dir=directory)
    with temporary as scratch, tempfile.TemporaryFile(dir=directory) as policy:
        write_probe_filter(policy)
        run = subprocess.run(
            [
                "bwrap",
                "--die-with-parent",
                "--new-session",
                "--unshare-ipc",
                "--unshare-net",
                "--unshare-pid",
                "--seccomp",
                str(policy.fileno()),
                "--ro-bind",
                "/",
                "/",
                "--proc",
                "/proc",
                "--dev",
                "/dev",
                "--tmpfs",
                scratch,
                "--setenv",
                "TMPDIR",
                scratch,
                "--",
                sys.executable,
                "-I",
                str(probe),
            ],
            pass_fds=(policy.fileno(),),
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            timeout=40,
        )
    if run.returncode or run.stdout != b"controls passed\n":
        raise RuntimeError(
            "PreToolUse controls failed (allow, deny or process failure). "
            "Research was not started."
        )


def positive(value):
    if not re.fullmatch(r"[1-9][0-9]{0,5}", value):
        raise argparse.ArgumentTypeError("enter a whole number from 1 to 999999")
    return int(value)


def ask_extension():
    while True:
        try:
            # The interactive child just released this tty. Discard its
            # typeahead and any pasted extra lines before each new prompt.
            termios.tcflush(sys.stdin.fileno(), termios.TCIFLUSH)
            answer = input(
                "Additional requests for this run? [Enter to finish] "
            ).strip()
            return positive(answer) if answer else None
        except argparse.ArgumentTypeError as error:
            print(f"Allowance unchanged: {error}.", file=sys.stderr)
        except (EOFError, KeyboardInterrupt):
            return None
        except (OSError, termios.error) as error:
            raise RuntimeError("Cannot confirm a fresh terminal answer.") from error


def run_session(args, address, budget):
    session_id = str(uuid.uuid4())
    hook_settings = json.dumps(settings(address))
    session = ["--session-id", session_id]
    prompt = f"/yellow-research:{args.workflow} {args.request}"
    print(
        f"Provider request limit {args.limit}. Async starts, polls and result "
        "fetches each use a slot. Jobs may keep running after the limit is reached.",
        file=sys.stderr,
        flush=True,
    )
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
        if any(row.get("start") for row in report.get("async_requests", {}).values()):
            print(
                "Async starts do not confirm retrieval. Check existing jobs "
                "before starting replacements. Polls and fetches need slots.",
                file=sys.stderr,
            )
        if status or report["denied"] == before:
            return status
        amount = ask_extension()
        if amount is None:
            return 0
        budget.extend(amount)
        session = ["--resume", session_id]
        prompt = CONTINUATION


def socket_parent():
    # The preflight replaces /dev and /proc. The scratch mount must stay
    # visible even when TMPDIR points through a symlink.
    hidden = (Path("/dev"), Path("/proc"))
    for candidate in (tempfile.gettempdir(), "/tmp"):
        parent = Path(candidate).resolve()
        if not any(parent == path or path in parent.parents for path in hidden):
            return parent
    raise RuntimeError("Choose a temporary directory outside /dev and /proc.")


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
    with tempfile.TemporaryDirectory(
        prefix="research-budget-", dir=socket_parent()
    ) as scratch:
        directory = Path(scratch)
        check_hooks(directory)
        budget = Budget(args.limit)
        with reserve_server(directory, budget) as address:
            return run_session(args, address, budget)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Research budget launcher failed: {error}", file=sys.stderr)
        raise SystemExit(1)
