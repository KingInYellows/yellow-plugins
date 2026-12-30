#!/usr/bin/env python3
"""Say at which review stage each golden finding was lost, from saved traces.

    losses.py --work WORK              raw runs: WORK/items.json and WORK/out/
    losses.py --summary summary.json   a kept summary, when out/ is gone

Read-only and free. It reports beside the grade and never changes one: hits
come from eval.py's own matcher. Every golden entry gets exactly one stage, and
an entry the trace cannot settle stays `unobservable`.
"""

import argparse
import contextlib
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))

REPORTED = "correctly reported"
BELOW = "emitted below threshold"
VOTE = "lost at vote or limit"
MATCHING = "suppressed by matching"
ABSENT = "absent from saved reply"
UNKNOWN = "unobservable"
STAGES = (REPORTED, BELOW, VOTE, MATCHING, ABSENT, UNKNOWN)


def load_eval():
    spec = importlib.util.spec_from_file_location("review_gate_eval", os.path.join(HERE, "eval.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


rg = load_eval()


def dropped_stage(reason):
    """review-gate.js writes these `dropped[].reason` strings."""
    if reason.startswith(("refuted (", "nit cap (")):
        return VOTE
    if reason.startswith("merged into ") or reason == "dismissed earlier":
        return MATCHING
    return None


def text_matches(golden, entry):
    text = "%s\n%s" % (entry.get("title") or "", entry.get("suggested_fix") or "")
    return all(re.search(rx, text, re.I) for rx in golden["match"])


def same_file(golden, entry):
    """A malformed drop keeps the path as the hunter wrote it, which may be absolute."""
    path = str(entry.get("file") or "").replace("\\", "/")
    want = os.path.normpath(golden["file"])
    absolute = re.match(r"/|[A-Za-z]:/", path)
    path = os.path.normpath(path)
    return path == want or bool(absolute and path.endswith("/" + want))


def lost_details(golden, entry):
    """A malformed drop is saved with file '' or line 0, and the parent's reply can
    leave a field out. What is missing cannot rule the golden entry out."""
    line = entry.get("line")
    return not entry.get("file") or (same_file(golden, entry) and (not isinstance(line, int) or not line))


def in_window(golden, entry, file_lines):
    """The grader's line rule: near the golden line, or past the known end."""
    line = entry.get("line")
    if not isinstance(line, int):
        return False
    past_end = file_lines is not None and line > file_lines
    return past_end or abs(line - golden["line"]) <= rg.LINE_WINDOW


def receipt(source, entry, note):
    return {"source": source, "path": entry.get("file"), "line": entry.get("line"),
            "title": entry.get("title"), "note": note}


def attribute_raw(golden, wf, file_lines, source, others=()):
    """(stage, receipts) for one golden entry of a complete workflow result.
    others holds the case's remaining golden entries.
    The saved reply may omit findings or drops from the original run."""
    located, unsure, voted, late, nearby, uncertain_important = {}, [], [], [], [], []
    for i, f in enumerate(wf["findings"]):
        where = "%s findings[%d]" % (source, i)
        if rg.finding_matches(golden, f, file_lines):
            return REPORTED, [receipt(where, f, "Important, %s" % f.get("id"))]
        if file_lines is None and rg.finding_matches(golden, f, golden["line"]):
            # Past the end counts as a hit, and only the worktree gives the length.
            uncertain_important.append(receipt(where, f, "file length unknown, so this may be a hit"))
            continue
        if not same_file(golden, f):
            continue
        if text_matches(golden, f):
            if in_window(golden, f, file_lines) and rg.is_important(f):
                # Shown at the threshold, but the grader did not accept its location.
                uncertain_important.append(receipt(where, f, "Important, but the grader rejects its path or line"))
            elif in_window(golden, f, file_lines):
                located.setdefault(BELOW, []).append(
                    receipt(where, f, "%s, %s" % (f.get("severity"), f.get("display"))))
            else:
                unsure.append(receipt(where, f, "matches the text outside the line window"))
                if any(rg.finding_matches(o, f) for o in others):
                    pass  # Located at another entry, so it is no copy of this one.
                elif rg.is_important(f):
                    uncertain_important.append(unsure[-1])
                elif file_lines is None and in_window(golden, f, golden["line"]):
                    late.append(unsure[-1])
        elif in_window(golden, f, file_lines):
            nearby.append(receipt(where, f, "nearby, but the text does not match"))
    if uncertain_important:
        return UNKNOWN, uncertain_important
    drops = wf.get("dropped")
    if not isinstance(drops, list) or not all(isinstance(d, dict) for d in drops):
        drops = None
    for i, d in enumerate(drops or []):
        where, reason = "%s dropped[%d]" % (source, i), str(d.get("reason") or "").strip()
        incomplete = lost_details(golden, d)
        if not incomplete and not same_file(golden, d):
            continue
        stage = dropped_stage(reason)
        if not incomplete and stage and text_matches(golden, d) and in_window(golden, d, file_lines):
            located.setdefault(stage, []).append(receipt(where, d, reason))
        elif (incomplete or in_window(golden, d, file_lines) or text_matches(golden, d)
              or (file_lines is None and in_window(golden, d, golden["line"]))):
            # dropped[] keeps no suggested_fix, so the title alone cannot rule it out,
            # and with an unknown file length neither can a later line.
            unsure.append(receipt(where, d, reason or "missing drop reason"))
            # A surviving line can still rule out a drop whose file is missing.
            line = d.get("line")
            elsewhere = (incomplete and isinstance(line, int) and line
                         and not in_window(golden, d, file_lines)
                         and not (file_lines is None and line > golden["line"]))
            if (stage == VOTE or not reason) and not elsewhere:
                voted.append(unsure[-1])
    if late and BELOW not in located:
        return UNKNOWN, late  # a Nit past an unknown end may be the furthest copy
    if MATCHING in located and not {BELOW, VOTE} & set(located):
        # A copy whose winner is not among the findings was merged into one that the
        # vote or the Nit cap then removed, or that the parent's reply left out.
        # dropped[] keeps no id, so nothing links the winner to its own drop.
        shown = {"merged into %s" % f.get("id") for f in wf["findings"]} | {"dismissed earlier"}
        if voted or {r["note"] for r in located[MATCHING]} - shown:
            return UNKNOWN, voted + located[MATCHING]
    for stage in (BELOW, VOTE, MATCHING):  # the furthest stage any copy reached
        if stage in located:
            return stage, located[stage]
    if unsure:
        return UNKNOWN, unsure
    if drops is None:
        return UNKNOWN, [receipt(source, golden, "no readable dropped list")]
    skipped = wf["coverage"].get("skipped")
    if not isinstance(skipped, list) or not all(isinstance(name, str) for name in skipped):
        skipped = []  # The grader does not check this optional field.
    note = "no matching finding in the saved reply for %d hunters" % len(wf["coverage"]["ran"])
    return ABSENT, [receipt(source, {"file": golden["file"], "line": golden["line"]},
                            note + (", skipped: %s" % ", ".join(skipped) if skipped else ""))] + nearby


def sheet_entry(rid, index, golden, stage, receipts, **extra):
    return {"id": rid, "golden": index, "file": golden["file"], "line": golden["line"],
            "stage": stage, "receipts": receipts, **extra}


def length_note(lines):
    """What the past-end rule had to go on. It comes from the worktree, which the
    sha256 of the saved files does not cover."""
    if lines is None:
        return "unknown"
    return "not used" if lines == rg.UNBOUNDED else str(lines)


def from_work(work):
    with open(os.path.join(work, "items.json"), encoding="utf-8") as handle:
        items = json.load(handle)
    out = []
    for row in rg.read_matrix(work):
        if row["kind"] != "case":
            continue
        rid, item = row["id"], items[row["id"]]
        saved, source = rg.load_output(work, rid), "out/%s.json" % rid
        why = None
        if not rg._current_output(saved, row):
            why = "no output for these inputs"
        elif rg.ungradable(saved.get("workflow")):
            why = "incomplete run: %s" % rg.ungradable(saved.get("workflow"))
        lines = [rg.file_lines(row["wt"], item["head"], g["file"]) if os.path.isdir(row["wt"]) else None
                 for g in item["golden"]]
        lines = rg.effective_lines(item["golden"], lines)
        for i, (g, n) in enumerate(zip(item["golden"], lines)):
            if why:
                stage, receipts = UNKNOWN, [receipt(source, g, why)]
            else:
                stage, receipts = attribute_raw(
                    g, saved["workflow"], n, source,
                    others=item["golden"][:i] + item["golden"][i + 1:])
            out.append(sheet_entry(rid, i, g, stage, receipts, file_length=length_note(n)))
    return out


def summary_ids(summary):
    ids = [r["id"] for r in summary["rows"]] + [p["id"] for p in summary.get("incomplete") or []]
    return set(ids + list(summary.get("missing") or []))


@contextlib.contextmanager
def scratch_repo(repo_dir):
    """A throwaway repository that reads repo_dir's objects, so rebuilding a
    synthetic head writes nothing into the checkout. Not a bare one: git refuses
    those under safe.bareRepository=explicit."""
    objects = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-path", "objects"],
        cwd=repo_dir, text=True).strip()
    with tempfile.TemporaryDirectory() as scratch:
        subprocess.run(["git", "init", "-q", scratch], check=True)
        with open(os.path.join(scratch, ".git", "objects", "info", "alternates"), "w", encoding="utf-8") as handle:
            handle.write(objects + "\n")
        yield scratch


@rg._git_context()
def items_for(summary, cases_dir, controls_dir, repo_dirs=()):
    """items.json as prepare wrote it for this summary. prepare gives only the
    synthetic controls it runs a head, so an --only run hashes the rest without."""
    items, ran = {}, summary_ids(summary)
    for kind, doc, path in rg.load_items(cases_dir, controls_dir):
        items[doc["id"]] = {"kind": kind, **doc}
        if kind == "synthetic" and doc["id"] in ran:
            repo_dir = rg.repo_dirs(repo_dirs).get(doc["repo"])
            if not repo_dir:
                sys.exit("losses: no checkout for %s; pass --repo-dir %s=PATH" % (doc["repo"], doc["repo"]))
            with scratch_repo(repo_dir) as scratch:
                items[doc["id"]]["head"] = rg.synthetic_head(scratch, doc, rg.patch_path(path, doc))
    return items


def from_summary(path, cases_dir, controls_dir, repo_dirs=()):
    """A summary keeps each hit flag and the Important findings no golden entry
    matched. Nits and dropped findings are gone, so a miss is unobservable.
    The flags are positional, so they mean something only for the definitions
    they were graded against."""
    with open(path, encoding="utf-8") as handle:
        summary = json.load(handle)
    items = items_for(summary, cases_dir, controls_dir, repo_dirs)
    if rg.grading_set(items) != summary.get("grading_set"):
        sys.exit("losses: the cases and controls changed since this summary (grading_set %s, now %s); "
                 "read it from the commit it was graded at" % (summary.get("grading_set"), rg.grading_set(items)))
    goldens = {rid: d["golden"] for rid, d in items.items() if d["kind"] == "case"}
    out, source = [], os.path.basename(path)
    for i, row in enumerate(summary["rows"]):
        if row["kind"] != "case":
            continue
        rid, where = row["id"], "%s rows[%d]" % (source, i)
        case, hits = goldens.get(rid), row.get("hits")
        if not case or (hits is not None and len(hits) != len(case)):
            sys.exit("losses: %s: the case file does not match this summary" % rid)
        for j, g in enumerate(case):
            if hits is None:
                stage, receipts = UNKNOWN, [receipt(where, g, "no per-entry hits (grader 1)")]
            elif hits[j]:
                stage, receipts = REPORTED, [receipt("%s hits[%d]" % (where, j), g, "golden location")]
            else:
                stage = UNKNOWN
                receipts = [receipt("%s hits[%d]" % (where, j), g, "missed; nits and dropped not kept")]
                receipts += [receipt("%s unmatched[%d]" % (where, k), f, "other Important finding, same file")
                             for k, f in enumerate(row.get("unmatched") or []) if same_file(g, f)]
            out.append(sheet_entry(rid, j, g, stage, receipts))
    for problem in (summary.get("incomplete") or []):
        rid = problem["id"]
        out += [sheet_entry(rid, j, g, UNKNOWN, [receipt(source, g, "incomplete run")])
                for j, g in enumerate(goldens.get(rid) or [])]
    for rid in summary.get("missing") or []:
        out += [sheet_entry(rid, j, g, UNKNOWN, [receipt(source, g, "missing run")])
                for j, g in enumerate(goldens.get(rid) or [])]
    return out


def worksheet(entries):
    counts = {stage: sum(e["stage"] == stage for e in entries) for stage in STAGES}
    keys = [(e["id"], e["golden"]) for e in entries]
    if len(set(keys)) != len(keys) or sum(counts.values()) != len(entries):
        sys.exit("losses: a golden entry was counted twice or has no stage")
    misses = len(entries) - counts[REPORTED]
    return {"golden_total": len(entries), "counts": counts,
            # A worksheet that cannot place a single miss supports no conclusion.
            "distinguishes_losses": misses == 0 or counts[UNKNOWN] + counts[ABSENT] < misses,
            "entries": entries}


def input_files(work):
    """Every saved file the worksheet reads, in a fixed order."""
    out = os.path.join(work, "out")
    names = sorted(n for n in os.listdir(out) if n.endswith(".json")) if os.path.isdir(out) else []
    return [os.path.join(work, n) for n in ("matrix.json", "items.json")] + [os.path.join(out, n) for n in names]


def digest_of(paths):
    """sha256 of the bytes of all paths in turn, as `cat paths | sha256sum` prints.
    Like cat, it names a file it cannot read and goes on: that row is incomplete."""
    total = hashlib.sha256()
    for path in paths:
        try:
            with open(path, "rb") as handle:
                total.update(handle.read())
        except OSError as error:
            print("losses: left out of the sha256: %s" % error, file=sys.stderr)
    return total.hexdigest()


def cell(value):
    return re.sub(r"\s+", " ", "?" if value is None else str(value)).replace("|", "\\|")


def markdown(sheet, source, digest):
    lines = ["Source: `%s` (sha256 `%s`)" % (source, digest), "",
             "| Stage | Golden entries |", "| --- | --- |"]
    lines += ["| %s | %d |" % item for item in sheet["counts"].items()]
    lengths = any("file_length" in e for e in sheet["entries"])
    lines += ["| total | %d |" % sheet["golden_total"], "",
              "| Case | Golden location |%s Stage | Receipts |" % (" File lines |" if lengths else ""),
              "| --- | --- |%s --- | --- |" % (" --- |" if lengths else "")]
    for e in sheet["entries"]:
        proof = "<br>".join("%s: `%s:%s` %s" % (r["source"], cell(r["path"]), cell(r["line"]), cell(r["note"]))
                            for r in e["receipts"])
        length = " %s |" % e.get("file_length", "?") if lengths else ""
        lines.append("| %s | `%s:%s` |%s %s | %s |" % (
            e["id"], cell(e["file"]), e["line"], length, e["stage"], proof))
    if not sheet["distinguishes_losses"]:
        lines += ["", "This trace cannot place any miss at a stage. Draw no conclusion from it."]
    return "\n".join(lines) + "\n"


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--work")
    group.add_argument("--summary")
    p.add_argument("--cases", default=os.path.join(HERE, "cases"))
    p.add_argument("--controls", default=os.path.join(HERE, "controls"))
    p.add_argument("--repo-dir", action="append", default=[], metavar="OWNER/NAME=PATH")
    p.add_argument("--json", action="store_true", help="print JSON instead of Markdown")
    a = p.parse_args(argv)
    if not (a.work or a.summary):
        p.error("--work and --summary need a path")
    if a.work:
        entries, source = from_work(a.work), os.path.join(a.work, "matrix.json, items.json, out/*.json")
    else:
        entries, source = from_summary(a.summary, a.cases, a.controls, a.repo_dir), a.summary
        with open(source, encoding="utf-8") as handle:
            graded = json.load(handle).get("grader", 1)
        if graded != rg.GRADER:
            print("losses: the hits come from grader %s; today's is %s" % (graded, rg.GRADER), file=sys.stderr)
    sheet = worksheet(entries)
    digest = digest_of(input_files(a.work) if a.work else [source])
    print(json.dumps(sheet, indent=1) if a.json else markdown(sheet, os.path.relpath(source, a.work or os.path.dirname(source)), digest), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())
