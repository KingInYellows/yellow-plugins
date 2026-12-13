"""Keep the cap and project context decisions aligned with plugin agents."""

import re
import unittest
from pathlib import Path

from smoke import command_frontmatter


def documented_values(text, field):
    """Settings use the inline code syntax shown in the policy."""
    return re.findall(rf"`{re.escape(field)}: ([^`]+)`", text)


def ignored_agent_fields(metadata):
    return {"permissionMode", "hooks", "mcpServers"}.intersection(metadata)


class AgentPolicyTest(unittest.TestCase):
    def test_cap_values_are_exact_and_unambiguous(self):
        self.assertEqual(documented_values("`maxTurns: 1` [results](trial)", "maxTurns"), ["1"])
        for cell in ("`maxTurns: 10`", "`maxTurns: 1.5`", "`maxTurns: 1` or `maxTurns: 10`"):
            with self.subTest(cell=cell):
                self.assertNotEqual(documented_values(cell, "maxTurns"), ["1"])

    def test_ignored_fields_after_yaml_merge(self):
        for fields, expected in [
            ("<<: *defaults", {"hooks"}),
            ("<<: [*defaults, {mcpServers: []}]", {"hooks", "mcpServers"}),
            ('"<<": *defaults\nmetadata: {<<: *defaults}', set()),
        ]:
            with self.subTest(fields=fields):
                source = f"---\ndefaults: &defaults {{hooks: {{}}}}\n{fields}\n---\nBody."
                metadata, _ = command_frontmatter(source, "sample")
                self.assertEqual(ignored_agent_fields(metadata), expected)

    def test_plugin_agent_fields_and_pinned_model_decisions(self):
        repo = Path(__file__).resolve().parents[3]
        pinned = {}
        for source in (repo / "plugins").glob("*/agents/**/*.md"):
            metadata, _ = command_frontmatter(source.read_text(encoding="utf-8"), source)
            ignored = ignored_agent_fields(metadata)
            self.assertFalse(ignored, f"{source}: unsupported plugin agent fields {sorted(ignored)}")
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
                self.assertEqual(documented_values(turns, "maxTurns"), [str(metadata["maxTurns"])], path)
            else:
                self.assertRegex(turns, r"^(Retain|Trial) \S", path)
            if metadata.get("omitClaudeMd"):
                self.assertEqual(documented_values(instructions, "omitClaudeMd"), ["true"], path)
            else:
                self.assertRegex(instructions, r"^(Keep|Trial) \S", path)

        self.assertEqual(decisions, set(pinned))
