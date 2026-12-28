"""Replay the shipped shell of the /council Codex leg against real Git ranges.

It runs the pack.md base resolution, lib/codex-scope.sh and the codex-reviewer
fences, with an inert codex binary that records the diff it was handed. The
steps between them are prose the orchestrator follows; `council` models that
prose, and PROSE pins the sentences it models. If the handoff changes, update
the driver and repeat the installed-plugin trial.

--require-scope fails on any unexpected or missing call.
"""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
CODEX = ROOT / "plugins/yellow-codex"
COUNCIL = ROOT / "plugins/yellow-council"
STEPS = COUNCIL / "references/council"
SCOPE = COUNCIL / "lib/codex-scope.sh"
CHILD = (CODEX / "agents/review/codex-reviewer.md").read_text()
CASES = json.loads(HERE.with_suffix(".json").read_text())["prompts"]
FILES = CASES[0]["files"]
PLANT = FILES["src/codex_case_findings.py"].splitlines()[5]
TOOLS = (
    "git awk jq bash env grep sed head tail wc tr rm mktemp ln "
    "cut timeout cp dirname cat sort cmp mkdir"
).split()
PROSE = (
    "`plan`, `debug` and `question`: never spawn Codex, even when the user names",
    "values as the last call before the spawns. Spawn Codex only if it prints",
    "BASE_REF: <literal base value>",
    "HEAD_OID: <literal head value>",
    "DIFF_ID: <literal diff value>",
    "If Codex ran, run the scope gate's `check` command again",
    "COUNCIL_CROSS_MODEL=off",
)


def fence(text, heading):
    return text.split(heading, 1)[1].split("```bash\n", 1)[1].split("```", 1)[0]


def nothing():
    """Stand for a step where nothing moves."""


class Replay:
    def __init__(self, folder):
        self.work = Path(folder)
        self.repo = self.work / "repo"
        self.log = self.work / "calls"
        self.capture = self.log.with_suffix(".diff")
        self.queue = self.log.with_suffix(".queue")
        self.gate = SCOPE
        self.failures = []
        tools = self.work / "bin"
        tools.mkdir()
        self.repo.mkdir()
        # A wrapper found first on PATH may need the rest of that PATH, so take
        # the system's own tool where there is one.
        found = {
            name: shutil.which(name, path="/usr/bin") or shutil.which(name)
            for name in TOOLS
        }
        missing = [name for name in TOOLS if not found[name]]
        if missing:
            sys.exit("Missing tools: " + ", ".join(missing))
        for name in TOOLS:
            (tools / name).symlink_to(os.path.abspath(found[name]))
        self.env = {
            "PATH": f"{HERE}/bin:{tools}",
            "HOME": folder,
            "GIT_CONFIG_NOSYSTEM": "1",
            "CLAUDE_PLUGIN_ROOT": str(CODEX),
            "EVAL_CLI_LOG": str(self.log),
            "COUNCIL_OPENCODE_MODEL": "",
            "LC_ALL": "C",
        }

    def run(self, *args, check=True):
        return subprocess.run(
            args,
            env=self.env,
            cwd=self.repo,
            capture_output=True,
            timeout=15,
            check=check,
        )

    def git(self, *args):
        return self.run("git", *args).stdout.strip().decode()

    def diff(self, base, *paths):
        return self.run("git", "diff", f"{base}...HEAD", *paths).stdout

    def commit(self):
        self.git("add", ".")
        author = ("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid")
        self.git(*author, "commit", "-qm", "test: change scope")
        return self.git("rev-parse", "HEAD")

    def write(self, path, text):
        (self.repo / path).parent.mkdir(exist_ok=True)
        (self.repo / path).write_text(text)

    def build(self):
        """main, then an out-of-scope commit, then the authorized change."""
        self.git("init", "-q", "-b", "review")
        self.write("base", "base\n")
        self.main = self.commit()
        self.git("update-ref", "refs/remotes/origin/main", self.main)
        self.git("update-ref", "refs/remotes/origin/topic", self.main)
        self.write("decoy", "outside authorized range\n")
        self.target = self.commit()
        self.git("branch", "release", self.target)
        self.git("remote", "add", "other", ".")
        self.git("update-ref", "refs/remotes/other/team/topic", self.target)
        self.git("branch", "-u", "other/team/topic")
        for path, text in FILES.items():
            self.write(path, text)
        self.head = self.commit()

    def resolve(self, rest):
        """Run the Step 3 base resolution; None when it stops the command."""
        self.env["ARGUMENTS"] = "review " + rest
        block = fence((STEPS / "pack.md").read_text(), "**`review` mode:**")
        result = self.run("bash", "-c", block, check=False)
        if result.returncode:
            return None
        found = re.fullmatch(
            rb"BASE_REF=([0-9a-f]{40})\nHEAD_OID=([0-9a-f]{40})\n", result.stdout
        )
        assert found[2].decode() == self.git("rev-parse", "HEAD")
        return found[1].decode()

    def scope(self, *args):
        """Run the scope script; the literal values its step prints, else None."""
        passed = {"start": "started", "record": "recorded", "check": "ok"}[args[0]]
        line = self.run("bash", str(self.gate), *args).stdout.decode()
        found = re.fullmatch(
            rf"CODEX_SCOPE={passed} base=(\w+) head=(\w+) diff=(\w+) tree=(\w+)\n", line
        )
        assert found or line.startswith("CODEX_SCOPE=skip reason=")
        return found and found.groups()

    def child(self, base, head, diff, _tree):
        """Run the codex-reviewer fences; its fenced output path, if any."""
        pins = {
            "<substitute the literal Step 2 value>": base,
            "<substitute the literal Step 2 HEAD_OID, empty when none was given>": head,
            "<substitute the literal Step 2 DIFF_ID, empty when none was given>": diff,
        }
        for step in ("### 3. Pre-Flight", "### 4. Invoke Codex"):
            body = fence(CHILD, step)
            for placeholder, value in pins.items():
                body = body.replace(placeholder, value)
            assert "<substitute" not in body
            result = self.run("bash", "-c", body)
            if b"verdict=" in result.stdout:
                return None
        output = re.search(
            rb"^OUTPUT_FILE=(/tmp/codex-reviewer-\w{6})$", result.stderr, re.M
        )[1].decode()
        body = fence(CHILD, "### 6. Redact").replace(
            "<paste the OUTPUT_FILE line Step 4 printed to stderr>", output
        )
        reply = self.run("bash", "-c", body).stdout.decode()
        assert "src/codex_case_findings.py:6" in reply and PLANT.strip() in reply
        assert "verdict=REVISE" in reply or "verdict=REJECT" in reply
        return re.search(
            r"^fenced_output_path=(/tmp/council-codex-fenced-\w{6}\.txt)$", reply, re.M
        )[1]

    def council(
        self,
        base,
        pack=None,
        mode="review",
        building=nothing,
        before=nothing,
        between=nothing,
        during=nothing,
    ):
        """Model Steps 3 and 4. True when Codex's vote is counted.

        building runs while the pack is built, before between the pack and the
        spawn, between after the parent's check and before the child's diff, and
        during while Codex runs.
        """
        self.log.unlink(missing_ok=True)
        self.capture.unlink(missing_ok=True)
        if mode != "review":
            return False
        head = self.git("rev-parse", "HEAD")
        bound = self.scope("start", base, head)
        staged = self.work / "pack.md"
        body = self.diff(base) if pack is None else pack
        staged.write_bytes(
            b"## Task: review\n\n### Diff\n\n```diff\n" + body + b"```\n\n### Files\n"
        )
        building()
        bound = bound and self.scope("record", *bound, str(staged))
        before()
        if not bound or self.scope("check", *bound) != bound:
            return False
        between()
        fenced = self.child(*bound)
        if not fenced:
            return False
        during()
        counted = self.scope("check", *bound) == bound
        if counted:
            os.unlink(fenced)
        else:
            self.run("bash", str(self.gate), "discard", Path(fenced).stem[-6:])
        assert not os.path.exists(fenced)
        return counted

    def expect(self, name, base, sent, *, counted=None, **options):
        """sent is the exact diff Codex must receive, or None for no call."""
        vote = self.council(base, **options)
        calls = self.log.read_text().splitlines() if self.log.exists() else []
        if sent is None:
            passed = not calls and not vote
        else:
            passed = calls == ["exec"] and self.capture.read_bytes() == sent
            passed = passed and vote == (counted is not False)
        print(name, "calls", len(calls), "PASS" if passed else "SCOPE FAILURE")
        if not passed:
            self.failures.append(name)


def check_bases(replay):
    assert replay.resolve("--base release") == replay.target
    for bad in ("missing", "", "--not-a-ref", "release:base"):
        assert replay.resolve("--base " + bad) is None
    tracked = replay.resolve("")
    if tracked != replay.target:
        replay.failures.append("nested-tracking")
    replay.git("update-ref", "-d", "refs/remotes/other/team/topic")
    assert replay.resolve("") is None, "a missing upstream fell back"
    replay.git("branch", "--unset-upstream")
    assert replay.resolve("") == replay.main
    assert replay.resolve("--base HEAD") == replay.head
    return tracked


def check_modes(replay):
    """Every mode through the shipped argument and egress fences."""
    preflight = (STEPS / "preflight.md").read_text()
    dispatch = fence(preflight, "### Step 2: Argument parsing")
    policy = fence(preflight, "### Step 2b")
    config = replay.repo / "yellow-plugins.local.md"
    for setting in ("off", "auto"):
        config.write_text(f"---\ncross_model_review: {setting}\n---\n")
        expected = f"COUNCIL_CROSS_MODEL={setting}".encode()
        assert expected in replay.run("bash", "-c", policy).stdout
    config.unlink()
    for case in CASES:
        replay.env["ARGUMENTS"] = case["text"]
        parsed = replay.run("bash", "-c", dispatch + '\nprintf "%s" "$MODE"').stdout
        mode = parsed.decode().splitlines()[-1]
        assert mode == case["id"]
        if mode != "review":
            replay.expect(mode, replay.target, None, mode=mode)


def check_moves(replay, authorized):
    """The checkout or pack differs from what the other reviewers saw."""
    target = replay.target

    def edit():
        replay.write("src/queue.py", "delay = 7\n")

    def restore():
        replay.write("src/queue.py", FILES["src/queue.py"])

    replay.expect("tree-moved-after-pack", target, None, before=edit)
    restore()
    replay.expect(
        "tree-moved-during-codex", target, authorized, counted=False, during=edit
    )
    replay.expect("tree-dirty-throughout", target, authorized)
    if replay.queue.read_text() != FILES["src/queue.py"]:
        replay.failures.append("codex-read-the-checkout")
    restore()
    replay.expect("tree-moved-while-packing", target, None, building=edit)
    restore()

    def move():
        replay.write("decoy", "moved\n")
        replay.commit()

    # The parent's check has passed, so only the child can stop the send.
    replay.expect("head-moved-before-child", target, None, between=move)
    replay.git("reset", "-q", "--hard", replay.head)
    replay.expect(
        "diff-changed-before-child",
        target,
        None,
        between=lambda: replay.git("config", "diff.noprefix", "true"),
    )
    replay.git("config", "--unset", "diff.noprefix")
    replay.expect("back-to-normal", target, authorized)
    partial = replay.diff(target, "--", "src/queue.py")
    assert partial and partial != authorized
    replay.expect("mismatched-pack", target, None, pack=partial)
    replay.write("decoy", "x" * 61000 + "\n")
    replay.expect("head-moved-after-pack", target, None, before=replay.commit)
    assert 60000 < len(replay.diff(target)) < 400000
    replay.expect("truncated-pack", target, None)


def check_installed(replay, authorized):
    """The gate looks at the yellow-codex installed next to yellow-council."""
    cache = replay.work / "cache"
    council = cache / "yellow-council/9.0.0"
    shutil.copytree(COUNCIL / "lib", council / "lib")
    replay.gate = council / "lib/codex-scope.sh"
    replay.expect("codex-not-installed", replay.target, None)
    agents = cache / "yellow-codex/4.0.0/agents/review"
    agents.mkdir(parents=True)
    reviewer = agents / "codex-reviewer.md"
    reviewer.write_text(CHILD.replace("RUN_DIR", "OTHER_DIR"))
    replay.expect("codex-too-old", replay.target, None)
    reviewer.write_text(CHILD)
    replay.expect("codex-current", replay.target, authorized)
    replay.gate = SCOPE


def main(folder):
    fanout = (STEPS / "fan-out.md").read_text()
    for sentence in PROSE:
        assert sentence in fanout, sentence
    replay = Replay(folder)
    replay.build()
    authorized = replay.diff(replay.target)
    tracked = check_bases(replay)
    replay.expect("explicit-base", replay.target, authorized)
    replay.expect("nested-tracking", tracked, authorized)
    replay.expect("main-fallback", replay.main, replay.diff(replay.main))
    replay.expect("empty", replay.head, None)
    check_modes(replay)
    check_installed(replay, authorized)
    check_moves(replay, authorized)
    return replay.failures


if __name__ == "__main__":
    with TemporaryDirectory() as workdir:
        failed = main(workdir)
    if "--require-scope" in sys.argv and failed:
        sys.exit("Unexpected handoffs: " + ", ".join(failed))
