import csv
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import conductor_matrix as study  # noqa: E402
import research_trace  # noqa: E402


class ConductorTest(unittest.TestCase):
    def test_each_command_has_two_identical_baselines_and_one_candidate(self):
        cases = study.questions()
        for reps in (3, 6):
            rows = list(study.matrix(cases, reps))
            self.assertEqual(len(rows), 24 * reps)
            self.assertEqual(len({row[:4] for row in rows}), len(rows))
            # Both callers see the same pair in opposite orders. The next question flips it.
            self.assertEqual([row[0] for row in rows[:8]],
                             ["A1", "A2", "A2", "A1", "A2", "A1", "A1", "A2"])
            for i, row in enumerate(rows):
                self.assertIn(row[0], ("A1", "A2") if i < 16 * reps else ("B",))
                self.assertIn(row[3], range(1, reps + 1))
                self.assert_request(row, cases)

    def assert_request(self, row, cases):
        arm, caller, case, _, request, minimum, calls, usd, model = row
        self.assertIn(model, research_trace.REGISTERED_MODELS)
        self.assertEqual(model, "claude-sonnet-5-6" if arm == "B" else "claude-opus-5-6")
        self.assertEqual((minimum, calls, usd), (2 if case == "mixed-export" else 1, 8, 5))
        self.assertIn(caller, ("research:deep", "flow:deepen-plan"))
        expected = cases[case] if caller == "research:deep" else f"plans/{case}.md"
        self.assertEqual(request, expected)

    def test_staging_separates_grading_material_and_checks_pin(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "trial"
            study.stage(root)
            with self.assertRaises(FileExistsError):
                study.stage(root)
            hashes = json.loads((root / "plugins.json").read_bytes())
            self.assertEqual(hashes["A1"], hashes["A2"])
            self.assertEqual([k for k, v in hashes["A1"].items() if hashes["B"][k] != v],
                             [study.ROLE])
            for arm, files in hashes.items():
                for path, digest in files.items():
                    self.assertEqual(hashlib.sha256((root / arm / path).read_bytes()).hexdigest(),
                                     digest)
            conductor = (root / "A1" / study.ROLE).read_text()
            self.assertEqual((root / "B" / study.ROLE).read_text(),
                             conductor.replace("\nmodel: opus\n", "\nmodel: sonnet\n", 1))
            with self.assertRaises(ValueError):
                study.candidate((root / "B" / study.ROLE).read_text())
            with (root / "matrix.tsv").open() as stream:
                self.assertEqual(len(list(csv.DictReader(stream, delimiter="\t"))), 72)
            for case, question in study.questions().items():
                plan = (root / "plans" / f"{case}.md").read_text()
                self.assertEqual(plan.splitlines()[-1], question)
                self.assertNotIn("Required evidence", plan)

    def test_disallow_short_runs(self):
        for reps in (0, 1, 2, 4, 9):
            with self.assertRaises(ValueError):
                study.stage(None, reps)
