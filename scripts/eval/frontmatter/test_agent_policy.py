"""Keep the cap and project context decisions aligned with plugin agents."""

import re
import unittest
from pathlib import Path

from smoke import command_frontmatter


class AgentPolicyTest(unittest.TestCase):
    def test_each_pinned_agent_has_effort_and_both_decisions(self):
        repo = Path(__file__).resolve().parents[3]
        pinned = {}
        for source in (repo / "plugins").glob("*/agents/**/*.md"):
            metadata, _ = command_frontmatter(source.read_text(encoding="utf-8"), source)
            if metadata.get("model") in (None, "inherit"):
                continue
            self.assertTrue(metadata.get("effort"), source)
            pinned[source.relative_to(repo).as_posix()] = metadata

        policy = repo / "docs/research/agent-turn-decisions.md"
        decisions = set()
        for row in policy.read_text(encoding="utf-8").splitlines():
            if not row.startswith("| ["):
                continue
            cells = row.strip("|").split("|")
            self.assertEqual(len(cells), 4, row)
            link, _, turns, instructions = (cell.strip() for cell in cells)
            match = re.fullmatch(r"\[([^]]+)\]\(\.\./\.\./(plugins/[^)]+\.md)\)", link)
            self.assertIsNotNone(match, link)
            name, path = match.groups()
            self.assertIn(path, pinned)
            self.assertNotIn(path, decisions)
            decisions.add(path)
            metadata = pinned[path]
            self.assertEqual(name, metadata.get("name", Path(path).stem), path)
            if "maxTurns" in metadata:
                self.assertIn(f"maxTurns: {metadata['maxTurns']}", turns, path)
            else:
                self.assertRegex(turns, r"^(Retain|Trial) \S", path)
            if metadata.get("omitClaudeMd"):
                self.assertIn("omitClaudeMd: true", instructions, path)
            else:
                self.assertRegex(instructions, r"^(Keep|Trial) \S", path)

        self.assertEqual(decisions, set(pinned))
