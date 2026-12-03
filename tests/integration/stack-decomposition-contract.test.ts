/**
 * The `## Stack Decomposition` contract lives in yellow-core's
 * `stack-decomposition-format` skill (CLAUDE-404). gt-workflow keeps two
 * copies of its body: the skill Codex reaches (Codex cannot load another
 * plugin's skill) and the Claude output style. Only the frontmatter may
 * differ; edit yellow-core's copy and paste the body into the other two.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import { describe, expect, it } from 'vitest';

const PLUGINS = join(__dirname, '..', '..', 'plugins');
const CANONICAL = 'yellow-core/skills/stack-decomposition-format/SKILL.md';
const COPIES = [
  'gt-workflow/skills/stack-decomposition-format/SKILL.md',
  'gt-workflow/output-styles/stack-decomposition.md',
  'gt-workflow/codex/skills/stack-decomposition-format/SKILL.md',
];

function body(rel: string): string {
  const text = readFileSync(join(PLUGINS, rel), 'utf8');
  const match = /^---\n[\s\S]*?\n---\n/.exec(text);
  if (!match) throw new Error(`${rel}: no frontmatter`);
  return text.slice(match[0].length);
}

describe('stack-decomposition contract copies', () => {
  it.each(COPIES)('%s matches the yellow-core body', (rel) => {
    expect(body(rel)).toBe(body(CANONICAL));
  });

  it('stack-decompose loads the canonical contract instead of restating it', () => {
    const text = readFileSync(
      join(PLUGINS, 'yellow-core/skills/stack-decompose/SKILL.md'),
      'utf8'
    );
    expect(text).toContain('skill: "yellow-core:stack-decomposition-format"');
    expect(text).not.toContain('<!-- stack-topology: linear -->');
  });
});
