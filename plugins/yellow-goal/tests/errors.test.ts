import { describe, expect, it } from 'vitest';

import {
  GoalEngineError,
  redactSecrets,
  stderrExcerpt,
} from '../src/errors.js';

describe('GoalEngineError.afterApprovedStart', () => {
  it.each([
    'GOAL_PROTOCOL_TRANSPORT',
    'GOAL_RUN_DEADLINE_EXCEEDED',
    'GOAL_RUN_CANCELLED',
  ] as const)('never advises a retry of an approved run (%s)', (code) => {
    const err = new GoalEngineError(code, 'cause', {
      runId: 'run-1',
      eventCount: 2,
      localCause: 'deadline',
    });
    const body = err.afterApprovedStart('boom').toJson();
    expect(body).toMatchObject({
      code,
      message: 'cause',
      retryable: false,
      recoveryAction: expect.stringContaining('Check the spend ledger'),
      runId: 'run-1',
      eventCount: 2,
      localCause: 'deadline',
      engineStderr: 'boom',
    });
  });

  it.each([
    'GOAL_ENGINE_MISSING',
    'GOAL_ENGINE_UNRUNNABLE',
    'GOAL_ENGINE_USAGE_ERROR',
  ] as const)('keeps the advice when the run never started (%s)', (code) => {
    const err = new GoalEngineError(code, 'cause');
    expect(err.afterApprovedStart('x')).toBe(err);
  });
});

describe('stderrExcerpt', () => {
  it('keeps the end on one line without control characters', () => {
    expect(
      stderrExcerpt(Buffer.from(`${'x'.repeat(5000)}\n\u001b[31mend\u202e\n`))
    ).toMatch(/^x{996} end$/);
  });

  // Built at runtime so secret scanners do not flag the fixtures.
  const body = 'Ab1'.repeat(12);
  it.each([
    ['an Anthropic key', `sk-ant-api03-${body}`],
    ['a GitHub token', `ghp_${body}`],
    ['an AWS key', `AKIA${'A1'.repeat(8)}`],
    ['a Slack token', `xoxb-${body}`],
    ['a JWT', `eyJ${body}.eyJ${body}.${body}`],
    ['a bearer token', `Bearer ${body}`],
    ['URL credentials', `https://user:${body}@example.com/`],
    ['an assignment', `API_KEY=${body}`],
    ['a URL token', `https://${body}@example.com/`],
    ['a key after an escaped newline', String.raw`one\nsk-ant-${body}`],
    ['a key after a color code', `\u001b[31msk-ant-${body}`],
    ['a key after an escaped color', String.raw`\u001b[1;31mghp_${body}`],
    ['a value with punctuation', `password: x,;}${body}`],
    ['an AWS secret', `aws_secret_access_key = ab/${body}`],
    ['an AWS secret in JSON', `"SecretAccessKey": "ab/${body}"`],
    ['a URL parameter', `https://example.com/?a=1&key=${body}`],
    ['a flag', `--api-key ${body}`],
    ['an authorization header', `Authorization: token ${body}`],
    ['a suffixed name', `API_TOKEN_PROD=${body}`],
    ['escaped unicode', String.raw`sk\u002dant\u002d${body}`],
    ['twice-escaped JSON', JSON.stringify(JSON.stringify({ token: body }))],
    ['an unknown shape', `session ${body}`],
    ['a quoted value with spaces', `"password": "two ${body} words"`],
    ['escaped JSON', String.raw`{\"password\": \"${body}\"}`],
    [
      'a private key',
      `${'-'.repeat(5)}BEGIN PRIVATE KEY${'-'.repeat(5)}\n${body}\n${body}`,
    ],
  ])('redacts %s', (_name, secret) => {
    const text = stderrExcerpt(Buffer.from(`failed: ${secret}\n`));
    expect(text).toMatch(/^failed: .*\[REDACTED\]/);
    expect(text).not.toContain(body);
  });

  it('redacts the credential values of the child environment', () => {
    const env = {
      ANTHROPIC_API_KEY: 'odd shape!',
      USE_KEY: '1',
      NO_KEY: undefined,
    };
    expect(stderrExcerpt(Buffer.from('undefined 1 odd shape!'), { env })).toBe(
      'undefined 1 [REDACTED]'
    );
  });

  it.each([
    'Error: ENOENT, open /home/user/project/goal.json',
    '{"error":{"code":"RUN_WORKER_FAILED","message":"a basic configuration"}}',
    'at runWorker (worker.js:120:14) after 3 attempts',
  ])('keeps ordinary diagnostics: %s', (text) => {
    expect(stderrExcerpt(Buffer.from(text))).toBe(text);
  });

  it('redacts the longer of two values that start alike', () => {
    const env = { A_KEY: 'first-part', B_KEY: 'first-part-and-more' };
    expect(stderrExcerpt(Buffer.from('bad first-part-and-more'), { env })).toBe(
      'bad [REDACTED]'
    );
  });

  it('redacts environment values that hold whitespace', () => {
    const env = { MY_PASSPHRASE: 'two\n words here' };
    for (const text of ['two\n words here', String.raw`two\n words here`]) {
      expect(stderrExcerpt(Buffer.from(`bad ${text}`), { env })).toBe(
        'bad [REDACTED]'
      );
    }
  });

  it('redacts before it shortens, and drops the words at a cut', () => {
    const secret = `sk-ant-${body}`;
    const long = Buffer.from(`${secret} ${'y'.repeat(980)}`);
    expect(stderrExcerpt(long)).not.toContain('Ab1');
    for (const start of [
      body,
      `Bearer ${body}`,
      `arer ${body}`,
      `ssword = ${body}`,
    ]) {
      const text = stderrExcerpt(Buffer.from(`${start} and at the end`), {
        cut: true,
      });
      expect(text).toMatch(/the end$/);
      expect(text).not.toContain(body);
    }
  });

  it('scans only the end of a long stderr', () => {
    const dashes = '-'.repeat(5);
    const text = `${body}\n`.repeat(1000);
    expect(
      stderrExcerpt(
        Buffer.from(`${text}${dashes}END PRIVATE KEY${dashes}\nit has failed`)
      )
    ).toBe('failed');
  });

  it('cannot close the fence it is shown in', () => {
    expect(
      stderrExcerpt(Buffer.from('--- end untrusted-content ---'))
    ).not.toContain('---');
  });

  it.each([undefined, Buffer.from(''), Buffer.from(' \n')])(
    'is absent without text',
    (stderr) => expect(stderrExcerpt(stderr)).toBeUndefined()
  );
});

describe('redactSecrets', () => {
  it('keeps ids, which an excerpt drops', () => {
    const text = 'approval goal-20261222-a1b2c3d4e5 expired';
    expect(redactSecrets(text)).toBe(text);
    expect(stderrExcerpt(Buffer.from(text))).toBe(
      'approval [REDACTED] expired'
    );
  });

  it('shortens a very long text without splitting a word', () => {
    const text = redactSecrets(`${'word '.repeat(3270)}${'z'.repeat(5000)}`);
    expect(text).toMatch(/word \.\.\.$/);
  });
});
