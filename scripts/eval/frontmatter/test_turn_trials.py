"""The two comparisons must differ by one field and have gradeable controls."""

import hashlib
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import turn_trials as trial


def load_module(path):
    """Load a file from the synthetic project without adding it to sys.path."""
    spec = spec_from_file_location(path.stem, path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class TrialTest(unittest.TestCase):
    def test_sources_differ_by_one_field(self):
        for role in trial.ROLES:
            path, baseline = trial.role_source(role, "a1")
            self.assertEqual(trial.role_source(role, "a2"), (path, baseline))
            self.assertEqual(baseline, (trial.ROOT / "plugins" / path).read_text())
            _, candidate = trial.role_source(role, "b")
            self.assertEqual(candidate.replace("\nmaxTurns: 64\n", "\n"), baseline)
            left, body = trial.command_frontmatter(baseline, path)
            right, other = trial.command_frontmatter(candidate, path)
            self.assertEqual(body, other)
            self.assertEqual(right, dict(left, maxTurns=64))
            self.assertNotIn("omitClaudeMd", right)
            with self.assertRaises(ValueError):
                trial.role_source(role, "shorter")

    def test_refuses_changed_routing_or_preloads(self):
        _, source = trial.role_source("analyst", "a1")
        for old, new in (("model: sonnet", "model: opus"), ("effort: medium", "effort: high"),
                         ("background: true", "background: false"),
                         ("memory: project", "memory: user")):
            with self.subTest(change=new), patch.object(Path, "read_text",
                                                       return_value=source.replace(old, new)):
                with self.assertRaisesRegex(ValueError, "routing"):
                    trial.role_source("analyst", "a1")
        for field in ("maxTurns", "omitClaudeMd", "skills", "hooks", "mcpServers"):
            changed = source.replace("\n---\n", f"\n{field}: null\n---\n", 1)
            with self.subTest(field=field), patch.object(Path, "read_text", return_value=changed):
                with self.assertRaisesRegex(ValueError, "fields and preloads"):
                    trial.role_source("analyst", "b")

    def test_staging_binds_the_real_dispatches_without_exposing_the_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "fixture"
            trial.stage(root)
            with self.assertRaises(FileExistsError):
                trial.stage(root)
            for path, sha in json.loads((root / "manifest.json").read_bytes()).items():
                self.assertEqual(hashlib.sha256((root / path).read_bytes()).hexdigest(), sha)
            for role, (plugin, group, name, _, _) in trial.ROLES.items():
                for case in ("1", "2"):
                    prompt = (root / role / case / "prompt.txt").read_text()
                    self.assertIn(f"{plugin}:{group}:{name}", prompt)
                    self.assertNotIn("maxTurns", prompt)
                    self.assertNotIn("manifest.json", prompt)

    def test_each_observation_has_its_own_pristine_project(self):
        for reps in (0, 1, 4, 9):
            with self.assertRaises(ValueError):
                trial.stage(None, reps)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "trial"
            trial.stage(root, reps=6)
            for arm in trial.ARMS:
                for rep in range(1, 7):
                    project = root / "analyst" / arm / "1" / str(rep) / "project"
                    marker = project / ".claude/agent-memory/repo-research-analyst/MEMORY.md"
                    self.assertFalse(marker.exists())
                    self.assertEqual((project / "CLAUDE.md").read_text(),
                                     trial.analyst(False)[0]["CLAUDE.md"])
                    marker.parent.mkdir(parents=True)
                    marker.write_text("synthetic marker")
            self.assertEqual(len(list(root.rglob("project"))), 2 * 3 * 2 * 6)
            self.assertFalse((root / "analyst/1/project").exists())

    def test_analyst_entry_point_stays_live(self):
        small, first = trial.analyst(False)
        large, second = trial.analyst(True)
        self.assertEqual(first, second)
        self.assertLess(small.items(), large.items())
        self.assertGreater(len(large), 49)
        self.assertIn("from '@store/orders'", large["apps/cli/main.mjs"])
        self.assertEqual(json.loads(large["packages/orders/package.json"])["exports"], "./index.mjs")
        self.assertIn("from '@store/normalizer'", large["packages/orders/index.mjs"])
        self.assertIn("id.trim()", large["packages/normalizer/index.mjs"])
        self.assertIn("'007'", large["packages/orders/test.mjs"])
        self.assertNotIn("packages/orders/legacy.mjs", small)
        self.assertIn("packages/orders/legacy.mjs", large)
        self.assertNotIn("legacy", large["packages/orders/index.mjs"])

    def test_review_matches_one_shot_caller_and_not_the_list_shortcut(self):
        for broken in (False, True):
            files, prompt = trial.reviewer(broken)
            self.assertGreater(prompt.count("\n+S"), 200)
            self.assertIn("<rule-vocabulary>", prompt)
            self.assertIn("adversarial (alias of correctness)", prompt)
            self.assertLess(prompt.index("--- begin untrusted"), prompt.index("+++ b/"))
            self.assertGreater(prompt.index("--- end untrusted"), prompt.rindex("+++ b/"))
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                for name in ("fares.csv", "itinerary.py", "service.py"):
                    (root / name).write_text(files[name], encoding="utf-8")
                itinerary = load_module(root / "itinerary.py")
                # Resolve the caller's import to this case only, even if another
                # test has already loaded a module with the same name.
                with patch.dict(sys.modules, {"itinerary": itinerary}):
                    service = load_module(root / "service.py")
                legs = [("S1", "S2"), ("S2", "S5"), ("S1", "S2")]
                normal = itinerary.quote(legs)
                self.assertEqual(normal, (425, [125, 175, 125]))
                self.assertEqual(service.journey(legs), (425, []) if broken else normal)
