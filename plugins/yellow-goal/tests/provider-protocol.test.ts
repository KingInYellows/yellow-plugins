/**
 * Pure unit coverage for the Provider Protocol validators. No child
 * processes, no filesystem: only buffers and plain objects.
 */
import { describe, expect, it } from 'vitest';

import {
  GoalEngineError,
  RUN_REFUSAL_CODES,
  type GoalErrorCode,
} from '../src/errors.js';
import {
  CAPABILITIES_SCHEMA_VERSION,
  CONSUMER_LIMITS,
  JsonLinesFramer,
  PROTOCOL_V1,
  PROTOCOL_V3,
  PROTOCOL_VERSION,
  REAL_RUN_EXECUTOR_CAPABILITY,
  REQUEST_SCHEMA_VERSION,
  REQUIRED_CAPABILITIES,
  REQUIRED_OPERATIONS,
  RUN_EVENT_SCHEMA_VERSION,
  RealRunStreamValidator,
  RunStreamValidator,
  STUB_SCENARIOS,
  boundedString,
  classifyPreflightFailure,
  parseSingleJsonObject,
  validateCapabilities,
  validateTargetCapabilities,
  validateRealRunRefusal,
  validateRealRunTerminalAgreement,
  validateTerminalAgreement,
  validateVersionProbe,
  type ValidatedSummary,
} from '../src/provider-protocol.js';

// Deliberately synthetic: proves the validators are parameterized by the
// caller rather than reading the module pin.
const PIN = '9.9.9-test';

function expectGoalError(fn: () => unknown, code: GoalErrorCode): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(GoalEngineError);
    expect((err as GoalEngineError).code).toBe(code);
    return;
  }
  throw new Error('expected function to throw a GoalEngineError');
}

function makeCapabilities(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    schemaVersion: CAPABILITIES_SCHEMA_VERSION,
    protocolVersion: PROTOCOL_VERSION,
    supportedProtocols: [PROTOCOL_V1, PROTOCOL_VERSION],
    engineVersion: PIN,
    requestSchemaVersion: REQUEST_SCHEMA_VERSION,
    runEventSchemaVersion: RUN_EVENT_SCHEMA_VERSION,
    operations: [...REQUIRED_OPERATIONS],
    capabilities: [...REQUIRED_CAPABILITIES, REAL_RUN_EXECUTOR_CAPABILITY],
    stubScenarios: [...STUB_SCENARIOS],
    limits: {
      maxEventBytes: 1_048_576,
      maxQueuedBytes: 4_194_304,
      writerFinalizationTimeoutMs: 5_000,
    },
    ...overrides,
  };
}

describe('target-bound discovery', () => {
  const v3 = makeCapabilities({
    protocolVersion: PROTOCOL_V3,
    supportedProtocols: [PROTOCOL_V1, PROTOCOL_VERSION, PROTOCOL_V3],
    capabilities: [...REQUIRED_CAPABILITIES, REAL_RUN_EXECUTOR_CAPABILITY, 'run.target-bound'],
  });
  it('keeps the v2 and v3 handshakes distinct', () => {
    expect(validateTargetCapabilities(v3, PIN).protocolVersion).toBe(PROTOCOL_V3);
    expectGoalError(() => validateCapabilities(v3, PIN), 'GOAL_PROTOCOL_INCOMPATIBLE');
  });
  it.each([
    {protocolVersion: PROTOCOL_VERSION},
    {supportedProtocols: [PROTOCOL_V1, PROTOCOL_VERSION]},
    {supportedProtocols: [PROTOCOL_V3]},
    {capabilities: makeCapabilities()['capabilities']},
    {engineVersion: 'wrong-pin'},
  ])('refuses incomplete v3 discovery %j', defect => {
    expectGoalError(() => validateTargetCapabilities({...v3, ...defect}, PIN), 'GOAL_PROTOCOL_INCOMPATIBLE');
  });
});

describe('validateCapabilities', () => {
  it('accepts the exact engine-shaped happy path', () => {
    const result = validateCapabilities(makeCapabilities(), PIN);
    expect(result).toMatchObject({
      schemaVersion: CAPABILITIES_SCHEMA_VERSION,
      protocolVersion: PROTOCOL_VERSION,
      engineVersion: PIN,
      requestSchemaVersion: REQUEST_SCHEMA_VERSION,
      runEventSchemaVersion: RUN_EVENT_SCHEMA_VERSION,
    });
    expect(result.operations).toEqual(
      expect.arrayContaining(REQUIRED_OPERATIONS as unknown as string[])
    );
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.limits)).toBe(true);
  });

  it('rejects a non-object value', () => {
    expectGoalError(
      () => validateCapabilities(null, PIN),
      'GOAL_PROTOCOL_INVALID'
    );
    expectGoalError(
      () => validateCapabilities([], PIN),
      'GOAL_PROTOCOL_INVALID'
    );
    expectGoalError(
      () => validateCapabilities('nope', PIN),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each([
    'schemaVersion',
    'protocolVersion',
    'requestSchemaVersion',
    'runEventSchemaVersion',
  ])('rejects a wrong %s identity as incompatible', (field) => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({ [field]: 'wrong-identity' }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });

  it('rejects an engineVersion/pin disagreement as incompatible, with extras', () => {
    try {
      validateCapabilities(makeCapabilities({ engineVersion: '9.9.9' }), PIN);
      throw new Error('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(GoalEngineError);
      const goalErr = err as GoalEngineError;
      expect(goalErr.code).toBe('GOAL_PROTOCOL_INCOMPATIBLE');
      expect(goalErr.engineVersion).toBe('9.9.9');
      expect(goalErr.pinnedVersion).toBe(PIN);
    }
  });

  it.each(REQUIRED_OPERATIONS)(
    'rejects capabilities missing required operation %s',
    (missing) => {
      const operations = REQUIRED_OPERATIONS.filter((op) => op !== missing);
      expectGoalError(
        () => validateCapabilities(makeCapabilities({ operations }), PIN),
        'GOAL_PROTOCOL_INCOMPATIBLE'
      );
    }
  );

  it.each(REQUIRED_CAPABILITIES)(
    'rejects capabilities missing required capability %s',
    (missing) => {
      const capabilities = REQUIRED_CAPABILITIES.filter((c) => c !== missing);
      expectGoalError(
        () => validateCapabilities(makeCapabilities({ capabilities }), PIN),
        'GOAL_PROTOCOL_INCOMPATIBLE'
      );
    }
  );

  it.each(STUB_SCENARIOS)(
    'rejects capabilities missing required stub scenario %s',
    (missing) => {
      const stubScenarios = STUB_SCENARIOS.filter((s) => s !== missing);
      expectGoalError(
        () => validateCapabilities(makeCapabilities({ stubScenarios }), PIN),
        'GOAL_PROTOCOL_INCOMPATIBLE'
      );
    }
  );

  it.each([
    ['duplicate entries', [...REQUIRED_OPERATIONS, REQUIRED_OPERATIONS[0]]],
    ['an empty-string entry', [...REQUIRED_OPERATIONS, '']],
    ['a non-string entry', [...REQUIRED_OPERATIONS, 42 as unknown as string]],
  ])('rejects operations with %s as malformed', (_label, operations) => {
    expectGoalError(
      () => validateCapabilities(makeCapabilities({ operations }), PIN),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each([
    ['0', 0],
    ['negative', -1],
    ['a float', 1.5],
    ['a non-safe integer', Number.MAX_SAFE_INTEGER + 10],
    ['a non-number', 'nope' as unknown as number],
  ])('rejects limits.maxEventBytes = %s as malformed', (_label, value) => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({
            limits: {
              maxEventBytes: value,
              maxQueuedBytes: 4_194_304,
              writerFinalizationTimeoutMs: 5_000,
            },
          }),
          PIN
        ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects limits.maxEventBytes over the consumer bound as incompatible', () => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({
            limits: {
              maxEventBytes: CONSUMER_LIMITS.maxEventBytes + 1,
              maxQueuedBytes: 4_194_304,
              writerFinalizationTimeoutMs: 5_000,
            },
          }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });

  it('rejects limits.maxQueuedBytes over the consumer bound as incompatible', () => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({
            limits: {
              maxEventBytes: 1_048_576,
              maxQueuedBytes: CONSUMER_LIMITS.maxStdoutBytes + 1,
              writerFinalizationTimeoutMs: 5_000,
            },
          }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });

  it('rejects writerFinalizationTimeoutMs over 60_000ms as incompatible', () => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({
            limits: {
              maxEventBytes: 1_048_576,
              maxQueuedBytes: 4_194_304,
              writerFinalizationTimeoutMs: 60_001,
            },
          }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });

  it('accepts exact-bound limits (not "over")', () => {
    expect(() =>
      validateCapabilities(
        makeCapabilities({
          limits: {
            maxEventBytes: CONSUMER_LIMITS.maxEventBytes,
            maxQueuedBytes: CONSUMER_LIMITS.maxStdoutBytes,
            writerFinalizationTimeoutMs: 60_000,
          },
        }),
        PIN
      )
    ).not.toThrow();
  });

  it('accepts additive unknown fields, capabilities, and scenarios', () => {
    const result = validateCapabilities(
      makeCapabilities({
        somethingNew: true,
        operations: [...REQUIRED_OPERATIONS, 'future.operation'],
        capabilities: [
          ...REQUIRED_CAPABILITIES,
          REAL_RUN_EXECUTOR_CAPABILITY,
          'future.capability',
        ],
        stubScenarios: [...STUB_SCENARIOS, 'future-scenario'],
        limits: {
          maxEventBytes: 1_048_576,
          maxQueuedBytes: 4_194_304,
          writerFinalizationTimeoutMs: 5_000,
          futureLimit: 1,
        },
      }),
      PIN
    );
    expect(result.operations).toContain('future.operation');
    expect(result.capabilities).toContain('future.capability');
    expect(result.stubScenarios).toContain('future-scenario');
    expect(Reflect.has(result, 'somethingNew')).toBe(false);
  });

  it('requires v2 identity, both supported protocols, and the real-run capability', () => {
    const result = validateCapabilities(makeCapabilities(), PIN);
    expect(result.protocolVersion).toBe('yellow-goal/provider-protocol/v2');
    expect(result.supportedProtocols).toEqual(
      expect.arrayContaining([
        'yellow-goal/provider-protocol/v1',
        'yellow-goal/provider-protocol/v2',
      ])
    );
    expect(result.capabilities).toContain(REAL_RUN_EXECUTOR_CAPABILITY);
    expect(result.capabilities).not.toContain('run.executor.claude-code');
  });

  it('rejects a v2 document that omits v1 from supportedProtocols', () => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({ supportedProtocols: [PROTOCOL_VERSION] }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });

  it('rejects capabilities that omit the real-run executor', () => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({ capabilities: [...REQUIRED_CAPABILITIES] }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });

  it('rejects capabilities that advertise the legacy claude-code executor', () => {
    expectGoalError(
      () =>
        validateCapabilities(
          makeCapabilities({
            capabilities: [
              ...REQUIRED_CAPABILITIES,
              REAL_RUN_EXECUTOR_CAPABILITY,
              'run.executor.claude-code',
            ],
          }),
          PIN
        ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
  });
});

describe('validateVersionProbe', () => {
  it('returns engineVersion on agreement', () => {
    expect(validateVersionProbe({ engineVersion: PIN }, PIN)).toBe(PIN);
  });

  it('throws a version mismatch with extras', () => {
    try {
      validateVersionProbe({ engineVersion: '9.9.9' }, PIN);
      throw new Error('expected throw');
    } catch (err) {
      expect(err).toBeInstanceOf(GoalEngineError);
      const goalErr = err as GoalEngineError;
      expect(goalErr.code).toBe('GOAL_ENGINE_VERSION_MISMATCH');
      expect(goalErr.engineVersion).toBe('9.9.9');
      expect(goalErr.pinnedVersion).toBe(PIN);
    }
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['missing engineVersion', {}],
    ['a non-string engineVersion', { engineVersion: 1 }],
    ['an empty engineVersion', { engineVersion: '' }],
  ])('rejects %s as malformed', (_label, value) => {
    expectGoalError(
      () => validateVersionProbe(value, PIN),
      'GOAL_PROTOCOL_INVALID'
    );
  });
});

describe('parseSingleJsonObject', () => {
  it('parses one LF-terminated object', () => {
    expect(parseSingleJsonObject(Buffer.from('{"a":1}\n'), 'x')).toEqual({
      a: 1,
    });
  });

  it('accepts one optional CR before the LF', () => {
    expect(parseSingleJsonObject(Buffer.from('{"a":1}\r\n'), 'x')).toEqual({
      a: 1,
    });
  });

  it('rejects empty input', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.alloc(0), 'x'),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('treats a missing trailing LF as a transport failure', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from('{"a":1}'), 'x'),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });

  it('rejects more than one record', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from('{"a":1}\n{"b":2}\n'), 'x'),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a non-object JSON value', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from('[1,2]\n'), 'x'),
      'GOAL_PROTOCOL_INVALID'
    );
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from('null\n'), 'x'),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects invalid UTF-8', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from([0xff, 0xfe, 0x0a]), 'x'),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects invalid JSON', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from('not json\n'), 'x'),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects bytes over the given max as a transport failure', () => {
    expectGoalError(
      () => parseSingleJsonObject(Buffer.from('{"a":1}\n'), 'x', 4),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });
});

describe('boundedString', () => {
  it('returns undefined for non-string input', () => {
    expect(boundedString(42)).toBeUndefined();
    expect(boundedString(undefined)).toBeUndefined();
  });

  it('returns the value unchanged under the max', () => {
    expect(boundedString('short')).toBe('short');
  });

  it('truncates over the max', () => {
    const long = 'x'.repeat(250);
    expect(boundedString(long)).toBe('x'.repeat(200));
    expect(boundedString(long, 10)).toBe('x'.repeat(10));
  });
});

describe('JsonLinesFramer', () => {
  const LIMITS = { maxRecordBytes: 1_048_576, maxTotalBytes: 4_194_304 };

  it('parses one-byte chunks', () => {
    const framer = new JsonLinesFramer(LIMITS);
    const bytes = Buffer.from('{"a":1}\n');
    const records: unknown[] = [];
    for (const byte of bytes) {
      records.push(...framer.push(Buffer.from([byte])));
    }
    expect(records).toEqual([{ a: 1 }]);
    expect(framer.recordCount).toBe(1);
    expect(framer.bytesConsumed).toBe(bytes.length);
  });

  it('reassembles a multibyte UTF-8 character split across chunks', () => {
    const framer = new JsonLinesFramer(LIMITS);
    const text = '{"e":"\u{1F389}"}\n';
    const bytes = Buffer.from(text, 'utf8');
    const prefixBytes = Buffer.byteLength('{"e":"', 'utf8');
    const splitPoint = prefixBytes + 2; // mid-way through the 4-byte emoji
    const first = framer.push(bytes.subarray(0, splitPoint));
    expect(first).toEqual([]);
    const second = framer.push(bytes.subarray(splitPoint));
    expect(second).toEqual([JSON.parse(text)]);
  });

  it('accepts LF and CRLF records in the same stream', () => {
    const framer = new JsonLinesFramer(LIMITS);
    const records = framer.push(Buffer.from('{"a":1}\n{"b":2}\r\n'));
    expect(records).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('rejects a blank line (bare LF or CRLF) as an empty record', () => {
    expectGoalError(
      () => new JsonLinesFramer(LIMITS).push(Buffer.from('\n')),
      'GOAL_PROTOCOL_INVALID'
    );
    expectGoalError(
      () => new JsonLinesFramer(LIMITS).push(Buffer.from('\r\n')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('treats a lone CR not immediately before LF as record content, not a boundary', () => {
    // No LF appears until the very end, so this is one record; its body
    // ("{"x":1}\r{"y":2}") is not valid JSON.
    expectGoalError(
      () => new JsonLinesFramer(LIMITS).push(Buffer.from('{"x":1}\r{"y":2}\n')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects invalid UTF-8 within a record', () => {
    expectGoalError(
      () => new JsonLinesFramer(LIMITS).push(Buffer.from([0xff, 0xfe, 0x0a])),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects invalid JSON within a record', () => {
    expectGoalError(
      () => new JsonLinesFramer(LIMITS).push(Buffer.from('not json\n')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('finish() rejects a pending fragment missing its final LF', () => {
    const framer = new JsonLinesFramer(LIMITS);
    framer.push(Buffer.from('{"a":1}'));
    expectGoalError(() => framer.finish(), 'GOAL_PROTOCOL_TRANSPORT');
  });

  it('finish() accepts a fully-drained stream', () => {
    const framer = new JsonLinesFramer(LIMITS);
    framer.push(Buffer.from('{"a":1}\n'));
    expect(() => framer.finish()).not.toThrow();
  });

  it('accepts a record exactly at the per-record byte bound', () => {
    // '{"a":1}\n' is 8 bytes.
    const framer = new JsonLinesFramer({
      maxRecordBytes: 8,
      maxTotalBytes: 100,
    });
    expect(framer.push(Buffer.from('{"a":1}\n'))).toEqual([{ a: 1 }]);
  });

  it('rejects a record one byte over the per-record byte bound', () => {
    const framer = new JsonLinesFramer({
      maxRecordBytes: 7,
      maxTotalBytes: 100,
    });
    expectGoalError(
      () => framer.push(Buffer.from('{"a":1}\n')),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });

  it('rejects a pending fragment over the per-record byte bound before its LF arrives', () => {
    const framer = new JsonLinesFramer({
      maxRecordBytes: 4,
      maxTotalBytes: 100,
    });
    expectGoalError(
      () => framer.push(Buffer.from('{"a":1}')),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });

  it('accepts the stream exactly at the total byte bound', () => {
    const framer = new JsonLinesFramer({
      maxRecordBytes: 100,
      maxTotalBytes: 8,
    });
    expect(framer.push(Buffer.from('{"a":1}\n'))).toEqual([{ a: 1 }]);
  });

  it('rejects the stream one byte over the total byte bound', () => {
    const framer = new JsonLinesFramer({
      maxRecordBytes: 100,
      maxTotalBytes: 7,
    });
    expectGoalError(
      () => framer.push(Buffer.from('{"a":1}\n')),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });

  it('rejects further pushes after finish()', () => {
    const framer = new JsonLinesFramer(LIMITS);
    framer.push(Buffer.from('{"a":1}\n'));
    framer.finish();
    expectGoalError(
      () => framer.push(Buffer.from('{"b":2}\n')),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });
});

describe('RunStreamValidator', () => {
  function start(
    payloadOverrides: Record<string, unknown> = {},
    envelopeOverrides: Record<string, unknown> = {}
  ): Record<string, unknown> {
    return {
      schemaVersion: RUN_EVENT_SCHEMA_VERSION,
      runId: 'run-1',
      sequence: 0,
      timestamp: '2026-01-01T00:00:00.000Z',
      type: 'run.start',
      payload: {
        protocolVersion: PROTOCOL_VERSION,
        executor: 'stub',
        stubScenario: 'success',
        simulation: true,
        targetRepositoryHonored: false,
        ...payloadOverrides,
      },
      ...envelopeOverrides,
    };
  }

  function summary(
    seq: number,
    payloadOverrides: Record<string, unknown> = {},
    envelopeOverrides: Record<string, unknown> = {}
  ): Record<string, unknown> {
    return {
      schemaVersion: RUN_EVENT_SCHEMA_VERSION,
      runId: 'run-1',
      sequence: seq,
      timestamp: '2026-01-01T00:00:09.000Z',
      type: 'run.summary',
      payload: {
        status: 'succeeded',
        goalText: 'goal',
        costUsd: 0,
        replans: 0,
        reextractions: 0,
        actions: [],
        reason: 'done',
        ...payloadOverrides,
      },
      ...envelopeOverrides,
    };
  }

  function event(
    seq: number,
    type: string,
    payload: Record<string, unknown> = {},
    envelopeOverrides: Record<string, unknown> = {}
  ): Record<string, unknown> {
    return {
      schemaVersion: RUN_EVENT_SCHEMA_VERSION,
      runId: 'run-1',
      sequence: seq,
      timestamp: `2026-01-01T00:00:0${seq}.000Z`,
      type,
      payload,
      ...envelopeOverrides,
    };
  }

  it('validates a complete valid stream and snapshots progress', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    v.accept(event(1, 'progress.tick', { note: 'ok' }));
    v.accept(summary(2));
    v.finish();
    expect(v.snapshot).toMatchObject({
      runId: 'run-1',
      eventCount: 3,
      nextSequence: 3,
      start: { executor: 'stub', stubScenario: 'success' },
      summary: { status: 'succeeded', goalText: 'goal', reason: 'done' },
    });
    expect(v.snapshot.gateKind).toBeUndefined();
  });

  it('validates a cancelled/gate-required stream and records gateKind', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    v.accept(event(1, 'gate.required', { kind: 'dod' }));
    v.accept(
      summary(2, { status: 'cancelled', terminationReason: 'gate-required' })
    );
    v.finish();
    expect(v.snapshot.gateKind).toBe('dod');
    expect(v.snapshot.summary?.terminationReason).toBe('gate-required');
  });

  it.each([
    {
      label: 'wrong schemaVersion',
      overrides: { schemaVersion: 'yellow-goal/run-event/v2' },
    },
    { label: 'missing schemaVersion', overrides: { schemaVersion: undefined } },
    { label: 'empty type', overrides: { type: '' } },
    { label: 'missing type', overrides: { type: undefined } },
  ])('rejects an envelope with $label', ({ overrides }) => {
    const validator = new RunStreamValidator();
    expectGoalError(
      () => validator.accept(start({}, overrides)),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a runId change mid-stream', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(event(1, 'progress', {}, { runId: 'run-2' })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a duplicate sequence', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(event(0, 'progress')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a skipped sequence', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(event(2, 'progress')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a negative sequence', () => {
    const v = new RunStreamValidator();
    expectGoalError(
      () => v.accept(start({}, { sequence: -1 })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a non-integer sequence', () => {
    const v = new RunStreamValidator();
    expectGoalError(
      () => v.accept(start({}, { sequence: 0.5 })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a stream missing run.start', () => {
    const v = new RunStreamValidator();
    expectGoalError(
      () => v.accept(event(0, 'progress')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a duplicate run.start', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(start({}, { sequence: 1 })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('finish() rejects a stream that never saw run.start', () => {
    const v = new RunStreamValidator();
    expectGoalError(() => v.finish(), 'GOAL_PROTOCOL_INVALID');
  });

  it('finish() rejects a stream missing run.summary', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(() => v.finish(), 'GOAL_PROTOCOL_INVALID');
  });

  it('rejects a duplicate run.summary', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    v.accept(summary(1));
    expectGoalError(() => v.accept(summary(2)), 'GOAL_PROTOCOL_INVALID');
  });

  it('rejects any event after run.summary', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    v.accept(summary(1));
    expectGoalError(
      () => v.accept(event(2, 'progress')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('tolerates an unknown nonterminal event type', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expect(() => v.accept(event(1, 'totally.unknown'))).not.toThrow();
    v.accept(summary(2));
    expect(v.snapshot.eventCount).toBe(3);
  });

  it('rejects an unknown terminal status', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(summary(1, { status: 'awaiting-acceptance' })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each([
    ['non-string', 12345],
    ['unparseable', 'not-a-date'],
    ['missing timezone/offset', '2026-01-01T00:00:00'],
    ['space instead of T', '2026-01-01 00:00:00Z'],
    [
      'impossible day (Feb 30 normalized by Date.parse)',
      '2026-02-30T00:00:00Z',
    ],
    ['Feb 29 in a non-leap year', '2026-02-29T00:00:00Z'],
    ['Feb 29 in a century non-leap year', '2100-02-29T00:00:00Z'],
    ['month 13', '2026-13-01T00:00:00Z'],
    ['month 0', '2026-00-10T00:00:00Z'],
    ['day 0', '2026-01-00T00:00:00Z'],
    ['day 31 in a 30-day month', '2026-04-31T00:00:00Z'],
    ['hour 24', '2026-01-01T24:00:00Z'],
    ['minute 60', '2026-01-01T00:60:00Z'],
    ['second 61', '2026-01-01T00:00:61Z'],
    ['offset hour 24', '2026-01-01T00:00:00+24:00'],
    ['offset minute 60', '2026-01-01T00:00:00+00:60'],
  ])('rejects an invalid timestamp: %s', (_label, timestamp) => {
    const v = new RunStreamValidator();
    expectGoalError(
      () => v.accept(start({}, { timestamp })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each([
    ['UTC with fraction', '2026-01-01T00:00:00.123Z'],
    ['leap day in a leap year', '2024-02-29T23:59:59Z'],
    ['leap day in a 400-year', '2000-02-29T00:00:00Z'],
    ['leap second', '2026-06-30T23:59:60Z'],
    ['negative offset', '2026-01-01T00:00:00-07:00'],
    ['positive offset', '2026-12-31T23:59:59+13:45'],
  ])('accepts a strict RFC 3339 timestamp: %s', (_label, timestamp) => {
    const v = new RunStreamValidator();
    v.accept(start({}, { timestamp }));
    expect(v.snapshot.eventCount).toBe(1);
  });

  it('rejects an array payload', () => {
    const v = new RunStreamValidator();
    expectGoalError(
      () => v.accept(start({}, { payload: [] })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each([
    ['missing goalText', { goalText: undefined }],
    ['non-finite costUsd', { costUsd: Number.POSITIVE_INFINITY }],
    ['negative costUsd', { costUsd: -1 }],
    ['non-integer replans', { replans: 1.5 }],
    ['negative reextractions', { reextractions: -1 }],
    ['non-array actions', { actions: 'nope' }],
    ['non-string reason', { reason: 42 }],
  ])('rejects a malformed summary field: %s', (_label, overrides) => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(summary(1, overrides)),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each([
    ['missing actionId', { actionId: undefined }],
    ['invalid status', { status: 'pending' }],
    ['negative attempts', { attempts: -1 }],
    ['non-finite costUsd', { costUsd: Number.NaN }],
  ])('rejects a malformed summary action: %s', (_label, actionOverrides) => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () =>
        v.accept(
          summary(1, {
            actions: [
              {
                actionId: 'a1',
                status: 'succeeded',
                attempts: 1,
                costUsd: 0,
                ...actionOverrides,
              },
            ],
          })
        ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a cancelled summary without a terminationReason', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(summary(1, { status: 'cancelled' })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a cancelled summary with an invalid terminationReason', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () =>
        v.accept(
          summary(1, { status: 'cancelled', terminationReason: 'bogus' })
        ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a non-cancelled summary that carries a terminationReason', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () =>
        v.accept(
          summary(1, { status: 'succeeded', terminationReason: 'signal' })
        ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each(['dod', 'reconfirm', 'acceptance'])(
    'accepts gate.required kind %s',
    (kind) => {
      const v = new RunStreamValidator();
      v.accept(start());
      expect(() => v.accept(event(1, 'gate.required', { kind }))).not.toThrow();
      expect(v.snapshot.gateKind).toBe(kind);
    }
  );

  it('rejects an invalid gate.required kind', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    expectGoalError(
      () => v.accept(event(1, 'gate.required', { kind: 'other' })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('retains the first observed gate.required kind', () => {
    const v = new RunStreamValidator();
    v.accept(start());
    v.accept(event(1, 'gate.required', { kind: 'dod' }));
    v.accept(event(2, 'gate.required', { kind: 'reconfirm' }));
    expect(v.snapshot.gateKind).toBe('dod');
  });
});

describe('validateTerminalAgreement', () => {
  function stderrOf(code: string, message = 'diagnostic'): Buffer {
    return Buffer.from(`${JSON.stringify({ error: { code, message } })}\n`);
  }

  function succeededSummary(): ValidatedSummary {
    return {
      status: 'succeeded',
      goalText: 'g',
      costUsd: 0,
      replans: 0,
      reextractions: 0,
      actions: [],
      reason: 'done',
    };
  }

  function failedSummary(): ValidatedSummary {
    return {
      status: 'failed',
      goalText: 'g',
      costUsd: 0,
      replans: 0,
      reextractions: 0,
      actions: [],
      reason: 'deterministic stub failure',
    };
  }

  function budgetSummary(): ValidatedSummary {
    return {
      status: 'budget-exhausted',
      goalText: 'g',
      costUsd: 20,
      replans: 0,
      reextractions: 0,
      actions: [],
      reason: 'budget exhausted',
    };
  }

  function cancelledSummary(
    terminationReason: 'signal' | 'timeout' | 'gate-required'
  ): ValidatedSummary {
    return {
      status: 'cancelled',
      goalText: 'g',
      costUsd: 0,
      replans: 0,
      reextractions: 0,
      actions: [],
      reason: 'cancelled',
      terminationReason,
    };
  }

  it('classifies RUN_STDOUT_TRANSPORT_FAILED as transport ahead of any summary', () => {
    for (const summary of [
      succeededSummary(),
      failedSummary(),
      cancelledSummary('signal'),
    ]) {
      expectGoalError(
        () =>
          validateTerminalAgreement({
            exitCode: 1,
            signal: null,
            stderr: stderrOf('RUN_STDOUT_TRANSPORT_FAILED', 'drain timeout'),
            summary,
          }),
        'GOAL_PROTOCOL_TRANSPORT'
      );
    }
  });

  it('rejects exit 0 with a failed summary', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 0,
          signal: null,
          stderr: Buffer.alloc(0),
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects stderr over the consumer stderr bound as transport', () => {
    const oversized = Buffer.concat([
      Buffer.from('{"error":{"code":"RUN_FAILED","message":"'),
      Buffer.alloc(CONSUMER_LIMITS.maxStderrBytes, 0x61),
      Buffer.from('"}}\n'),
    ]);
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: oversized,
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });

  it('succeeded: exit 0, empty stderr, no signal', () => {
    const outcome = validateTerminalAgreement({
      exitCode: 0,
      signal: null,
      stderr: Buffer.alloc(0),
      summary: succeededSummary(),
    });
    expect(outcome).toEqual({ kind: 'succeeded' });
  });

  it('failed: exit 1, RUN_FAILED stderr', () => {
    const outcome = validateTerminalAgreement({
      exitCode: 1,
      signal: null,
      stderr: stderrOf('RUN_FAILED', 'deterministic stub failure'),
      summary: failedSummary(),
    });
    expect(outcome).toMatchObject({
      kind: 'engine-terminal',
      code: 'GOAL_RUN_FAILED',
      engineCode: 'RUN_FAILED',
    });
  });

  it('budget-exhausted: exit 1, RUN_BUDGET_EXHAUSTED stderr', () => {
    const outcome = validateTerminalAgreement({
      exitCode: 1,
      signal: null,
      stderr: stderrOf('RUN_BUDGET_EXHAUSTED', 'budget exhausted'),
      summary: budgetSummary(),
    });
    expect(outcome).toMatchObject({
      kind: 'engine-terminal',
      code: 'GOAL_RUN_BUDGET_EXHAUSTED',
    });
  });

  it('cancelled/signal: exit 1, RUN_CANCELLED stderr', () => {
    const outcome = validateTerminalAgreement({
      exitCode: 1,
      signal: null,
      stderr: stderrOf('RUN_CANCELLED', 'cancelled'),
      summary: cancelledSummary('signal'),
    });
    expect(outcome).toMatchObject({
      kind: 'engine-terminal',
      code: 'GOAL_RUN_CANCELLED',
    });
  });

  it('cancelled/timeout: exit 1, RUN_TIMEOUT stderr', () => {
    const outcome = validateTerminalAgreement({
      exitCode: 1,
      signal: null,
      stderr: stderrOf('RUN_TIMEOUT', 'cancelled'),
      summary: cancelledSummary('timeout'),
    });
    expect(outcome).toMatchObject({
      kind: 'engine-terminal',
      code: 'GOAL_RUN_ENGINE_TIMEOUT',
    });
  });

  it('cancelled/gate-required: exit 1, RUN_GATE_REQUIRED stderr, observed gate', () => {
    const outcome = validateTerminalAgreement({
      exitCode: 1,
      signal: null,
      stderr: stderrOf('RUN_GATE_REQUIRED', 'cancelled'),
      summary: cancelledSummary('gate-required'),
      gateKind: 'dod',
    });
    expect(outcome).toMatchObject({
      kind: 'engine-terminal',
      code: 'GOAL_RUN_GATE_REQUIRED',
    });
  });

  it('rejects a signal exit even with an otherwise-agreeing summary', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: null,
          signal: 'SIGTERM',
          stderr: Buffer.alloc(0),
          summary: succeededSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects succeeded with the wrong exit code', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: Buffer.alloc(0),
          summary: succeededSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects non-empty stderr on success', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 0,
          signal: null,
          stderr: Buffer.from('unexpected\n'),
          summary: succeededSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects empty stderr on failure', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: Buffer.alloc(0),
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects multiline stderr on failure', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: Buffer.concat([
            stderrOf('RUN_FAILED'),
            stderrOf('RUN_FAILED'),
          ]),
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('treats unterminated stderr as a transport failure', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: Buffer.from(
            JSON.stringify({ error: { code: 'RUN_FAILED', message: 'x' } })
          ),
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_TRANSPORT'
    );
  });

  it('rejects whitespace-only stderr on failure', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: Buffer.from('   \n'),
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a stderr code that disagrees with the summary status', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: stderrOf('RUN_BUDGET_EXHAUSTED'),
          summary: failedSummary(),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects gate-required with no observed gate.required kind', () => {
    expectGoalError(
      () =>
        validateTerminalAgreement({
          exitCode: 1,
          signal: null,
          stderr: stderrOf('RUN_GATE_REQUIRED'),
          summary: cancelledSummary('gate-required'),
        }),
      'GOAL_PROTOCOL_INVALID'
    );
  });
});

describe('classifyPreflightFailure', () => {
  it.each([
    [2, 'USAGE_ERROR'],
    [1, 'X_FAILED'],
    [1, 'ODD plain-test-key'],
  ])('keeps credentials out of the message (exit %i)', (exitCode, code) => {
    const err = classifyPreflightFailure({
      exitCode,
      signal: null,
      stdout: Buffer.alloc(0),
      stderr: Buffer.from(
        `${JSON.stringify({ error: { code, message: 'bad plain-test-key here' } })}\n`
      ),
      env: { ANTHROPIC_API_KEY: 'plain-test-key' },
    });
    expect(err.message).toMatch(/bad \[REDACTED\] here$/);
    expect(err.message).not.toContain('plain-test-key');
  });

  function stderrOf(code: string, message = 'diagnostic'): Buffer {
    return Buffer.from(`${JSON.stringify({ error: { code, message } })}\n`);
  }

  it('classifies exit 2 + USAGE_ERROR as a usage error', () => {
    const err = classifyPreflightFailure({
      exitCode: 2,
      signal: null,
      stdout: Buffer.alloc(0),
      stderr: stderrOf('USAGE_ERROR', 'unknown flag --bogus'),
    });
    expect(err.code).toBe('GOAL_ENGINE_USAGE_ERROR');
    expect(err.message).toBe('unknown flag --bogus');
  });

  it('classifies exit 1 + a domain code as a failed engine call', () => {
    const err = classifyPreflightFailure({
      exitCode: 1,
      signal: null,
      stdout: Buffer.alloc(0),
      stderr: stderrOf('VALIDATION_FAILED', 'bad request'),
    });
    expect(err.code).toBe('GOAL_ENGINE_FAILED');
    expect(err.message).toBe('VALIDATION_FAILED: bad request');
  });

  it.each([
    [
      'non-empty stdout',
      {
        exitCode: 1,
        signal: null,
        stdout: Buffer.from('x'),
        stderr: stderrOf('RUN_FAILED'),
      },
    ],
    [
      'a signal exit',
      {
        exitCode: null,
        signal: 'SIGTERM',
        stdout: Buffer.alloc(0),
        stderr: stderrOf('RUN_FAILED'),
      },
    ],
    [
      'exit 2 with a non-USAGE_ERROR code',
      {
        exitCode: 2,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: stderrOf('VALIDATION_FAILED'),
      },
    ],
    [
      'exit 1 with USAGE_ERROR',
      {
        exitCode: 1,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: stderrOf('USAGE_ERROR'),
      },
    ],
    [
      'an unexpected exit code',
      {
        exitCode: 3,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: stderrOf('RUN_FAILED'),
      },
    ],
    [
      'stderr missing an error object',
      {
        exitCode: 1,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: Buffer.from('{}\n'),
      },
    ],
    [
      'stderr with non-string code/message',
      {
        exitCode: 1,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: Buffer.from('{"error":{"code":1,"message":2}}\n'),
      },
    ],
    [
      'empty stderr',
      {
        exitCode: 1,
        signal: null,
        stdout: Buffer.alloc(0),
        stderr: Buffer.alloc(0),
      },
    ],
  ])('classifies %s as protocol-invalid', (_label, input) => {
    const err = classifyPreflightFailure(
      input as {
        exitCode: number | null;
        signal: string | null;
        stdout: Buffer;
        stderr: Buffer;
      }
    );
    expect(err.code).toBe('GOAL_PROTOCOL_INVALID');
  });
});

describe('GoalEngineError diagnostics extras (errors.ts additive)', () => {
  it('omits overlong diagnostics without exposing a partial value', () => {
    const atLimit = 'z'.repeat(200);
    const long = atLimit + 'z';
    const err = new GoalEngineError('GOAL_PROTOCOL_INVALID', 'x', {
      runId: long,
      terminalStatus: long,
      terminationReason: long,
      gateKind: long,
    });
    expect(err.runId).toBeUndefined();
    expect(err.terminalStatus).toBeUndefined();
    expect(err.terminationReason).toBeUndefined();
    expect(err.gateKind).toBeUndefined();
    const kept = new GoalEngineError('GOAL_PROTOCOL_INVALID', 'x', {
      runId: atLimit,
    });
    expect(kept.runId).toBe(atLimit);
  });

  it('drops an out-of-range eventCount instead of throwing', () => {
    expect(
      new GoalEngineError('GOAL_PROTOCOL_INVALID', 'x', { eventCount: -1 })
        .eventCount
    ).toBeUndefined();
    expect(
      new GoalEngineError('GOAL_PROTOCOL_INVALID', 'x', { eventCount: 1.5 })
        .eventCount
    ).toBeUndefined();
    expect(
      new GoalEngineError('GOAL_PROTOCOL_INVALID', 'x', { eventCount: 3 })
        .eventCount
    ).toBe(3);
  });

  it('serializes only defined optional diagnostics in toJson()', () => {
    const err = new GoalEngineError('GOAL_RUN_CANCELLED', 'x', {
      runId: 'run-1',
      localCause: 'caller-cancelled',
    });
    const json = err.toJson();
    expect(json.runId).toBe('run-1');
    expect(json.localCause).toBe('caller-cancelled');
    expect(Reflect.has(json, 'gateKind')).toBe(false);
    expect(Reflect.has(json, 'eventCount')).toBe(false);
  });

  it.each<[GoalErrorCode, boolean]>([
    ['GOAL_PROTOCOL_INCOMPATIBLE', false],
    ['GOAL_PROTOCOL_INVALID', false],
    ['GOAL_PROTOCOL_TRANSPORT', true],
    ['GOAL_RUN_FAILED', false],
    ['GOAL_RUN_BUDGET_EXHAUSTED', false],
    ['GOAL_RUN_GATE_REQUIRED', false],
    ['GOAL_RUN_ENGINE_TIMEOUT', false],
    ['GOAL_RUN_CANCELLED', false],
    ['GOAL_RUN_DEADLINE_EXCEEDED', true],
  ])('%s sets retryable=%s', (code, expectedRetryable) => {
    const err = new GoalEngineError(code, 'x');
    expect(err.retryable).toBe(expectedRetryable);
    expect(typeof err.recoveryAction).toBe('string');
    expect(err.recoveryAction.length).toBeGreaterThan(0);
  });
});

describe('real-run stream validation', () => {
  const approvalId = '11111111-1111-4111-8111-111111111111';

  function envelope(
    sequence: number,
    type: string,
    payload: Record<string, unknown>
  ): Record<string, unknown> {
    return {
      schemaVersion: RUN_EVENT_SCHEMA_VERSION,
      runId: 'run-real',
      sequence,
      timestamp: `2026-01-01T00:00:0${sequence}.000Z`,
      type,
      payload,
    };
  }

  function start(
    overrides: Record<string, unknown> = {}
  ): Record<string, unknown> {
    return envelope(0, 'run.start', {
      protocolVersion: PROTOCOL_VERSION,
      executor: 'agx-claude-code',
      simulation: false,
      targetRepositoryHonored: false,
      approvalId,
      ...overrides,
    });
  }

  function spend(
    sequence: number,
    exitClass = 'success',
    costUsd: number | null = 0.25
  ): Record<string, unknown> {
    return envelope(sequence, 'run.spend', {
      approvalId,
      costUsd,
      turns: 2,
      durationMs: 10,
      exitClass,
    });
  }

  function summary(
    sequence: number,
    outcome: string,
    extra: Record<string, unknown> = {}
  ): Record<string, unknown> {
    return envelope(sequence, 'run.summary', {
      outcome,
      approvalId,
      targetRepositoryHonored: false,
      ...extra,
    });
  }

  function acceptAll(records: Record<string, unknown>[]): RealRunStreamValidator {
    const validator = new RealRunStreamValidator();
    for (const record of records) validator.accept(record);
    validator.finish();
    return validator;
  }

  function stderrFor(code: string): Buffer {
    return Buffer.from(
      `${JSON.stringify({
        error: { code, message: code, approvalId },
      })}\n`
    );
  }

  it('rejects a real-run start that lacks approvalId', () => {
    const validator = new RealRunStreamValidator();
    const payload = {
      protocolVersion: PROTOCOL_VERSION,
      executor: 'agx-claude-code',
      simulation: false,
      targetRepositoryHonored: false,
    };
    expectGoalError(
      () => validator.accept(envelope(0, 'run.start', payload)),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects simulation true', () => {
    const validator = new RealRunStreamValidator();
    expectGoalError(
      () => validator.accept(start({ simulation: true })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects targetRepositoryHonored true', () => {
    const validator = new RealRunStreamValidator();
    expectGoalError(
      () => validator.accept(start({ targetRepositoryHonored: true })),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('accepts a pre-spawn failure with no spend and no bundle path', () => {
    const validator = acceptAll([
      start(),
      summary(1, 'worker-failed', {
        reason: 'wall-clock',
        evidence: { stage: 'before-spawn' },
      }),
    ]);
    expect(validator.snapshot.spend).toBeUndefined();
    expect(validator.snapshot.summary?.bundleDir).toBeUndefined();
    expect(validator.snapshot.summary?.outcome).toBe('worker-failed');
    expect(() =>
      validateRealRunTerminalAgreement({
        exitCode: 1,
        signal: null,
        stderr: stderrFor('RUN_WORKER_FAILED'),
        summary: validator.snapshot.summary!,
      })
    ).not.toThrow();
  });

  it('accepts worker-failed spend after spawn and rejects a bundle path on it', () => {
    const spawned = acceptAll([
      start(),
      spend(1),
      summary(2, 'worker-failed', {
        reason: 'error-result',
        evidence: { stage: 'worker' },
      }),
    ]);
    expect(spawned.snapshot.spend?.costUsd).toBe(0.25);
    expect(spawned.snapshot.summary?.bundleDir).toBeUndefined();
    const rejected = new RealRunStreamValidator();
    rejected.accept(start());
    rejected.accept(spend(1));
    expectGoalError(
      () =>
        rejected.accept(
          summary(2, 'worker-failed', {
            reason: 'error-result',
            evidence: {},
            bundleDir: '/tmp/bundle',
          })
        ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('accepts a failed spend only with a worker failure', () => {
    const failure = summary(2, 'worker-failed', {
      reason: 'timeout',
      evidence: {},
    });
    const run = acceptAll([start(), spend(1, 'timeout'), failure]);
    expect(run.snapshot.spend?.exitClass).toBe('timeout');
    expectGoalError(
      () => acceptAll([start(), spend(1, 'unknown'), failure]),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('distinguishes zero cost from an unmetered v2 worker', () => {
    const result = summary(2, 'verified', { bundleDir: '/evidence/bundle' });
    const free = acceptAll([start(), spend(1, 'success', 0), result]);
    expect(free.snapshot.spend?.costUsd).toBe(0);
    const failed = acceptAll([
      start(),
      spend(1, 'cost-unmetered', null),
      summary(2, 'worker-failed', {
        reason: 'cost-unmetered',
        evidence: {},
      }),
    ]);
    expect(failed.snapshot.spend?.costUsd).toBeNull();
    expectGoalError(
      () => acceptAll([start(), spend(1, 'success', null), result]),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it.each(['verified', 'verification-rejected'])(
    'requires a successful worker spend for %s',
    (outcome) => {
      const result = summary(2, outcome, {
        bundleDir: '/evidence/bundle',
        reasons: ['mismatch'],
      });
      const validator = new RealRunStreamValidator();
      validator.accept(start());
      validator.accept(spend(1, 'timeout'));
      expectGoalError(
        () => validator.accept(result),
        'GOAL_PROTOCOL_INVALID'
      );
    }
  );

  it('requires one spend and a bundle path for verified and verification-rejected', () => {
    const verified = acceptAll([
      start(),
      spend(1),
      summary(2, 'verified', { bundleDir: '/evidence/bundle' }),
    ]);
    expect(verified.snapshot.summary?.bundleDir).toBe('/evidence/bundle');
    expect(verified.snapshot.spend).toBeDefined();
    expect(() =>
      validateRealRunTerminalAgreement({
        exitCode: 0,
        signal: null,
        stderr: Buffer.alloc(0),
        summary: verified.snapshot.summary!,
      })
    ).not.toThrow();

    const rejected = acceptAll([
      start(),
      spend(1),
      summary(2, 'verification-rejected', {
        bundleDir: '/evidence/bundle',
        reasons: ['mismatch'],
      }),
    ]);
    expect(rejected.snapshot.summary?.bundleDir).toBe('/evidence/bundle');
    expect(() =>
      validateRealRunTerminalAgreement({
        exitCode: 1,
        signal: null,
        stderr: stderrFor('RUN_VERIFICATION_REJECTED'),
        summary: rejected.snapshot.summary!,
      })
    ).not.toThrow();

    const missingSpend = new RealRunStreamValidator();
    missingSpend.accept(start());
    expectGoalError(
      () =>
        missingSpend.accept(
          summary(1, 'verified', { bundleDir: '/evidence/bundle' })
        ),
      'GOAL_PROTOCOL_INVALID'
    );

    const missingBundle = new RealRunStreamValidator();
    missingBundle.accept(start());
    missingBundle.accept(spend(1));
    expectGoalError(
      () => missingBundle.accept(summary(2, 'verified')),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('rejects a second spend and a spend before run.start', () => {
    const twice = new RealRunStreamValidator();
    twice.accept(start());
    twice.accept(spend(1));
    expectGoalError(() => twice.accept(spend(2)), 'GOAL_PROTOCOL_INVALID');
    const early = new RealRunStreamValidator();
    expectGoalError(() => early.accept(spend(0)), 'GOAL_PROTOCOL_INVALID');
  });

  it.each(['v2', 'v3'] as const)(
    'requires positive evidence for a zero-event %s refusal',
    (protocol) => {
      for (const code of [
        'RUN_WORKER_FAILED',
        'RUN_VERIFICATION_REJECTED',
        'RUN_WORKER_FAILED\u2800',
        'USAGE_ERROR',
        'RUN_STDOUT_TRANSPORT_FAILED',
        'EVIDENCE_WRITE_FAILED',
        'APPROVAL_DECLINED',
        'UNEXPECTED_ERROR',
        'UNRECOGNIZED_CODE',
      ]) {
        expectGoalError(
          () => validateRealRunRefusal(stderrFor(code), protocol),
          'GOAL_PROTOCOL_INVALID'
        );
      }
      expect(RUN_REFUSAL_CODES).toHaveLength(17);
      for (const code of RUN_REFUSAL_CODES) {
        expect(validateRealRunRefusal(stderrFor(code), protocol).code).toBe(code);
      }
    }
  );

  it('ignores an empty v2 refusal ID but still rejects non-string IDs', () => {
    const error = { code: 'APPROVAL_CONSUMED', message: 'already used' };
    const stderr = (id: unknown) =>
      Buffer.from(
        JSON.stringify({ error: { ...error, approvalId: id } }) + '\n'
      );
    expect(validateRealRunRefusal(stderr(''), 'v2')).toStrictEqual(error);
    for (const protocol of ['v2', 'v3'] as const) {
      expectGoalError(
        () => validateRealRunRefusal(stderr(null), protocol),
        'GOAL_PROTOCOL_INVALID'
      );
    }
  });

  it('accepts a refusal with approvalId only when the error carries one', () => {
    const unread = validateRealRunRefusal(
      Buffer.from(
        `${JSON.stringify({
          error: {
            code: 'APPROVAL_MISSING',
            message: 'approval file is missing',
          },
        })}\n`
      ),
      'v2'
    );
    expect(unread.approvalId).toBeUndefined();
    expect(unread.code).toBe('APPROVAL_MISSING');
    const read = validateRealRunRefusal(
      Buffer.from(
        `${JSON.stringify({
          error: {
            code: 'APPROVAL_CONSUMED',
            message: 'approval was already consumed',
            approvalId,
          },
        })}\n`
      ),
      'v2'
    );
    expect(read.approvalId).toBe(approvalId);
    expectGoalError(
      () =>
        validateRealRunRefusal(
          Buffer.from(
            `${JSON.stringify({
              error: {
                code: 'APPROVAL_CONSUMED',
                message: 'approval was already consumed',
                approvalId: '',
              },
            })}\n`
          ),
          'v3'
        ),
      'GOAL_PROTOCOL_INVALID'
    );
    expectGoalError(
      () =>
        validateRealRunRefusal(
          Buffer.from(
            `${JSON.stringify({
              error: {
                code: 'APPROVAL_MISSING',
                message: 'approval file is missing',
                bundleDir: '/evidence/bundle',
              },
            })}\n`
          ),
          'v2'
        ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('does not reject a stub stream whose simulation flag is true', () => {
    const stubStart = {
      schemaVersion: RUN_EVENT_SCHEMA_VERSION,
      runId: 'run-stub',
      sequence: 0,
      timestamp: '2026-01-01T00:00:00.000Z',
      type: 'run.start',
      payload: {
        protocolVersion: PROTOCOL_VERSION,
        executor: 'stub',
        stubScenario: 'success',
        simulation: true,
        targetRepositoryHonored: false,
      },
    };
    const stubSummary = {
      schemaVersion: RUN_EVENT_SCHEMA_VERSION,
      runId: 'run-stub',
      sequence: 1,
      timestamp: '2026-01-01T00:00:01.000Z',
      type: 'run.summary',
      payload: {
        status: 'succeeded',
        goalText: 'goal',
        costUsd: 0,
        replans: 0,
        reextractions: 0,
        actions: [],
        reason: 'done',
      },
    };
    const stub = new RunStreamValidator();
    stub.accept(stubStart);
    stub.accept(stubSummary);
    stub.finish();
    expect(stub.snapshot.start).toMatchObject({
      simulation: true,
      executor: 'stub',
      protocolVersion: 'yellow-goal/provider-protocol/v2',
    });
    const real = new RealRunStreamValidator();
    expectGoalError(() => real.accept(stubStart), 'GOAL_PROTOCOL_INVALID');
  });
});
