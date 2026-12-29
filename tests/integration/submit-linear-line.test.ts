/**
 * Compare submit hints, skill declarations and examples with one contract.
 * Exercise the shipped ID expressions too. The skills interpret arguments in
 * prose, so these tests do not establish what a client actually commits.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import { describe, expect, it } from 'vitest';

const plugins = join(__dirname, '../../plugins');
const option = '--linear-line <branch>';
const linked = ['part-of', 'closes'];
const modes = [...linked, 'none'];

it.each([
  'github-workflow/commands/github-stack/submit.md',
  'gt-workflow/skills/smart-submit/SKILL.md',
])('%s declares the full argument hint', (path) => {
  const text = readFileSync(join(plugins, path), 'utf8');
  const hint = text.match(/^argument-hint: .*$/m)?.[0];
  expect(hint).toContain(`[${option} ${modes.join('|')} [<ISSUE-ID>]]`);
});

it('forwards the full GitHub command arguments to github-stack-submit', () => {
  const wrapper = readFileSync(
    join(plugins, 'github-workflow/commands/github-stack/submit.md'),
    'utf8'
  );
  const usage = wrapper.split('## Usage')[1]?.replace(/\s+/g, ' ');
  expect(usage).toContain('skill: "github-stack-submit"');
  expect(usage).toContain('Pass the args string `$ARGUMENTS`');
});

describe.each([
  ['github-workflow', 'skills/github-stack-submit', '/github-stack:submit'],
  ['gt-workflow', 'skills/smart-submit', '/smart-submit'],
  ['gt-workflow', 'codex/skills/smart-submit', '/smart-submit'],
])('%s/%s', (plugin, path, command) => {
  const skill = readFileSync(join(plugins, plugin, path, 'SKILL.md'), 'utf8');
  const expression = skill.match(/`(\^[^`\n]+\$)`/)?.[1];
  if (!expression) throw new Error('Missing anchored issue ID expression');
  const id = new RegExp(expression);

  it('requires an ID only for the two linked modes', () => {
    const forms = Array.from(
      skill.matchAll(/`(--linear-line [^`\n]+)`/g),
      (match) => match[1]
    );
    expect(forms).toEqual([
      `${option} ${linked.join('|')} <ISSUE-ID>`,
      `${option} none`,
    ]);
  });

  it('accepts complete IDs within the key and number bounds', () => {
    for (const valid of ['AB-1', 'ABCDEFG-123456']) expect(valid).toMatch(id);
    for (const invalid of [
      'A-1',
      'ABCDEFGH-1',
      'AB-',
      'AB-1234567',
      'ab-1',
      'A1-42',
      'AB-4X',
      'AB-1-suffix',
      'feat/AB-1',
    ])
      expect(invalid).not.toMatch(id);
  });

  it('documents each declared argument form with the expected number of values', () => {
    const readme = readFileSync(join(plugins, plugin, 'README.md'), 'utf8');
    expect(readme).toContain('`' + expression + '`');
    const examples = readme
      .split('\n')
      .filter((line) => line.startsWith(command + ' --linear-line '));
    const documented = [];
    for (const line of examples) {
      const [, , branch, mode, ...values] = line.split(/\s+/);
      expect(branch).toBe('feat/ENG-123-login');
      documented.push(mode);
      if (mode === 'none') {
        expect(values).toEqual([]);
      } else {
        expect(values).toHaveLength(1);
        expect(values[0]).toMatch(id);
      }
    }
    expect(documented.sort()).toEqual([...modes].sort());
  });
});
