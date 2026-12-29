/**
 * Exercise the ID expressions in the three shipped submit skills against the
 * same inputs and the public examples. The skills interpret arguments in
 * prose, so these tests do not establish what a client actually commits.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import { describe, expect, it } from 'vitest';

const plugins = join(__dirname, '../../plugins');

describe.each([
  ['github-workflow', 'skills/github-stack-submit', '/github-stack:submit'],
  ['gt-workflow', 'skills/smart-submit', '/smart-submit'],
  ['gt-workflow', 'codex/skills/smart-submit', '/smart-submit'],
])('%s/%s', (plugin, path, command) => {
  const skill = readFileSync(join(plugins, plugin, path, 'SKILL.md'), 'utf8');
  const expression = skill.match(/`(\^[^`\n]+\$)`/)?.[1];
  if (!expression) throw new Error('Missing anchored issue ID expression');
  const id = new RegExp(expression);

  it('accepts complete IDs within the key and number bounds', () => {
    for (const valid of ['AB-1', 'ABCDEFG-123456']) expect(valid).toMatch(id);
    for (const invalid of [
      'A-1',
      'ABCDEFGH-1',
      'AB-',
      'AB-1234567',
      'ab-1',
      'AB-1-suffix',
      'feat/AB-1',
    ])
      expect(invalid).not.toMatch(id);
  });

  it('documents each declared argument form with the expected number of values', () => {
    const readme = readFileSync(join(plugins, plugin, 'README.md'), 'utf8');
    const examples = readme
      .split('\n')
      .filter((line) => line.startsWith(command + ' --linear-line '));
    const modes = [];
    for (const line of examples) {
      const [, , branch, mode, ...values] = line.split(/\s+/);
      expect(branch).toMatch(/\S/);
      modes.push(mode);
      if (mode === 'none') {
        expect(values).toEqual([]);
      } else {
        expect(values).toHaveLength(1);
        expect(values[0]).toMatch(id);
      }
    }
    expect(modes.sort()).toEqual(['closes', 'none', 'part-of']);
  });
});
