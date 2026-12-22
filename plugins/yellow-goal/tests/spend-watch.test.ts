import { describe, expect, it } from 'vitest';

import { SpendWatch } from '../src/spend-watch.js';

const approved = {
  maxAttempts: 3,
  caps: { perActionUsd: 1, totalUsd: 2 },
};
const spend = (attemptIndex: unknown, costUsd: unknown, extra = {}): string =>
  `${JSON.stringify({
    type: 'run.spend',
    payload: { attemptIndex, costUsd, exitClass: 'success', ...extra },
  })}\n`;
const exceeded = (
  output: string,
  limits: ConstructorParameters<typeof SpendWatch>[0] = approved
): boolean => {
  const watch = new SpendWatch(limits, 1000);
  watch.push(Buffer.from(output));
  return watch.exceeded;
};

describe('SpendWatch', () => {
  it.each([
    ['spend within the approval', spend(1, 1) + spend(2, 1), false],
    ['a failed attempt over its cap', spend(1, 1.5, { exitClass: 'x' }), false],
    ['an attempt over its cap', spend(1, 1.01), true],
    [
      'a sum over the total',
      spend(1, 0.9) + spend(2, 0.9) + spend(3, 0.3),
      true,
    ],
    [
      'an attempt with no budget left',
      spend(1, 1) + spend(2, 1) + spend(3, 0),
      true,
    ],
    [
      'an attempt after a failed one',
      spend(1, 2, { exitClass: 'x' }) + spend(2, 0, { exitClass: 'x' }),
      true,
    ],
    ['an unmetered success', spend(1, null), true],
    ['a negative cost', spend(1, -1), true],
    ['an attempt past the limit', spend(4, 0.1), true],
    ['more records than attempts', spend(1, 0.1).repeat(4), true],
    ['overspend after garbage', `not-json\n[]\n\n${spend(1, 1.5)}`, true],
    [
      'overspend after an oversized line',
      `${'x'.repeat(5000)}\n${spend(1, 1.5)}`,
      true,
    ],
    ['an unterminated record', spend(1, 1.5).trimEnd(), false],
  ])('%s', (_name, output, expected) => {
    expect(exceeded(output)).toBe(expected);
  });

  it('allows one v2 spend and flags a second', () => {
    expect(exceeded(spend(undefined, null), { maxAttempts: 1 })).toBe(false);
    expect(exceeded(spend(undefined, 0).repeat(2), { maxAttempts: 1 })).toBe(
      true
    );
  });

  it('rounds the spent total like the engine does', () => {
    const caps = { perActionUsd: 1, totalUsd: 1 };
    const output = spend(1, 0.4999995) + spend(2, 0.500001);
    expect(exceeded(output, { maxAttempts: 3, caps })).toBe(true);
  });

  it('does not let a negative cost refill the balance', () => {
    expect(exceeded(spend(1, 1) + spend(2, -1))).toBe(true);
    expect(exceeded(spend(1, -1, { exitClass: 'x' }))).toBe(false);
  });

  it('reads a record split across chunks', () => {
    const watch = new SpendWatch(approved, 1000);
    for (const byte of Buffer.from(spend(1, 1.5)))
      watch.push(Buffer.from([byte]));
    expect(watch.exceeded).toBe(true);
  });
});
