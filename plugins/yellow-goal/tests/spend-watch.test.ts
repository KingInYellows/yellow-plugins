import { describe, expect, it } from 'vitest';

import { hasSpendStatus } from '../src/pin.js';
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
/** An approved spend record of this many bytes, line end included. */
const spendOfSize = (bytes: number): string => {
  const note = 'x'.repeat(bytes - spend(1, 0.1, { note: '' }).length);
  return spend(1, 0.1, { note });
};
const exceeded = (
  output: string,
  limits: ConstructorParameters<typeof SpendWatch>[0] = approved
): boolean => {
  const watch = new SpendWatch(limits, 1000);
  watch.push(Buffer.from(output));
  return watch.exceeded;
};

describe('hasSpendStatus', () => {
  it('accepts only exact spend labels from the pinned engine', () => {
    for (const value of [
      undefined,
      7,
      '',
      '\u0085',
      '\u3164',
      ' timeout ',
      'SUCCESS',
      'success!',
      'success\u2800',
      'time\u0301out',
      'x',
      'échec',
      '失敗',
    ]) {
      expect(hasSpendStatus(value), String(value)).toBe(false);
    }
    for (const label of ['success', 'worker-not-terminated', 'engine-error']) {
      expect(hasSpendStatus(label)).toBe(true);
    }
  });
});

describe('SpendWatch', () => {
  it.each([
    ['spend within the approval', spend(1, 1) + spend(2, 1), false],
    [
      'a failed attempt over its cap',
      spend(1, 1.5, { exitClass: 'budget' }),
      false,
    ],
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
      spend(1, 2, { exitClass: 'budget' }) +
        spend(2, 0, { exitClass: 'timeout' }),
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
    ['a line that is not JSON', 'not-json\n', false],
    ['an oversized line', `${'x'.repeat(5000)}\n`, false],
    ['an unreadable spend record', '{"type":"run.spend",oops}\n', true],
    [
      'an oversized spend record',
      spend(1, 0.1, { note: 'x'.repeat(5000) }),
      true,
    ],
    [
      'an unreadable line that only quotes the spend type',
      `{${JSON.stringify('says "run.spend" here')}\n`,
      false,
    ],
    [
      'an oversized record that names the spend type in another field',
      `{"type":"run.note","about":"run.spend","note":"${'x'.repeat(5000)}"}\n`,
      false,
    ],
    ['a lookalike type with a space', '{"type":"run. spend",oops}\n', false],
    [
      'an oversized record of a lookalike type',
      `{"type":"run. spend","note":"${'x'.repeat(5000)}"}\n`,
      false,
    ],
    [
      'an unreadable spend with spaces between tokens',
      '{"type" \t :  "run.spend",oops}\n',
      true,
    ],
    [
      'an unreadable spend with an escaped field name and type',
      '{"t\\u0079pe" \t :  "run\\u002Espend",oops}\n',
      true,
    ],
    [
      'an escaped space inside the type',
      '{"type":"run.\\u0020spend",oops}\n',
      false,
    ],
    [
      'a string quoting a spend marker',
      '{"note":"\\"type\\":\\"run\\u002espend\\"",oops}\n',
      false,
    ],
    [
      'escaped quotes instead of field delimiters',
      '{\\u0022type\\u0022:"run.spend",oops}\n',
      false,
    ],
    ['a spend without a status', spend(1, 0.1, { exitClass: undefined }), true],
    ['a spend with an odd status', spend(1, 0.1, { exitClass: 7 }), true],
    ['a spend with a blank status', spend(1, 0.1, { exitClass: ' ' }), true],
    ['a control status', spend(1, 1.01, { exitClass: '\0' }), true],
    ['a padded success', spend(1, 1.01, { exitClass: 'success ' }), true],
    ['a hidden suffix', spend(1, 1.01, { exitClass: 'success\u200b' }), true],
    [
      'an unknown failure below the cap',
      spend(1, 0.1, { exitClass: 'x' }),
      true,
    ],
    [
      'a misspelled success over the cap',
      spend(1, 1.01, { exitClass: 'succes' }),
      true,
    ],
    ['a spend of the largest size', spendOfSize(1000), false],
    ['a spend one byte too large', spendOfSize(1001), true],
    [
      'an oversized spend record that never ends',
      spend(1, 0.1, { note: 'x'.repeat(5000) }).trimEnd(),
      true,
    ],
    ['an unterminated record', spend(1, 1.5).trimEnd(), false],
  ])('%s', (_name, output, expected) => {
    expect(exceeded(output)).toBe(expected);
  });

  it.each([
    ['\u0085', '\\u0085'],
    ['\u00a0', '\\u00a0'],
    ['\u2003', '\\u2003'],
    ['\u200b', '\\u200b'],
    ['\ufe0f', '\\ufe0f'],
    ['\ufeff', '\\ufeff'],
    ['success\u2800', 'success\\u2800'],
  ])(
    'treats literal, split and escaped unreadable status %j (%s) as unmetered',
    (exitClass, escaped) => {
      const line = spend(1, 1.01, { exitClass });
      expect(exceeded(line.replace(exitClass, escaped))).toBe(true);
      expect(exceeded(line)).toBe(true);
      expect(exceeded(spend(1, 0.1, { exitClass }))).toBe(true);
      for (const wire of [line, line.replace(exitClass, escaped)]) {
        const watch = new SpendWatch(approved, 1000);
        for (const byte of Buffer.from(wire)) watch.push(Buffer.from([byte]));
        expect(watch.exceeded).toBe(true);
      }
    }
  );

  it('counts bytes for a failure with multibyte text at the size limit', () => {
    const line = Buffer.from(
      spend(1, 1.5, { exitClass: 'budget', note: 'échec' })
    );
    const exact = new SpendWatch(approved, line.length);
    const tooSmall = new SpendWatch(approved, line.length - 1);
    exact.push(line);
    tooSmall.push(line);
    expect(exact.exceeded).toBe(false);
    expect(tooSmall.exceeded).toBe(true);
  });

  it('handles a split leading BOM like the JSON Lines framer', () => {
    const watch = new SpendWatch(approved, 1000);
    for (const byte of Buffer.from('\ufeff' + spend(1, 0.1)))
      watch.push(Buffer.from([byte]));
    expect(watch.exceeded).toBe(false);
    const blank = spend(2, 0.1, { exitClass: '\u2003' });
    watch.push(
      Buffer.from('\ufeff' + blank.replace('run.spend', 'run\\u002espend'))
    );
    expect(watch.exceeded).toBe(true);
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
    expect(exceeded(spend(1, -1, { exitClass: 'timeout' }))).toBe(false);
  });

  it.each([
    '{"a":"XX","type":"run.spend"}\n',
    '{"type":"run.spend","a":"XX"}\n',
    `{"a":"XX","type"${' '.repeat(50)}:\t${' '.repeat(50)}"run.spend"}\n`,
  ])(
    'finds the type of an oversized record split across chunks (%s)',
    (line) => {
      const watch = new SpendWatch(approved, 1000);
      for (const byte of Buffer.from(line.replace('XX', 'x'.repeat(2000))))
        watch.push(Buffer.from([byte]));
      expect(watch.exceeded).toBe(true);
    }
  );

  it('does not read a status that is not valid UTF-8 as a failed attempt', () => {
    const [before, after] = spend(1, 0.1, { exitClass: 'XX' }).split('XX');
    const watch = new SpendWatch(approved, 1000);
    watch.push(
      Buffer.concat([
        Buffer.from(before as string),
        Buffer.from([0xff]),
        Buffer.from(after as string),
      ])
    );
    expect(watch.exceeded).toBe(true);
  });

  it('counts a spend with an escaped type and text that is not UTF-8', () => {
    const [before, after] = spend(1, 0.1, { note: 'XX' })
      .replace('run.spend', String.raw`run\u002espend`)
      .split('XX');
    const watch = new SpendWatch(approved, 1000);
    watch.push(
      Buffer.concat([
        Buffer.from(before as string),
        Buffer.from([0xff]),
        Buffer.from(after as string),
      ])
    );
    expect(watch.exceeded).toBe(true);
  });

  it('reads a multibyte character split across chunks', () => {
    const watch = new SpendWatch(approved, 1000);
    for (const byte of Buffer.from(spend(1, 0.1, { note: 'é€' })))
      watch.push(Buffer.from([byte]));
    expect(watch.exceeded).toBe(false);
  });

  it('counts an oversized spend record once', () => {
    const line = spend(1, 0, { note: 'x'.repeat(5000) });
    expect(exceeded(line, { maxAttempts: 1 })).toBe(false);
    expect(exceeded(line.repeat(2), { maxAttempts: 1 })).toBe(true);
  });

  it.each(['type', '\\u0074ype'])(
    'ignores an escaped quote before %s inside a longer key',
    (key) => {
      const field = '{"note\\"' + key + '":"run.spend"';
      for (const line of [
        field + '\n',
        field + ',"pad":"' + 'x'.repeat(300) + '"}\n',
      ]) {
        const v2 = new SpendWatch({ maxAttempts: 1 }, 256);
        const v3 = new SpendWatch(approved, 256);
        for (const byte of Buffer.from(line)) {
          v2.push(Buffer.from([byte]));
          v3.push(Buffer.from([byte]));
        }
        expect(v3.exceeded).toBe(false);
        v2.push(Buffer.from(spend(1, 0.1)));
        expect(v2.exceeded).toBe(false);
      }
    }
  );

  it('keeps backslash parity across chunks after dropping an oversized prefix', () => {
    for (const count of [512, 513]) {
      const watch = new SpendWatch(approved, 256);
      watch.push(Buffer.from('x'.repeat(300) + '\\'.repeat(count - 1)));
      watch.push(Buffer.from('\\'));
      watch.push(Buffer.from('"type":"run.spend"'));
      expect(watch.exceeded).toBe(count % 2 === 0);
    }
  });

  it('still counts a later nested spend on the same damaged line', () => {
    const watch = new SpendWatch(approved, 128);
    watch.push(Buffer.from('{"note\\"type":"run.spend","inner":{'));
    watch.push(Buffer.from('"t\\u0079pe":"run.spend",oops}\n'));
    expect(watch.exceeded).toBe(true);
  });

  it('counts an oversized escaped spend once, before the line ends', () => {
    const escape = (text: string) =>
      [...text].map((ch) => '\\u00' + ch.charCodeAt(0).toString(16)).join('');
    const key = escape('type');
    const value = escape('run.spend');
    const line = `{"note":"${'x'.repeat(2000)}","${key}" : "${value}"}`;
    const v2 = new SpendWatch({ maxAttempts: 1 }, 1000);
    const v3 = new SpendWatch(approved, 1000);
    for (const byte of Buffer.from(line)) {
      v2.push(Buffer.from([byte]));
      v3.push(Buffer.from([byte]));
    }
    expect(v3.exceeded).toBe(true);
    v2.push(Buffer.from('\n'));
    expect(v2.exceeded).toBe(false);
    v2.push(Buffer.from(spend(undefined, 0)));
    expect(v2.exceeded).toBe(true);
  });

  it('counts a split mixed-escape marker once even if repeated on the line', () => {
    const v2 = new SpendWatch({ maxAttempts: 1 }, 32);
    const v3 = new SpendWatch(approved, 32);
    for (const part of [
      'x'.repeat(64) + '"t\\u0',
      '079pe" ' + '\t'.repeat(200),
      ': "run\\u00',
      '2Espend"',
    ]) {
      v2.push(Buffer.from(part));
      v3.push(Buffer.from(part));
    }
    expect(v3.exceeded).toBe(true);
    v2.push(Buffer.from(',"type":"run.spend"}\n'));
    expect(v2.exceeded).toBe(false);
    v2.push(Buffer.from(spend(undefined, 0)));
    expect(v2.exceeded).toBe(true);
  });

  it('counts one unreadable v2 spend and flags a second', () => {
    const line = '{"type":"run.spend",oops}\n';
    expect(exceeded(line, { maxAttempts: 1 })).toBe(false);
    expect(exceeded(line.repeat(2), { maxAttempts: 1 })).toBe(true);
  });

  it('reads a record split across chunks', () => {
    const watch = new SpendWatch(approved, 1000);
    for (const byte of Buffer.from(spend(1, 1.5)))
      watch.push(Buffer.from([byte]));
    expect(watch.exceeded).toBe(true);
  });
});
