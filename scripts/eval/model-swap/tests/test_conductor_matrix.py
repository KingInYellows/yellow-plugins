import csv
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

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
            manifest = json.loads((root / "plugins.json").read_bytes())
            self.assertEqual(manifest["commit"], subprocess.check_output(
                ["git", "rev-parse", "HEAD"], text=True, cwd=study.ROOT).strip())
            hashes = manifest["arms"]
            self.assertEqual(hashes["A1"], hashes["A2"])
            self.assertEqual([k for k, v in hashes["A1"].items() if hashes["B"][k] != v],
                             [study.ROLE])
            for arm, files in hashes.items():
                marketplace = json.loads((root / arm / ".claude-plugin/marketplace.json").read_bytes())
                self.assertEqual({p["source"] for p in marketplace["plugins"]},
                                 {"./yellow-core", "./yellow-research"})
                self.assertTrue(files["yellow-research/scripts/start-exa.sh"]["executable"])
                for path, entry in files.items():
                    self.assertNotIn("tests", Path(path).parts)
                    self.assertEqual(hashlib.sha256((root / arm / path).read_bytes()).hexdigest(),
                                     entry["sha256"])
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

    def test_each_row_gets_a_pristine_plan_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, project = Path(tmp) / "trial", Path(tmp) / "row"
            study.stage(root)
            project.mkdir()
            request = "plans/retry-delay.md"
            study.place_plan(root, project, request)
            self.assertEqual((project / request).read_bytes(), (root / request).read_bytes())
            with self.assertRaises(FileExistsError):
                study.place_plan(root, project, request)
            for unknown in ("plans/other.md", "plugins.json"):
                with self.assertRaisesRegex(ValueError, "Unknown plan"):
                    study.place_plan(root, project, unknown)
            (root / "plans/json-number.md").write_text("already annotated")
            with self.assertRaisesRegex(ValueError, "digest"):
                study.place_plan(root, project, "plans/json-number.md")
            self.assertFalse((project / "plans/json-number.md").exists())

    def test_unstaged_edits_cannot_enter_any_arm(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "trial"
            relative = "yellow-core/README.md"
            committed = subprocess.check_output(["git", "show", f"HEAD:plugins/{relative}"],
                                                cwd=study.ROOT)
            # Reuse the repository's objects with a disposable working directory.
            checkout = Path(tmp) / "checkout"
            dirty = checkout / "plugins" / relative
            dirty.parent.mkdir(parents=True)
            dirty.write_bytes(b"uncommitted edit")
            objects = subprocess.check_output(["git", "rev-parse", "--absolute-git-dir"],
                                              cwd=study.ROOT, text=True).strip()
            with patch.object(study, "ROOT", checkout), patch.dict(
                os.environ, GIT_DIR=objects, GIT_WORK_TREE=str(checkout)
            ):
                study.stage(root)
            for arm in study.MODELS:
                self.assertEqual((root / arm / relative).read_bytes(), committed)

    def test_refuses_nonregular_entries_in_the_enrolled_tree(self):
        for kind in ("120000 blob", "160000 commit"):
            entry = f"{kind} {'a' * 40}\tyellow-core/alias\0"
            with self.subTest(kind=kind), patch.object(subprocess, "check_output", return_value=entry):
                with self.assertRaisesRegex(ValueError, "regular"):
                    list(study.plugin_files("a" * 40))

    @staticmethod
    def profile(root, arm):
        profile = root / "profiles" / arm
        rows = []
        for name in ("yellow-core", "yellow-research"):
            plugin = root / arm / name
            version = json.loads((plugin / ".claude-plugin/plugin.json").read_bytes())["version"]
            dest = profile / "plugins/cache/yellow-plugins" / name / version
            shutil.copytree(plugin, dest)
            rows.append({"id": name + "@yellow-plugins", "enabled": True, "scope": "user",
                         "installPath": str(dest)})
        return str(profile), rows

    def test_preflight_binds_paths_and_exact_contents_even_for_identical_arms(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve() / "trial"
            study.stage(root)
            profiles = {arm: self.profile(root, arm) for arm in study.MODELS}
            for arm, (profile, rows) in profiles.items():
                with patch.dict(os.environ, CLAUDE_CONFIG_DIR=profile):
                    self.assertEqual(study.check_profile(root, arm, rows), Path(rows[1]["installPath"]))
            profile, rows = profiles["A1"]
            with patch.dict(os.environ, CLAUDE_CONFIG_DIR=profile):
                for other in (rows[:1], rows + rows[:1], profiles["A2"][1], profiles["B"][1],
                              [rows[0], dict(rows[1], enabled=False)],
                              [rows[0], dict(rows[1], scope="project")]):
                    with self.subTest(rows=other), self.assertRaises(ValueError):
                        study.check_profile(root, "A1", other)
                with self.assertRaises(ValueError):
                    study.check_profile(root, "A2", profiles["A2"][1])
                with patch.object(study, "revision", return_value="f" * 40):
                    with self.assertRaisesRegex(ValueError, "changed"):
                        study.check_profile(root, "A1", rows)
                installed = Path(rows[0]["installPath"])
                file = installed / "README.md"
                original = file.read_bytes()
                file.write_bytes(b"edited")
                self.assertRaisesRegex(ValueError, "digest", study.check_profile, root, "A1", rows)
                file.unlink()
                self.assertRaisesRegex(ValueError, "inventory", study.check_profile, root, "A1", rows)
                file.symlink_to(root / "A1/yellow-core/README.md")
                self.assertRaisesRegex(ValueError, "type", study.check_profile, root, "A1", rows)
                file.unlink()
                file.write_bytes(original)
                extra = installed / "extra.md"
                extra.touch()
                self.assertRaisesRegex(ValueError, "inventory", study.check_profile, root, "A1", rows)
                extra.unlink()
                script = Path(rows[1]["installPath"]) / "scripts/start-exa.sh"
                script.chmod(0o600)
                self.assertRaisesRegex(ValueError, "executable", study.check_profile, root, "A1", rows)
                script.chmod(0o700)
                study.check_profile(root, "A1", rows)
                (root / "A1/yellow-research/README.md").write_bytes(b"edited")
                self.assertRaisesRegex(ValueError, "digest", study.check_profile, root, "A1", rows)

    def test_disallow_short_runs(self):
        for reps in (0, 1, 2, 4, 9):
            with self.assertRaises(ValueError):
                study.stage(None, reps)
