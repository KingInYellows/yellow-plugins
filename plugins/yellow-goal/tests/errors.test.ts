import { describe, expect, it } from 'vitest';

import { GoalEngineError, stderrExcerpt } from '../src/errors.js';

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
    const body = err.afterApprovedStart(Buffer.from('boom\n')).toJson();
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
    expect(err.afterApprovedStart(Buffer.from('x'))).toBe(err);
  });
});

describe('stderrExcerpt', () => {
  it('keeps the end on one line without control characters', () => {
    expect(
      stderrExcerpt(Buffer.from(`${'x'.repeat(5000)}\n\u001b[31mend\u202e\n`))
    ).toMatch(/^x{992} \[31mend$/);
  });

  it.each([undefined, Buffer.from(''), Buffer.from(' \n')])(
    'is absent without text',
    (stderr) => expect(stderrExcerpt(stderr)).toBeUndefined()
  );
});
