import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

const { inspect } = createRequire(import.meta.url)(
  '../../scripts/eval/prompt-style/inventory'
);

describe('prompt style inventory', () => {
  it('keeps literal comments and nested or multiline code spans out of the prose scan', () => {
    const source = [
      'Use `<!--` for a literal comment opener.',
      'You MUST confirm a merge.',
      'A wrapped code span `hides',
      'NEVER as an example`.',
      'A double-delimited span ``literal `MUST` and NEVER``.',
      '<!--',
      '```sh',
      '-->',
      'You ALWAYS ask before removing data.',
      '<!-- NEVER publish this example -->',
      '> ~~~sh',
      '> <!--',
      'You MUST keep an outdented instruction.',
    ].join('\n');
    expect(inspect(source)).toEqual([
      { line: 2, rule: 'emphasis' },
      { line: 9, rule: 'emphasis' },
      { line: 13, rule: 'emphasis' },
    ]);
  });

  it('reports actionable prose with source line numbers and preserves approvals for human review', () => {
    const source = [
      '---',
      'description: ALWAYS',
      '---',
      '> NEVER quoted',
      '```sh',
      '# ALWAYS',
      '```',
      'Use `MUST` as the literal output. “Be thorough” is quoted.',
      'You MUST ask before a merge.',
      'Always delegate each request.',
      'Double-check your answer.',
      'Be conservative.',
      '<!--',
      'NEVER shown',
      '-->',
    ].join('\n');
    expect(inspect(source)).toEqual([
      { line: 9, rule: 'emphasis' },
      { line: 10, rule: 'delegation' },
      { line: 11, rule: 'self-check' },
      { line: 12, rule: 'exhortation' },
    ]);
  });
});
