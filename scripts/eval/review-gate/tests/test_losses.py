"""Tests for losses.py. They read synthetic traces and spend nothing."""

import contextlib
import importlib.util
import io
import json
import os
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
            (trace(dropped=[item(reason="merged into F2")]), ls.MATCHING, "dropped[0]"),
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
        ):
            self.assertEqual(stage(wf)[0], ls.UNKNOWN)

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


class SummaryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = os.path.join(self.tmp.name, "summary.json")
        self.summary = {"rows": [
            {"id": "c", "kind": "case", "hits": [True, False], "unmatched": [item(line=9), item(file="o")]},
            {"id": "k", "kind": "control", "unmatched": []}],
            "incomplete": [{"id": "i", "why": "x"}], "missing": ["m"]}
        self.goldens = {"c": [GOLDEN, GOLDEN], "i": [GOLDEN], "m": [GOLDEN]}

    def read(self):
        with open(self.path, "w", encoding="utf-8") as handle:
            json.dump(self.summary, handle)
        return ls.worksheet(ls.from_summary(self.path, self.goldens))

    def test_a_miss_is_unobservable_and_every_entry_counts_once(self):
        sheet = self.read()
        self.assertEqual(sheet["golden_total"], 4)
        self.assertEqual(sheet["counts"], {**dict.fromkeys(ls.STAGES, 0), ls.REPORTED: 1, ls.UNKNOWN: 3})
        self.assertFalse(sheet["distinguishes_losses"])
        # The unmatched finding in the same file is a pointer, not a stage.
        self.assertEqual([r["line"] for r in sheet["entries"][1]["receipts"]], [50, 9])
        self.assertIn("Draw no conclusion", ls.markdown(sheet, "s", "d"))

    def test_a_changed_case_file_is_refused(self):
        self.goldens["c"] = [GOLDEN]
        with self.assertRaises(SystemExit):
            self.read()

    def test_grader_1_rows_without_hits_are_unobservable(self):
        del self.summary["rows"][0]["hits"]
        self.assertEqual(self.read()["counts"][ls.UNKNOWN], 4)

    def test_reading_a_summary_leaves_it_unchanged(self):
        self.goldens = {d["id"]: d["golden"] for k, d, _ in
                        ls.rg.load_items(os.path.join(ROOT, "cases"), "") if k == "case"}
        rid, golden = next(iter(self.goldens.items()))
        self.summary = {"rows": [{"id": rid, "kind": "case", "hits": [True] * len(golden)}]}
        self.read()
        with open(self.path, "rb") as handle:
            before = handle.read()
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(ls.main(["--summary", self.path, "--json"]), 0)
        with open(self.path, "rb") as handle:
            self.assertEqual(handle.read(), before)
        self.assertEqual(json.loads(out.getvalue())["counts"][ls.REPORTED], len(golden))


if __name__ == "__main__":
    unittest.main()
