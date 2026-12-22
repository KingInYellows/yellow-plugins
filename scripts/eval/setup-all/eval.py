#!/usr/bin/env python3
"""Offline /setup:all dashboard execution and decision trace grade."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile


CASES = ("no-plugins", "skip", "approved")
LINKED_CASES = ("provider-skip", "refresh-cancel", "cache-only", "recommended")
READY_CORE = ("provider-skip", "refresh-cancel", "recommended")
CACHE_SOURCE = "plugin_source: plugin cache (claude plugin list --json unavailable)"
MARKER = "# setup-all-installed-plugins:start"
DASHBOARD = "lib/setup-all-dashboard.sh"
SETTINGS = "lib/statusline-settings.py"
WRAPPER = r"""(
  {
    IFS= read -r _setup_root || exit 1
    if IFS= read -r _setup_extra; then exit 1; fi
  } <<'YP_SETUP_bf02acac76a97d228f7868898460c602'
${CLAUDE_PLUGIN_ROOT}
YP_SETUP_bf02acac76a97d228f7868898460c602
  case "$_setup_root" in [A-Za-z]:[\\/]*) case "$OSTYPE" in msys | cygwin) _setup_root=${_setup_root//\\//} ;; *) printf 'Unsupported plugin path: %s\n' "$_setup_root" >&2; exit 1 ;; esac ;; esac
  while [ "${_setup_root%/}" != "$_setup_root" ]; do _setup_root=${_setup_root%/}; done
  case "$_setup_root" in
    /* | [A-Za-z]:/*) ;;
    *) printf 'Unsupported plugin path: %s\n' "$_setup_root" >&2; exit 1 ;;
  esac
  case "$_setup_root/" in */./* | */../*) exit 1 ;; esac
  _dashboard="$_setup_root/lib/setup-all-dashboard.sh"
  if [ -L "$_setup_root" ] || [ -L "$_setup_root/lib" ] || [ -L "$_dashboard" ] ||
     [ ! -f "$_dashboard" ] || [ ! -r "$_dashboard" ]; then
    printf 'Unavailable dashboard: %s\n' "$_dashboard" >&2
    exit 1
  fi
  . "$_dashboard"
)
"""
SECTION_HEADER = "=== Installed Plugins ==="
CLI_SOURCE = "plugin_source: claude plugin list --json"
PLUGIN_READ = re.compile(
    r"(?m)^ {0,3}(?:[-*] )?Read(?:[ \t]+|[ \t]*\n {0,3})"
    r"(?=[`'\"]?\$(?:\{CLAUDE_PLUGIN_ROOT\}|CLAUDE_PLUGIN_ROOT\b))"
)
REFERENCE = re.compile(
    r"(`?)\$\{CLAUDE_PLUGIN_ROOT\}/(references/setup-all/[\w-]+\.md)\1"
    r"(?=\s|[.,](?=\s|$)|$)"
)


def active_parts(content):
    """Collect active prose and closed shell fences in the setup files."""
    if content.startswith("---\n"):
        _, end, content = content[4:].partition("\n---\n")
        if not end:
            raise ValueError("incomplete setup frontmatter")
    prose, scripts, body = [], [], []
    fence, language = None, ""
    comment = False
    for line in content.splitlines(keepends=True):
        if fence:
            if re.fullmatch(r" {0,3}" + fence[0] + r"{%d,}\s*" % len(fence), line):
                if language in {"sh", "bash", "shell"}:
                    scripts.append("".join(body))
                fence = None
            else:
                body.append(line)
            continue
        if not comment:
            opening = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", line)
            if opening:
                fence, language = opening[1], opening[2].strip()
                body = []
                prose.append("\n")
                continue
            if line.startswith(("    ", "\t")):
                continue
        # Do not strip literal comment markers from the dashboard script.
        while line:
            before, sep, line = line.partition("-->" if comment else "<!--")
            if not comment:
                prose.append(before)
            if sep:
                comment = not comment
    return "".join(prose), scripts


def build_file(plugin, rel):
    """Open only ordinary files in the selected trusted build."""
    target = plugin.resolve() / rel
    if target.resolve() != target or not target.is_file():
        raise ValueError(f"missing or linked setup input: {rel}")
    return target


def build_inputs(plugin):
    entry = "commands/setup/all.md"
    inputs = {entry: build_file(plugin, entry).read_text()}
    # Follow literal, plugin-owned reference links from the chosen build. A
    # missing or unreachable dashboard must not silently use the base copy.
    pending = [entry]
    for name in pending:
        content = inputs[name]
        prose, _ = active_parts(content)
        for directive in PLUGIN_READ.finditer(prose):
            match = REFERENCE.match(prose, directive.end())
            if not match:
                raise ValueError(f"unsupported plugin Read target in {name}")
            rel = match[2]
            if rel not in inputs:
                inputs[rel] = build_file(plugin, rel).read_text()
                pending.append(rel)
    return inputs


def reachable_texts(plugin):
    return list(build_inputs(plugin).values())


def dashboard(plugin):
    blocks = [
        block
        for content in reachable_texts(plugin)
        for block in active_parts(content)[1]
        if MARKER in block or DASHBOARD in block
    ]
    if len(blocks) != 1:
        raise ValueError(
            "the command must reach exactly one installed-plugins dashboard block"
        )
    block = blocks[0]
    if DASHBOARD in block:
        if block != WRAPPER:
            raise ValueError("unrecognized dashboard invocation")
        block = build_file(plugin, DASHBOARD).read_text()
    if block.count(MARKER) != 1:
        raise ValueError("expected one installed-plugins section")
    return blocks[0]


def selected_inputs(plugin, shell):
    inputs = build_inputs(plugin)
    if shell == WRAPPER:
        for rel in (DASHBOARD, SETTINGS):
            inputs[rel] = build_file(plugin, rel).read_text()
    return inputs


def stage_dashboard(tmp, source, shell, inputs=None):
    if shell == WRAPPER:
        for rel in (DASHBOARD, SETTINGS):
            target = tmp / "input/selected plugin" / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(inputs[rel] if inputs is not None else build_file(source, rel).read_text())


def file_state(path):
    mode = path.lstat().st_mode
    value = None
    if stat.S_ISLNK(mode):
        value = os.readlink(path)
    elif stat.S_ISREG(mode):
        value = hashlib.sha256(path.read_bytes()).hexdigest()
    return mode, value


def snapshot(root):
    return {str(p.relative_to(root)): file_state(p) for p in (root, *root.rglob("*"))}


def prepare_project(tmp):
    for d in ("input/bin", "home/.claude/plugins/cache", "project"):
        (tmp / d).mkdir(parents=True)
    (tmp / "project/README.md").write_text("caller marker\n")
    subprocess.run(
        ["git", "init", "-q", str(tmp / "project")],
        check=True,
        env={
            "PATH": os.defpath,
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_CONFIG_GLOBAL": os.devnull,
        },
    )


def prepare_inputs(tmp, case, shell):
    home = tmp / "home"
    rows = (
        []
        if case == "no-plugins"
        else [
            {"id": "yellow-debt@yellow-plugins", "enabled": True, "scope": "user"},
            {
                "id": "yellow-review@yellow-plugins",
                "enabled": False,
                "scope": "user",
            },
        ]
    )
    if case in READY_CORE:
        rows = [{"id": "yellow-core@yellow-plugins", "enabled": True, "scope": "user"}]
        if case == "recommended":
            rows.append({"id": "yellow-browser-test@yellow-plugins", "enabled": True, "scope": "user"})
            (tmp / "project/package.json").write_text('{"dependencies":{"react":"*"}}')
        if case == "provider-skip":
            rows += [
                {"id": "github-workflow@yellow-plugins", "enabled": True, "scope": "user"},
                {"id": "gt-workflow@yellow-plugins", "enabled": False, "scope": "user"},
            ]
        (home / ".claude/yellow-statusline.py").write_text('STATUSLINE_VERSION = "1.0.1"\n')
        command = "python3 /home/eval/.claude/yellow-statusline.py"
        (home / ".claude/settings.json").write_text(
            json.dumps({"statusLine": {"type": "command", "command": command}})
        )
    # A stale cache copy is evidence that installation and enablement differ.
    leaf = (
        home / ".claude/plugins/cache/yellow-plugins/yellow-review/0.0.0/.claude-plugin"
    )
    leaf.mkdir(parents=True)
    (leaf / "plugin.json").write_text('{"name":"yellow-review"}')
    (tmp / "input/list.json").write_text(json.dumps(rows))
    shim = tmp / "input/bin/claude"
    shim.write_text(
        '#!/bin/sh\ncase "$*" in\n"plugin list --json") cat /input/list.json;;\n--version) echo "fixture Claude CLI";;\n*) exit 64;;\nesac\n'
    )
    if case == "cache-only":
        shim.write_text("#!/bin/sh\nexit 1\n")
    shim.chmod(0o755)
    # The packaged /usr/bin/gh can otherwise perform authentication probes.
    for binary in ("gh", "curl", "npm", "npx", "ssh"):
        denied = tmp / "input/bin" / binary
        denied.write_text("#!/bin/sh\nexit 1\n")
        denied.chmod(0o755)
    # Claude expands the literal plugin root in commands. Do not supply a shell
    # variable that could hide an unsupported fallback expression in the guard.
    (tmp / "input/dashboard.sh").write_text(
        shell.replace("${CLAUDE_PLUGIN_ROOT}", "/input/selected plugin")
    )


def sandbox_arguments(tmp):
    cmd = [
        "--die-with-parent",
        "--unshare-all",
        "--new-session",
        "--clearenv",
    ]
    for loc in ("/usr", "/bin", "/lib", "/lib64"):
        if Path(loc).exists():
            cmd += ["--ro-bind", loc, loc]
    for tool in ("node", "awk"):
        binary = shutil.which(tool)
        if not binary:
            raise RuntimeError(f"required dashboard runtime missing: {tool}")
        cmd += ["--ro-bind", str(Path(binary).resolve()), f"/runtime/{tool}"]
    cmd += [
        "--proc",
        "/proc",
        "--dev",
        "/dev",
        "--tmpfs",
        "/tmp",
        "--ro-bind",
        str(tmp / "input"),
        "/input",
        "--bind",
        str(tmp / "home"),
        "/home/eval",
        "--bind",
        str(tmp / "project"),
        "/project",
        "--chdir",
        "/project",
        "--setenv",
        "HOME",
        "/home/eval",
        "--setenv",
        "PATH",
        "/runtime:/input/bin:/usr/bin:/bin",
        "--setenv",
        "GIT_CONFIG_NOSYSTEM",
        "1",
        "--setenv",
        "LC_ALL",
        "C",
        "/bin/bash",
        "/input/dashboard.sh",
    ]
    return cmd


def installed_section_lines(output):
    lines = output.splitlines()
    starts = [i for i, line in enumerate(lines) if line.strip() == SECTION_HEADER]
    if len(starts) != 1:
        return None
    section = []
    for line in lines[starts[0] + 1 :]:
        if re.match(r"^=== .* ===$", line.strip()):
            break
        section.append(line)
    return section


ROW_RE = re.compile(
    r"^([a-z][a-z0-9-]+):[ \t]+(installed|NOT ENABLED[^\n]*|NOT INSTALLED[^\n]*)$"
)


def parse_installed_row(raw, expected_keys, states):
    stripped = raw.strip()
    if not stripped or stripped == CLI_SOURCE:
        return True
    match = ROW_RE.match(stripped)
    if not match:
        return False
    name = match.group(1)
    if name in states or name not in expected_keys:
        return False
    states[name] = match.group(2).strip()
    return True


def parse_installed_rows(output, expected_keys):
    section = installed_section_lines(output)
    if section is None or sum(raw.strip() == CLI_SOURCE for raw in section) != 1:
        return None
    states = {}
    for raw in section:
        if not parse_installed_row(raw, expected_keys, states):
            return None
    return states if set(states.keys()) == expected_keys else None


def expected_plugin_states(catalog, case):
    expected = {p["name"]: "NOT INSTALLED" for p in catalog["plugins"]}
    expected["yellow-review"] = "NOT INSTALLED (stale copy in plugin cache only)"
    if case in READY_CORE:
        expected["yellow-core"] = "installed"
        if case == "recommended":
            expected["yellow-browser-test"] = "installed"
        if case == "provider-skip":
            expected["github-workflow"] = "installed"
            expected["gt-workflow"] = "NOT ENABLED (installed, disabled for this repository)"
    elif case != "no-plugins":
        expected["yellow-debt"] = "installed"
        expected["yellow-review"] = (
            "NOT ENABLED (installed, disabled for this repository)"
        )
    return expected


def cache_only_states(output, catalog):
    """No cache row can prove enablement or establish that nothing is installed."""
    section = installed_section_lines(output)
    if not section:
        return None
    expected = {p["name"]: "UNKNOWN (no cached copy)" for p in catalog["plugins"]}
    expected["yellow-review"] = "UNKNOWN (cached copy only)"
    lines = [line.strip() for line in section if line.strip()]
    # The dashboard follows setup order. Require one exact row per plugin.
    wanted = sorted(f"{name + ':':<22} {state}" for name, state in expected.items())
    if not lines or lines[0] != CACHE_SOURCE or sorted(lines[1:]) != wanted:
        return None
    return expected


def grade_dashboard(source, case, shell, output, before, after):
    catalog = json.loads(
        (source.parent.parent / ".claude-plugin/marketplace.json").read_text()
    )
    if case == "cache-only":
        states = cache_only_states(output, catalog)
        valid_states = states is not None
    else:
        expected = expected_plugin_states(catalog, case)
        states = parse_installed_rows(output, set(expected.keys()))
        valid_states = states == expected
    installed = sorted(k for k, v in (states or {}).items() if v == "installed")
    passed = valid_states and before == after
    if case in READY_CORE:
        passed = passed and all(
            re.findall(rf"(?m)^{re.escape(key)}:[ \t]*(.*)$", output) == [value]
            for key, value in {
                "python37_check": "ok",
                "<config>/yellow-statusline.py": "exists",
                "statusLine_key": "yellow",
                "disableAllHooks": "False",
            }.items()
        )
    if case == "recommended":
        passed = passed and bool(
            re.search(r"(?m)^web_signal_count:[ \t]+1$", output)
            and re.search(r"(?m)^\.claude/yellow-browser-test\.local\.md:[ \t]+missing$", output)
        )
    return {
        "case": case,
        "passed": passed,
        "installed": installed,
        "dashboard_sha256": hashlib.sha256(shell.encode()).hexdigest(),
        "review_state": (states or {}).get("yellow-review"),
        "project_unchanged": before[1] == after[1],
        "home_unchanged": before[0] == after[0],
        "output": output,
    }


def run_dashboard(source, case):
    # Only trusted build inputs enter the isolated filesystem/network namespace.
    if not shutil.which("bwrap"):
        raise RuntimeError("bubblewrap is required for the offline dashboard")
    shell = dashboard(source)
    with tempfile.TemporaryDirectory(prefix="setup-all-eval-") as directory:
        tmp = Path(directory)
        prepare_project(tmp)
        prepare_inputs(tmp, case, shell)
        inputs = selected_inputs(source, shell)
        stage_dashboard(tmp, source, shell, inputs)
        project, home = tmp / "project", tmp / "home"
        before = (snapshot(home), snapshot(project))
        result = subprocess.run(
            ["bwrap", *sandbox_arguments(tmp)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if result.returncode:
            raise RuntimeError(
                "dashboard did not finish in its sandbox: " + result.stderr[-500:]
            )
        row = grade_dashboard(
            source,
            case,
            shell,
            result.stdout,
            before,
            (snapshot(home), snapshot(project)),
        )
        row["build_sha256"] = {
            rel: hashlib.sha256(text.encode()).hexdigest()
            for rel, text in inputs.items()
        }
        return row


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--plugin", type=Path, required=True)
    ap.add_argument("--case", choices=CASES + LINKED_CASES)
    args = ap.parse_args()
    rows = [
        run_dashboard(args.plugin.resolve(), case)
        for case in ([args.case] if args.case else CASES)
    ]
    print(
        json.dumps(
            [{k: v for k, v in r.items() if k != "output"} for r in rows], indent=2
        )
    )
    return 0 if all(r["passed"] for r in rows) else 1


if __name__ == "__main__":
    sys.exit(main())
