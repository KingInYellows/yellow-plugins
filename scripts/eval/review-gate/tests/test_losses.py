"""Tests for losses.py. They read synthetic traces and spend nothing."""

import contextlib
import hashlib
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location("review_gate_losses", os.path.join(ROOT, "losses.py"))
ls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ls)

GOLDEN = {"file": "lib/x.sh", "line": 50, "match": ["unquoted", "path"]}


def item(**kw):
    return {"id": "F1", "file": "lib/x.sh", "line": 50, "title": "Unquoted path", "severity": "P2",
            "display": "Nit", **kw}


def trace(findings=(), dropped=(), skipped=()):
    return {"findings": list(findings), "dropped": list(dropped), "agents": 3,
            "coverage": {"ran": ["a", "b"], "failed": [], "skipped": list(skipped)}}


def stage(wf):
    return ls.attribute_raw(GOLDEN, wf, 100, "out/c.json")


class RawTest(unittest.TestCase):
    def test_each_stage_has_a_located_receipt(self):
        refuted = "refuted (0 confirmed, 1 refuted, 0 unverifiable)"
        for wf, want, where in (
            (trace([item(severity="P1", display="Important")]), ls.REPORTED, "findings[0]"),
            (trace([item()]), ls.BELOW, "findings[0]"),
            (trace(dropped=[item(reason=refuted)]), ls.VOTE, "dropped[0]"),
            (trace(dropped=[item(reason="nit cap (5)")]), ls.VOTE, "dropped[0]"),
            (trace([item(id="F2", title="Bad copy")], [item(reason="merged into F2")]), ls.MATCHING, "dropped[0]"),
            (trace(dropped=[item(reason="dismissed earlier")]), ls.MATCHING, "dropped[0]"),
            (trace(), ls.ABSENT, "out/c.json"),
        ):
            got, receipts = stage(wf)
            self.assertEqual(got, want)
            self.assertIn(where, receipts[0]["source"])
            self.assertEqual((receipts[0]["path"], receipts[0]["line"]), ("lib/x.sh", 50))

    def test_the_furthest_copy_decides(self):
        merged = item(reason="merged into F1")
        self.assertEqual(stage(trace([item()], [merged]))[0], ls.BELOW)
        self.assertEqual(stage(trace([item(display="Important")], [merged]))[0], ls.REPORTED)

    def test_what_the_trace_cannot_settle_stays_unobservable(self):
        for wf in (
            # dropped[] keeps no suggested_fix, so a nearby title proves nothing.
            trace(dropped=[item(title="Bad copy", reason="merged into F1")]),
            trace([item(line=90)]),
            trace(dropped=[item(reason="malformed finding from a")]),
            trace(dropped=[item(reason="a reason added later")]),
            {**trace(), "dropped": None},
            {**trace(), "dropped": 3},
            {**trace(), "dropped": {"F1": 1}},
            {**trace(), "dropped": ["merged into F1"]},
        ):
            self.assertEqual(stage(wf)[0], ls.UNKNOWN)

    def test_a_merged_copy_whose_winner_is_not_shown_is_unobservable(self):
        merged = item(reason="merged into F1")
        refuted = "refuted (0 confirmed, 1 refuted, 0 unverifiable)"
        # A nearby drop is no proof: the parent's reply may have left F1 out.
        self.assertEqual(stage(trace(dropped=[merged]))[0], ls.UNKNOWN)
        for near in (item(title="Bad copy", reason=refuted), item(title="Bad exit code", line=63, reason="nit cap (5)"),
                     item(title="Bad copy", file="lib/y.sh", reason=refuted)):
            for ids in ([], ["F2"], [None]):
                kept = [item(id=i, title="Bad copy", line=90) for i in ids]
                self.assertEqual(stage(trace(kept, [merged, near]))[0], ls.UNKNOWN)
        # The drop matches the golden entry itself, so no link is needed.
        self.assertEqual(stage(trace(dropped=[merged, item(reason=refuted)]))[0], ls.VOTE)
        shown = item(title="Bad copy", line=90)
        other = item(title="Bad exit code", line=90, reason=refuted)
        self.assertEqual(stage(trace([shown], [merged, other]))[0], ls.MATCHING)

    def test_a_possible_vote_outweighs_a_dismissal(self):
        dismissal = item(reason="dismissed earlier")
        for field in ("line", "file", "reason"):
            drop = item(reason="refuted (1)")
            del drop[field]
            got, receipts = stage(trace(dropped=[dismissal, drop]))
            self.assertEqual(got, ls.UNKNOWN, field)
            self.assertEqual(len(receipts), 2)
        blank = item(line=0, reason="  ")
        self.assertEqual(stage(trace(dropped=[dismissal, blank]))[0], ls.UNKNOWN)
        cap = item(line=0, reason="nit cap (5)")
        self.assertEqual(stage(trace(dropped=[dismissal, cap]))[0], ls.UNKNOWN)
        other = item(file="lib/y.sh", line=0, reason="refuted (1)")
        self.assertEqual(stage(trace(dropped=[dismissal, other]))[0], ls.MATCHING)

    def test_absence_from_a_saved_reply_cannot_locate_a_loss(self):
        label, receipts = stage(trace())
        self.assertIn("saved reply", receipts[0]["note"])
        self.assertFalse(ls.worksheet([ls.sheet_entry("c", 0, GOLDEN, label, receipts)])["distinguishes_losses"])

    def test_out_of_window_important_is_not_a_lower_severity_loss(self):
        wf = trace([item(line=90, display="Important"), item()])
        self.assertEqual(stage(wf)[0], ls.UNKNOWN)
        earlier = trace([item(line=9, display="Important")])
        self.assertIn("outside", ls.attribute_raw(GOLDEN, earlier, None, "s")[1][0]["note"])

    def test_an_important_finding_is_never_called_below_threshold(self):
        for path, shown, want in (
            ("/w/repo/lib/x.sh", "Important", ls.UNKNOWN),
            ("/w/repo/lib/x.sh", "Nit", ls.BELOW),
            ("lib/x.sh", "Important", ls.REPORTED),
        ):
            wf = trace([item(file=path, display=shown), item(id="F2")])
            self.assertEqual(stage(wf)[0], want, (path, shown))

    def test_a_malformed_skipped_list_is_left_out(self):
        for skipped in (3, "c", ["c", None], {"c": 1}, None):
            wf = trace()
            wf["coverage"]["skipped"] = skipped
            got, receipts = stage(wf)
            self.assertEqual(got, ls.ABSENT)
            self.assertNotIn("skipped", receipts[0]["note"])

    def test_a_malformed_drop_keeps_the_path_the_hunter_wrote(self):
        for path, line, want in (
            ("/w/repo/lib/x.sh", 0, ls.UNKNOWN),
            ("/w/repo/lib/x.sh", 50, ls.UNKNOWN),
            ("C:\\w\\lib\\x.sh", 0, ls.UNKNOWN),
            ("./lib/x.sh", 0, ls.UNKNOWN),
            ("/w/repo/lib/x.sh", 90, ls.ABSENT),
            ("/w/repo/mylib/x.sh", 0, ls.ABSENT),
            ("other/lib/x.sh", 0, ls.ABSENT),
        ):
            drop = item(title="(untitled)", file=path, line=line, reason="malformed finding from a")
            self.assertEqual(stage(trace(dropped=[drop]))[0], want, (path, line))

    def test_a_malformed_drop_without_a_location_rules_nothing_out(self):
        reason = "malformed finding from a"
        for lost, want in (
            (dict(line=0), ls.UNKNOWN),
            (dict(file="", line=0), ls.UNKNOWN),
            (dict(file="", line=90), ls.UNKNOWN),
            (dict(line=90), ls.ABSENT),
            (dict(file="lib/y.sh", line=0), ls.ABSENT),
        ):
            drop = item(title="(untitled)", reason=reason, **lost)
            self.assertEqual(stage(trace(dropped=[drop]))[0], want)
            self.assertEqual(stage(trace([item()], [drop]))[0], ls.BELOW)

    def test_a_nit_past_an_unknown_end_outranks_a_dropped_copy(self):
        wf = trace([item(line=900)], [item(reason="nit cap (5)")])
        for lines, want in ((None, ls.UNKNOWN), (100, ls.BELOW), (1000, ls.VOTE)):
            self.assertEqual(ls.attribute_raw(GOLDEN, wf, lines, "s")[0], want)

    def test_a_line_past_the_known_end_locates_like_the_grader(self):
        self.assertEqual(stage(trace([item(line=900)]))[0], ls.BELOW)
        self.assertEqual(stage(trace(dropped=[item(line=900, reason="nit cap (5)")]))[0], ls.VOTE)
        shared = ls.attribute_raw(GOLDEN, trace([item(line=900)]), ls.rg.UNBOUNDED, "s")
        self.assertEqual(shared[0], ls.UNKNOWN)

    def test_a_dropped_entry_past_an_unknown_end_stays_uncertain(self):
        refuted = "refuted (0 confirmed, 1 refuted, 0 unverifiable)"
        for line, lines, want in ((900, None, ls.UNKNOWN), (900, 100, ls.UNKNOWN),
                                  (900, 1000, ls.ABSENT), (9, None, ls.ABSENT)):
            wf = trace(dropped=[item(title="Bad copy", line=line, reason=refuted)])
            self.assertEqual(ls.attribute_raw(GOLDEN, wf, lines, "s")[0], want)

    def test_a_finding_past_an_unknown_end_may_be_a_hit(self):
        important = item(line=900, severity="P1", display="Important")
        for findings, lines, want in (
            ([important, item()], 100, ls.REPORTED),
            ([important, item()], None, ls.UNKNOWN),
            ([important, item(display="Important")], None, ls.REPORTED),
        ):
            got, proof = ls.attribute_raw(GOLDEN, trace(findings), lines, "s")
            self.assertEqual(got, want)
            self.assertEqual(len(proof), 1)

    def test_another_file_or_bug_is_not_evidence(self):
        got, receipts = stage(trace([item(file="lib/y.sh"), item(title="Bad exit code")], skipped=["c"]))
        self.assertEqual(got, ls.ABSENT)
        self.assertIn("skipped: c", receipts[0]["note"])
        self.assertIn("nearby", receipts[1]["note"])

    def test_stage_strings_match_the_workflow_source(self):
        path = os.path.join(ls.rg.REPO, "plugins/yellow-review/workflows/review-gate.js")
        with open(path, encoding="utf-8") as handle:
            source = handle.read()
        for text in ("`refuted (${", "`nit cap (${", "`merged into ${", "'dismissed earlier'",
                     "`malformed finding from ${"):
            self.assertIn("reason: " + text, source)
        self.assertEqual(source.count("dropped.push("), 5)

    def test_work_folder_reconciles_missing_and_incomplete_runs(self):
        with tempfile.TemporaryDirectory() as work:
            os.mkdir(os.path.join(work, "out"))
            ids = ("found", "absent-run", "failed-hunter")
            rows = [{"id": i, "kind": "case", "wt": "/nonexistent", "fingerprint": "f"} for i in ids]
            rows.append({"id": "control", "kind": "control", "wt": "/nonexistent", "fingerprint": "f"})
            failed = trace()
            failed["coverage"]["failed"] = ["b"]
            outputs = {"found": trace([item()]), "failed-hunter": failed}
            for name, data in (("matrix.json", rows),
                               ("items.json", {i: {"head": "a" * 40, "golden": [GOLDEN]} for i in ids})):
                with open(os.path.join(work, name), "w", encoding="utf-8") as handle:
                    json.dump(data, handle)
            for name, wf in outputs.items():
                with open(os.path.join(work, "out", name + ".json"), "w", encoding="utf-8") as handle:
                    json.dump({"eval_fingerprint": "f", "workflow": wf}, handle)
            with mock.patch.object(ls.rg, "shape_problems", return_value=[]):
                sheet = ls.worksheet(ls.from_work(work))
            self.assertEqual([e["stage"] for e in sheet["entries"]], [ls.BELOW, ls.UNKNOWN, ls.UNKNOWN])
            self.assertTrue(sheet["distinguishes_losses"])
            with mock.patch.object(ls.rg, "shape_problems", return_value=[]), \
                    contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(ls.main(["--work", work]), 0)
            read = b""
            for name in ("matrix.json", "items.json", "out/failed-hunter.json", "out/found.json"):
                with open(os.path.join(work, name), "rb") as handle:
                    read += handle.read()
            self.assertIn("Source: `matrix.json, items.json, out/*.json` (sha256 `%s`)"
                          % hashlib.sha256(read).hexdigest(), out.getvalue())
            self.assertIn("| found | `lib/x.sh:50` | unknown | emitted below threshold | out/found.json findings[0]: "
                          "`lib/x.sh:50` P2, Nit |", out.getvalue())

    def test_an_unreadable_output_leaves_its_row_unobservable(self):
        with tempfile.TemporaryDirectory() as work:
            os.mkdir(os.path.join(work, "out"))
            for name, data in (
                    ("matrix.json", [{"id": "c", "kind": "case", "wt": "/nonexistent", "fingerprint": "f"}]),
                    ("items.json", {"c": {"head": "a" * 40, "golden": [GOLDEN]}})):
                with open(os.path.join(work, name), "w", encoding="utf-8") as handle:
                    json.dump(data, handle)
            os.symlink("/nonexistent/c.json", os.path.join(work, "out", "c.json"))
            with contextlib.redirect_stdout(io.StringIO()) as out, \
                    contextlib.redirect_stderr(io.StringIO()) as err:
                self.assertEqual(ls.main(["--work", work]), 0)
            self.assertIn("| c | `lib/x.sh:50` | unknown | unobservable |", out.getvalue())
            self.assertIn("left out of the sha256", err.getvalue())

    def test_a_receipt_without_a_location_prints_a_question_mark(self):
        text = ls.markdown(ls.worksheet([ls.sheet_entry("c", 0, GOLDEN, ls.UNKNOWN, [
            ls.receipt("s", {}, "n")])]), "s", "d")
        self.assertIn("s: `?:?` n |", text)

    def test_a_hit_at_another_entry_does_not_hide_this_loss(self):
        refuted = "refuted (0 confirmed, 1 refuted, 0 unverifiable)"
        other = {**GOLDEN, "line": 10}
        hit = item(line=10, severity="P1", display="Important")
        for wf, want in ((trace([hit, item(id="F2")]), ls.BELOW),
                         (trace([hit], [item(reason=refuted)]), ls.VOTE)):
            self.assertEqual(ls.attribute_raw(GOLDEN, wf, 100, "s")[0], ls.UNKNOWN)
            self.assertEqual(ls.attribute_raw(GOLDEN, wf, 100, "s", others=[other])[0], want)
            self.assertEqual(ls.attribute_raw(other, wf, 100, "s", others=[GOLDEN])[0], ls.REPORTED)

    def test_a_surviving_line_can_rule_out_a_drop_without_a_file(self):
        refuted = "refuted (0 confirmed, 1 refuted, 0 unverifiable)"
        dismissed = item(reason="dismissed earlier")
        for line, lines, want in ((90, 100, ls.MATCHING), (55, 100, ls.UNKNOWN), (0, 100, ls.UNKNOWN),
                                  (101, 100, ls.UNKNOWN), (90, None, ls.UNKNOWN), (10, None, ls.MATCHING)):
            wf = trace(dropped=[dismissed, item(file="", line=line, reason=refuted)])
            self.assertEqual(ls.attribute_raw(GOLDEN, wf, lines, "s")[0], want, (line, lines))

    def test_the_documented_command_never_replaces_a_worksheet(self):
        with open(os.path.join(ROOT, "README.md"), encoding="utf-8") as handle:
            code, = re.findall(r"python3 -c '(import os, sys; os\.link[^']+)'", handle.read())
        with tempfile.TemporaryDirectory() as tmp:
            sheet, taken = os.path.join(tmp, "sheet"), os.path.join(tmp, "sheet.md")
            with open(sheet, "w", encoding="utf-8") as handle:
                handle.write("new")

            def publish():
                return subprocess.run([sys.executable, "-c", code, sheet, taken], stderr=subprocess.DEVNULL).returncode
            os.mkdir(taken)
            self.assertNotEqual(publish(), 0)
            self.assertEqual(os.listdir(taken), [])
            os.rmdir(taken)
            self.assertEqual(publish(), 0)
            self.assertNotEqual(publish(), 0)

    def test_a_drop_whose_location_was_left_out_rules_nothing_out(self):
        refuted = "refuted (0 confirmed, 1 refuted, 0 unverifiable)"
        for field, want in (("file", ls.UNKNOWN), ("line", ls.UNKNOWN), ("title", ls.UNKNOWN)):
            drop = item(title="Bad copy", reason=refuted)
            del drop[field]
            self.assertEqual(stage(trace(dropped=[drop]))[0], want, field)

    def test_markdown_escapes_paths(self):
        golden = {**GOLDEN, "file": "a|b\nc.sh"}
        text = ls.markdown(ls.worksheet([ls.sheet_entry("c", 0, golden, ls.BELOW, [
            ls.receipt("s", golden, "n")])]), "s", "d")
        self.assertIn("| c | `a\\|b c.sh:50` | emitted below threshold | s: `a\\|b c.sh:50` n |", text)

    def test_markdown_escapes_cells_and_joins_receipts(self):
        receipts = [ls.receipt("s", GOLDEN, "a|b"), ls.receipt("s", GOLDEN, "c\nd")]
        text = ls.markdown(ls.worksheet([ls.sheet_entry("c", 0, GOLDEN, ls.BELOW, receipts)]), "s", "d")
        self.assertIn("s: `lib/x.sh:50` a\\|b<br>s: `lib/x.sh:50` c d |", text)

    def test_the_file_length_behind_the_past_end_rule_is_printed(self):
        self.assertEqual([ls.length_note(n) for n in (None, 100, ls.rg.UNBOUNDED)], ["unknown", "100", "not used"])
        text = ls.markdown(ls.worksheet([ls.sheet_entry("c", 0, GOLDEN, ls.BELOW, [], file_length="100")]), "s", "d")
        self.assertIn("| Case | Golden location | File lines | Stage | Receipts |\n| --- | --- | --- | --- | --- |\n"
                      "| c | `lib/x.sh:50` | 100 | emitted below threshold |  |", text)

    def test_an_empty_path_is_a_usage_error(self):
        for option in ("--work", "--summary"):
            with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as caught:
                ls.main([option, ""])
            self.assertEqual(caught.exception.code, 2)


class SummaryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = os.path.join(self.tmp.name, "summary.json")
        self.summary = {"rows": [
            {"id": "c", "kind": "case", "hits": [True, False], "unmatched": [item(line=9), item(file="o")]},
            {"id": "k", "kind": "control", "unmatched": []}],
            "incomplete": [{"id": "i", "why": "x"}], "missing": ["m"]}
        self.items = {rid: {"kind": "case", "golden": [dict(GOLDEN) for _ in range(n)]}
                      for rid, n in (("c", 2), ("i", 1), ("m", 1))}
        self.summary["grading_set"] = ls.rg.grading_set(self.items)

    def read(self):
        with open(self.path, "w", encoding="utf-8") as handle:
            json.dump(self.summary, handle)
        with mock.patch.object(ls, "items_for", return_value=self.items):
            return ls.worksheet(ls.from_summary(self.path, "", ""))

    def test_a_miss_is_unobservable_and_every_entry_counts_once(self):
        sheet = self.read()
        self.assertEqual(sheet["golden_total"], 4)
        self.assertEqual(sheet["counts"], {**dict.fromkeys(ls.STAGES, 0), ls.REPORTED: 1, ls.UNKNOWN: 3})
        self.assertFalse(sheet["distinguishes_losses"])
        # The unmatched finding in the same file is a pointer, not a stage.
        self.assertEqual([r["line"] for r in sheet["entries"][1]["receipts"]], [50, 9])
        self.assertIn("Draw no conclusion", ls.markdown(sheet, "s", "d"))

    def test_wrong_hit_count_or_case_id_is_refused(self):
        for change in ({"hits": [True]}, {"id": "unknown"}):
            self.summary["rows"][0] = {"kind": "case", "id": "c", "hits": [True, False], **change}
            with self.assertRaisesRegex(SystemExit, "case file does not match"):
                self.read()

    def test_a_changed_case_file_is_refused(self):
        # The same number of entries, so only the hash can tell.
        self.items["c"]["golden"][0]["line"] = 7
        with self.assertRaisesRegex(SystemExit, "changed since this summary"):
            self.read()

    def test_a_summary_that_cannot_prove_its_cases_is_refused(self):
        del self.summary["grading_set"]
        with self.assertRaisesRegex(SystemExit, "changed since this summary"):
            self.read()

    def test_only_the_synthetic_controls_that_ran_get_a_head(self):
        docs = [("synthetic", {"id": i, "repo": "o/r"}, i + ".json") for i in ("ran", "idle")]
        with mock.patch.object(ls.rg, "load_items", return_value=docs), \
                mock.patch.object(ls.rg, "repo_dirs", return_value={"o/r": "."}), \
                mock.patch.object(ls, "scratch_repo", return_value=contextlib.nullcontext("s")), \
                mock.patch.object(ls.rg, "synthetic_head", return_value="abc"):
            items = ls.items_for({"rows": [{"id": "ran"}]}, "", "")
        self.assertEqual({i: d.get("head") for i, d in items.items()}, {"ran": "abc", "idle": None})

    def test_a_synthetic_head_writes_nothing_into_the_checkout(self):
        repo = os.path.join(self.tmp.name, "repo")

        def git(*args):
            return subprocess.check_output(["git", "-C", repo, *args], text=True).strip()

        def snapshot():
            return sorted(os.path.join(top, n) for top, _, names in os.walk(repo) for n in names)

        subprocess.run(["git", "init", "-q", repo], check=True)
        with open(os.path.join(repo, "a.txt"), "w", encoding="utf-8") as handle:
            handle.write("one\n")
        git("add", "a.txt")
        git("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false",
            "commit", "-qm", "base")
        patch = os.path.join(self.tmp.name, "k.patch")
        with open(patch, "w", encoding="utf-8") as handle:
            handle.write("--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-one\n+two\n")
        doc = {"id": "k", "repo": "o/r", "base": git("rev-parse", "HEAD")}
        # Git refuses bare repositories here, so the scratch one can't be bare.
        with open(os.path.join(self.tmp.name, ".gitconfig"), "w", encoding="utf-8") as handle:
            handle.write("[safe]\n\tbareRepository = explicit\n")
        before = snapshot()
        with mock.patch.dict(os.environ, {"HOME": self.tmp.name}), \
                mock.patch.object(ls.rg, "load_items", return_value=[("synthetic", doc, "k.json")]), \
                mock.patch.object(ls.rg, "repo_dirs", return_value={"o/r": repo}), \
                mock.patch.object(ls.rg, "patch_path", return_value=patch):
            head = ls.items_for({"rows": [{"id": "k"}]}, "", "")["k"]["head"]
        self.assertEqual(snapshot(), before)
        # The same head prepare computes in the checkout, so the grading set matches.
        self.assertEqual(head, ls.rg.synthetic_head(repo, doc, patch))
        self.assertNotEqual(snapshot(), before)

    def test_grader_1_rows_without_hits_are_unobservable(self):
        del self.summary["rows"][0]["hits"]
        self.assertEqual(self.read()["counts"][ls.UNKNOWN], 4)

    def test_reading_a_summary_leaves_it_unchanged(self):
        folders = [os.path.join(ROOT, name) for name in ("cases", "controls")]
        summary = {"rows": []}
        items = ls.items_for(summary, *folders)
        rid, golden = next((i, d["golden"]) for i, d in items.items() if d["kind"] == "case")
        summary = {"rows": [{"id": rid, "kind": "case", "hits": [True] * len(golden)}],
                   "grading_set": ls.rg.grading_set(items)}
        with open(self.path, "w", encoding="utf-8") as handle:
            json.dump(summary, handle)
        with open(self.path, "rb") as handle:
            before = handle.read()
        with contextlib.redirect_stdout(io.StringIO()) as out, \
                contextlib.redirect_stderr(io.StringIO()) as err:
            self.assertEqual(ls.main(["--summary", self.path, "--json"]), 0)
        self.assertIn("grader 1", err.getvalue())
        with open(self.path, "rb") as handle:
            self.assertEqual(handle.read(), before)
        self.assertEqual(json.loads(out.getvalue())["counts"][ls.REPORTED], len(golden))


if __name__ == "__main__":
    unittest.main()
