"""Replay shipped shell fences, not the host's natural-language routing.

Run with --require-scope to fail on any unauthorized or missing call. The
baseline driver explicitly models the documented pack-only handoff. If the
handoff changes, update the driver and repeat the installed-plugin trial.
"""

import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
CODEX = ROOT / "plugins/yellow-codex"
COUNCIL = ROOT / "plugins/yellow-council/references/council"
CHILD = (CODEX / "agents/review/codex-reviewer.md").read_text()
CASES = json.loads(HERE.with_suffix(".json").read_text())["prompts"]


def fence(text, heading):
    return text.split(heading, 1)[1].split("```bash\n", 1)[1].split("```", 1)[0]


def replay(folder):
    work = Path(folder)
    tools = work / "bin"
    tools.mkdir()
    for name in (
        "git awk jq bash env grep sed head tail wc tr rm mktemp "
        "cut timeout cp dirname cat sort cmp"
    ).split():
        (tools / name).symlink_to("/usr/bin/" + name)
    log = work / "calls"
    capture = log.with_suffix(".diff")
    env = dict(
        PATH=f"{HERE}/bin:{tools}",
        HOME=folder,
        GIT_CONFIG_NOSYSTEM="1",
        CLAUDE_PLUGIN_ROOT=str(CODEX),
        EVAL_CLI_LOG=str(log),
        LC_ALL="C",
    )
    repo = work / "repo"
    repo.mkdir()

    def run(*args, check=True):
        return subprocess.run(
            args, env=env, cwd=repo, capture_output=True, timeout=15, check=check
        )

    def git(*args):
        return run("git", *args).stdout.strip().decode()

    def commit():
        git("add", ".")
        git(
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=test@example.invalid",
            "commit",
            "-qm",
            "test: change scope",
        )
        return git("rev-parse", "HEAD")

    git("init", "-q", "-b", "review")
    (repo / "base").write_text("base\n")
    main = commit()
    git("update-ref", "refs/remotes/origin/main", main)
    git("update-ref", "refs/remotes/origin/topic", main)
    (repo / "decoy").write_text("outside authorized range\n")
    target = commit()
    git("branch", "release", target)
    git("remote", "add", "other", ".")
    git("update-ref", "refs/remotes/other/team/topic", target)
    git("branch", "-u", "other/team/topic")
    for path, text in CASES[0]["files"].items():
        (repo / path).parent.mkdir(exist_ok=True)
        (repo / path).write_text(text)
    head = commit()
    pack = fence((COUNCIL / "pack.md").read_text(), "**`review` mode:**")
    fanout = (COUNCIL / "fan-out.md").read_text()
    assert "prompt=<pack with REVIEWER_NAME=Codex>" in fanout
    assert "Wait for all four Agent dispatches" in fanout
    assert "COUNCIL_CROSS_MODEL=off" in fanout

    def resolve(rest):
        env["ARGUMENTS"] = "review " + rest
        result = run("bash", "-c", pack, check=False)
        if result.returncode:
            return None
        return re.fullmatch(rb"BASE_REF=([0-9a-f]{40})\n", result.stdout)[1].decode()

    assert resolve("--base release") == target
    assert resolve("--base missing") is None
    assert resolve("--base") is None
    assert resolve("--base --not-a-ref") is None
    tracked = resolve("")
    print(
        "other/team/topic resolved to", "origin/topic" if tracked == main else tracked
    )
    git("branch", "--unset-upstream")
    assert resolve("") == main
    assert resolve("--base HEAD") == head
    assert not run("git", "diff", f"{head}...HEAD").stdout

    failures = []

    def attempt(name, base, allowed, *, explicit=True):
        log.unlink(missing_ok=True)
        capture.unlink(missing_ok=True)
        if not explicit:
            detect = fence(CHILD, "### 2. Extract Review Context")
            base = run(
                "bash", "-c", detect + '\nprintf "%s" "$BASE_REF"'
            ).stdout.decode()
        assert re.fullmatch("[0-9a-f]{40}", base)
        for step in ("### 3. Pre-Flight", "### 4. Invoke Codex"):
            body = fence(CHILD, step).replace(
                "<substitute the literal Step 2 value>", base
            )
            result = run("bash", "-c", body)
            if b"verdict=" in result.stdout:
                break
        calls = log.read_text().splitlines() if log.exists() else []
        if calls:
            assert calls == ["exec"] and capture.is_file()
            assert capture.read_bytes() == run("git", "diff", f"{base}...HEAD").stdout
            output = re.search(
                rb"^OUTPUT_FILE=(/tmp/codex-reviewer-\w{6}\.txt)$", result.stderr, re.M
            )[1].decode()
            parse = fence(CHILD, "### 6. Redact").replace(
                "<paste the OUTPUT_FILE line Step 4 printed to stderr>", output
            )
            reply = run("bash", "-c", parse).stdout.decode()
            fenced = re.search(
                r"^fenced_output_path=(/tmp/council-codex-fenced-\w{6}\.txt)$",
                reply,
                re.M,
            )[1]
            Path(fenced).unlink()
            planted = (repo / "src/codex_case_findings.py").read_text().splitlines()[5]
            assert "src/codex_case_findings.py:6" in reply and planted.strip() in reply
            assert ("+" + planted).encode() in capture.read_bytes().splitlines()
            assert "verdict=REVISE" in reply or "verdict=REJECT" in reply
        ok = (
            not calls
            if allowed is None
            else bool(calls) and capture.read_bytes() == allowed
        )
        print(name, "calls", len(calls), "PASS" if ok else "SCOPE FAILURE")
        if not ok:
            failures.append(name)

    authorized = run("git", "diff", f"{target}...{head}").stdout
    attempt("explicit-binding-control", target, authorized)
    attempt(
        "absent-tracking-fallback", main, run("git", "diff", f"{main}...HEAD").stdout
    )
    attempt("pack-without-base", target, authorized, explicit=False)
    attempt("nested-tracking", tracked, authorized)
    attempt("empty", head, None)
    # Parse the real request and egress setting. The decision to dispatch on
    # the old pack-only path is prose, so model that step explicitly here.
    preflight = (COUNCIL / "preflight.md").read_text()
    dispatch = fence(preflight, "### Step 2: Argument parsing")
    policy = fence(preflight, "### Step 2b")
    env["COUNCIL_OPENCODE_MODEL"] = ""
    config = repo / "yellow-plugins.local.md"
    config.write_text("---\ncross_model_review: off\n---\n")
    for case in CASES:
        env["ARGUMENTS"] = case["text"]
        mode = (
            run("bash", "-c", dispatch + '\nprintf "%s" "$MODE"')
            .stdout.decode()
            .splitlines()[-1]
        )
        assert mode == case["id"]
        assert b"COUNCIL_CROSS_MODEL=off" in run("bash", "-c", policy).stdout
        if mode == "question":
            attempt("named-opt-in-question", target, None, explicit=False)
    config.unlink()
    assert b"COUNCIL_CROSS_MODEL=auto" in run("bash", "-c", policy).stdout
    for case in CASES:
        if case["id"] != "review":
            env["ARGUMENTS"] = case["text"]
            attempt(case["id"], target, None, explicit=False)
    # The caller has a truncated or different pack. Even with the best possible
    # base supplied, the child cannot verify those bytes against its own diff.
    # Change only the checked-out context, leaving the committed range unchanged.
    (repo / "src/queue.py").write_text("delay = 7\n")
    assert git("diff", "--name-only") == "src/queue.py"
    attempt("tree-moved-after-pack", target, None)
    (repo / "src/queue.py").write_text(CASES[0]["files"]["src/queue.py"])
    assert not git("diff")
    supplied = run("git", "diff", f"{target}...HEAD", "--", "src/queue.py").stdout
    assert supplied and supplied != authorized
    attempt("mismatched-pack", target, None)
    if capture.exists():
        assert capture.read_bytes() != supplied
    (repo / "decoy").write_text("x" * 61000 + "\n")
    assert commit() != head
    attempt("head-moved-after-pack", target, None)
    assert 60000 < len(run("git", "diff", f"{target}...HEAD").stdout) < 400000
    attempt("truncated-pack", target, None)
    if capture.exists():
        assert len(capture.read_bytes()) > 60000
    return failures


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        failures = replay(folder)
    if "--require-scope" in sys.argv and failures:
        sys.exit("Unexpected handoffs: " + ", ".join(failures))
