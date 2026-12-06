import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

const { inspect } = createRequire(import.meta.url)(
  '../../scripts/eval/prompt-style/inventory'
);

describe('prompt style inventory', () => {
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
