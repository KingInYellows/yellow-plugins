"""Exercise the offline Phase 3 comparison without a Claude process."""

import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import work_panel as panel  # noqa: E402


class WorkPanelTest(unittest.TestCase):
    def test_each_arm_changes_only_one_header(self):
        original = panel.plugin_files("a1")
        self.assertEqual(original, panel.plugin_files("a2"))
        for arm, name in panel.TARGETS.items():
            file = f"agents/review/{name}.md"
            changed = panel.plugin_files(arm)
            self.assertEqual([k for k in original if original[k] != changed[k]], [file])
            self.assertEqual(changed[file], original[file].replace(
                "model: opus\neffort: high", "model: sonnet\neffort: high", 1
            ))
        with self.assertRaises(ValueError):
            panel.plugin_files("both")

    def test_staging_binds_inputs_without_leaking_answers(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "study"
            panel.stage(root)
            with self.assertRaises(FileExistsError):
                panel.stage(root)
            manifest = json.loads((root / "manifest.json").read_text())
            for relative, wanted in manifest["inputs"].items():
                self.assertEqual(hashlib.sha256((root / relative).read_bytes()).hexdigest(), wanted)
            self.assertEqual(sorted(n for pair in panel.PAIRS for n in pair), list(range(1, 17)))
            for index in range(1, 9):
                prompt = (root / str(index) / "prompt.txt").read_text()
                self.assertIn(panel.instructions(), prompt)
                self.assertNotIn("NO_FINDING", prompt)
                self.assertNotIn("selfcheck", prompt)
                self.assertEqual(prompt.count("+++ b/"), 2)
                self.assertEqual(len(list((root / str(index) / "project").rglob("*.py"))), 2)

    def test_native_envelope_grades_existing_positives_and_controls(self):
        fixture = json.loads(panel.SOURCE.read_text())
        for case in fixture["prompts"]:
            key = case["id"]
            role = "sentinel" if int(key[3:]) <= 8 else "performance"
            checks = case["selfcheck"]
            filename = case["text"].splitlines()[0].split()[-1]

            def reply(text, line=2):
                if text == "NO_FINDING":
                    return "REVIEW_COMPLETE: 0"
                return f"1. P2 {filename}:{line} {text}\nREVIEW_COMPLETE: 1"

            with self.subTest(case=key):
                self.assertTrue(panel.signal(fixture, role, key, reply(checks["reply"])))
                for wrong in checks["reply_fails"]:
                    self.assertFalse(panel.signal(fixture, role, key, reply(wrong)), wrong)
                if checks["reply"] != "NO_FINDING":
                    self.assertFalse(panel.signal(fixture, role, key, reply(checks["reply"], 999)))

    def test_rejects_partial_and_contradictory_handbacks(self):
        pair = ["P1 a/b.py:3 first", "P2 c/d.py:4 second"]
        reply = f"1. {pair[0]}\n2) {pair[1]}\nREVIEW_COMPLETE: 2"
        self.assertEqual(panel.findings(reply), pair)
        for text in ("", "NO_FINDING", "REVIEW_COMPLETE: 1", reply.replace("2)", "1)"),
                     "REVIEW_COMPLETE: 0\nREVIEW_COMPLETE: 0", "1. P1 a/b.py:2\nREVIEW_COMPLETE: 0",
                     "2. P3 a/b.py:2\nREVIEW_COMPLETE: 1", "1. P4 a/b.py:2\nREVIEW_COMPLETE: 1",
                     "1. P2 a/b.py:1\u0662\nREVIEW_COMPLETE: 1",
                     "1. P2 no location\nREVIEW_COMPLETE: 1"):
            with self.subTest(text=text), self.assertRaises(ValueError):
                panel.findings(text)
