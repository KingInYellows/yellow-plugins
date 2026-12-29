/**
 * End-to-end `runStub` lifecycle coverage: version -> capabilities -> run,
 * against the portable fake provider engine (never a real engine). The
 * fixture is executed directly (GOAL_GEN_BIN points at its file, same as a
 * real installed `goal-gen`) so its async waits (delays, await-cancel,
 * mid-stream holds) never race Node's own entry-module resolution the way
 * the `--import`-with-no-entry-file preload mode would for anything beyond
 * a synchronous handler. FAKE_PROVIDER_* knobs still travel through the
 * test-only `childEnvOverride` seam; production code never sets it.
 */
import { ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoalEngineError } from '../src/errors.js';
import { PINNED_ENGINE_VERSION } from '../src/pin.js';
import { RealRunStreamValidator } from '../src/provider-protocol.js';
import {
  realRunConsumerDeadlineMs,
  runReal,
  runStub,
  type ProtocolRuntimeDeps,
  type RunRealInput,
  type RunStubInput,
} from '../src/runtime.js';

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const fixturePath = path.join(
  packageRoot,
  'tests',
  'fixtures',
  'fake-provider-engine.mjs'
);

let scratchBase: string;
let captureFile: string;
let readyFile: string;

beforeEach(() => {
  scratchBase = fs.mkdtempSync(
    path.join(os.tmpdir(), 'yellow-goal-runtime-protocol-')
  );
  captureFile = path.join(scratchBase, 'capture.jsonl');
  readyFile = path.join(scratchBase, 'ready.txt');
});

afterEach(() => {
  fs.rmSync(scratchBase, { recursive: true, force: true });
});

function makeDeps(extraEnv: Record<string, string> = {}): ProtocolRuntimeDeps {
  return {
    env: {
      ...process.env,
      GOAL_GEN_BIN: fixturePath,
      GOAL_GEN_SCRATCH: path.join(scratchBase, 'op'),
    },
    childEnvOverride: {
      FAKE_PROVIDER_CAPTURE: captureFile,
      FAKE_PROVIDER_READY: readyFile,
      ...extraEnv,
    },
  };
}

interface CapturedInvocation {
  readonly argv: readonly string[];
  readonly env: Record<string, string>;
}

/** Lines the fixture has finished writing. A poll can read the file while an
 *  append is still in flight, so the unterminated tail is not a line yet. */
function completeLines(file: string): string[] {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.pop();
  return lines.filter((line) => line.length > 0);
}

function readCapture(): CapturedInvocation[] {
  return completeLines(captureFile).map(
    (line) => JSON.parse(line) as CapturedInvocation
  );
}

function verbsInvoked(): string[] {
  return readCapture().map((entry) => entry.argv[0] as string);
}

function verbsReady(): string[] {
  return completeLines(readyFile);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until `verb` was captured and the fixture has marked ready after
 *  installing its SIGTERM listener (or choosing default disposition). */
async function waitUntilInvoked(verb: string, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (verbsInvoked().includes(verb) && verbsReady().includes(verb)) {
      return;
    }
    await sleep(5);
  }
  throw new Error(`timed out waiting for "${verb}" to be ready`);
}

function baseInput(overrides: Partial<RunStubInput> = {}): RunStubInput {
  return { request: 'req.json', scenario: 'success', yes: true, ...overrides };
}

async function expectGoalError(
  promise: Promise<unknown>,
  code: string
): Promise<GoalEngineError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(GoalEngineError);
    expect((err as GoalEngineError).code).toBe(code);
    return err as GoalEngineError;
  }
  throw new Error(`expected promise to reject with ${code}`);
}

describe('runStub — happy paths', () => {
  it('runs the success scenario end to end', async () => {
    const result = await runStub(makeDeps(), baseInput());
    expect(result.engineVersion).toBe(PINNED_ENGINE_VERSION);
    expect(result.protocolVersion).toBe('yellow-goal/provider-protocol/v2');
    expect(typeof result.runId).toBe('string');
    expect(result.eventCount).toBe(2);
    expect(result.summary).toMatchObject({ status: 'succeeded' });
    expect(verbsInvoked()).toEqual(['version', 'capabilities', 'run']);
  });

  it('accepts additive unknown capabilities fields/entries', async () => {
    const result = await runStub(
      makeDeps({ FAKE_PROVIDER_CAPABILITIES_MODE: 'defect:unknown-additive' }),
      baseInput()
    );
    expect(result.summary.status).toBe('succeeded');
  });

  it.each([
    ['failed', 'GOAL_RUN_FAILED'],
    ['budget-exhausted', 'GOAL_RUN_BUDGET_EXHAUSTED'],
  ] as const)('maps the %s scenario to %s', async (scenario, code) => {
    const err = await expectGoalError(
      runStub(makeDeps(), baseInput({ scenario })),
      code
    );
    expect(err.terminalStatus).toBe(scenario);
    expect(err.runId).toBeDefined();
  });

  it('maps a gate-required terminal to GOAL_RUN_GATE_REQUIRED with the gate kind', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps({
          FAKE_PROVIDER_RUN_MODE: 'gate-required',
          FAKE_PROVIDER_GATE_KIND: 'reconfirm',
        }),
        baseInput()
      ),
      'GOAL_RUN_GATE_REQUIRED'
    );
    expect(err.gateKind).toBe('reconfirm');
  });

  it('drives the await-cancel scenario to RUN_TIMEOUT when no signal arrives', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps(),
        baseInput({ scenario: 'await-cancel', timeoutMs: 50 })
      ),
      'GOAL_RUN_ENGINE_TIMEOUT'
    );
    expect(err.terminationReason).toBe('timeout');
  });

  it('captures the exact fixed argv per scenario, including leading-dash and space paths', async () => {
    await runStub(
      makeDeps(),
      baseInput({
        request: '-weird --path with spaces',
        scenario: 'success',
        timeoutMs: 1234,
        yes: true,
      })
    );
    const runInvocation = readCapture().find(
      (entry) => entry.argv[0] === 'run'
    );
    expect(runInvocation?.argv).toEqual([
      'run',
      '--executor',
      'stub',
      '--protocol',
      'v2',
      '--stub-scenario',
      'success',
      '--timeout-ms',
      '1234',
      '--yes',
      '--',
      '-weird --path with spaces',
    ]);
    expect(
      readCapture().find((entry) => entry.argv[0] === 'version')?.argv
    ).toEqual(['version', '--json']);
    expect(
      readCapture().find((entry) => entry.argv[0] === 'capabilities')?.argv
    ).toEqual(['capabilities', '--json', '--protocol', 'v2']);
  });

  it('sanitizes the child environment (stdin is ignored by the transport)', async () => {
    await runStub(makeDeps({}), baseInput());
    const invocations = readCapture();
    expect(invocations.length).toBeGreaterThan(0);
    for (const invocation of invocations) {
      for (const credentialKey of [
        'ANTHROPIC_API_KEY',
        'CLAUDE_CODE_OAUTH_TOKEN',
        'OPENAI_API_KEY',
        'CODEX_API_KEY',
        'GH_TOKEN',
        'GITHUB_TOKEN',
        'NPM_TOKEN',
        'NODE_AUTH_TOKEN',
      ]) {
        expect(invocation.env[credentialKey]).toBeUndefined();
      }
      expect(invocation.env['HOME']).toContain(
        path.join(scratchBase, 'op', 'home')
      );
    }
  });
});

describe('runStub — handshake rejection', () => {
  it.each(['version', 'capabilities', 'run'])(
    'redacts a credential reported by the stub %s step',
    async (verb) => {
      // Only the test override can put a credential in the stub's environment.
      const err = await expectGoalError(
        runStub(
          makeDeps({
            FAKE_PROVIDER_LEAK_VERB: verb,
            ANTHROPIC_API_KEY: 'plain-test-key',
          }),
          baseInput()
        ),
        'GOAL_ENGINE_FAILED'
      );
      expect(err.message).toBe('INTERNAL: rejected [REDACTED]');
      expect(err.recoveryAction).not.toContain('spend ledger');
    }
  );

  it('rejects a version mismatch without ever spawning capabilities/run', async () => {
    await expectGoalError(
      runStub(makeDeps({ FAKE_PROVIDER_VERSION: '9.9.9' }), baseInput()),
      'GOAL_ENGINE_VERSION_MISMATCH'
    );
    expect(verbsInvoked()).toEqual(['version']);
  });

  it('rejects malformed version JSON as GOAL_PROTOCOL_INVALID', async () => {
    await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_VERSION_MODE: 'malformed' }),
        baseInput()
      ),
      'GOAL_PROTOCOL_INVALID'
    );
    expect(verbsInvoked()).toEqual(['version']);
  });

  it('maps a version usage-error preflight to GOAL_ENGINE_USAGE_ERROR', async () => {
    await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_VERSION_MODE: 'usage-error' }),
        baseInput()
      ),
      'GOAL_ENGINE_USAGE_ERROR'
    );
  });

  it('maps a version engine-error preflight to GOAL_ENGINE_FAILED', async () => {
    await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_VERSION_MODE: 'engine-error' }),
        baseInput()
      ),
      'GOAL_ENGINE_FAILED'
    );
  });

  it.each([
    'schemaVersion',
    'protocolVersion',
    'requestSchemaVersion',
    'runEventSchemaVersion',
    'operations-missing',
    'capabilities-missing',
    'scenarios-missing',
    'limits-maxEventBytes',
    'limits-maxQueuedBytes',
    'limits-writerFinalizationTimeoutMs',
  ])(
    'rejects a %s capabilities defect as GOAL_PROTOCOL_INCOMPATIBLE with no run spawn',
    async (field) => {
      await expectGoalError(
        runStub(
          makeDeps({ FAKE_PROVIDER_CAPABILITIES_MODE: `defect:${field}` }),
          baseInput()
        ),
        'GOAL_PROTOCOL_INCOMPATIBLE'
      );
      expect(verbsInvoked()).toEqual(['version', 'capabilities']);
    }
  );

  it.each(['duplicate-operations', 'empty-entry'])(
    'rejects a %s capabilities defect as GOAL_PROTOCOL_INVALID with no run spawn',
    async (field) => {
      await expectGoalError(
        runStub(
          makeDeps({ FAKE_PROVIDER_CAPABILITIES_MODE: `defect:${field}` }),
          baseInput()
        ),
        'GOAL_PROTOCOL_INVALID'
      );
      expect(verbsInvoked()).toEqual(['version', 'capabilities']);
    }
  );

  it('rejects an engineVersion identity disagreement between capabilities and version', async () => {
    await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_CAPABILITIES_MODE: 'defect:engineVersion' }),
        baseInput()
      ),
      'GOAL_PROTOCOL_INCOMPATIBLE'
    );
    expect(verbsInvoked()).toEqual(['version', 'capabilities']);
  });
});

describe('runStub — framing and terminal agreement', () => {
  const invalidModes = [
    'wrong-schema-version',
    'missing-start',
    'duplicate-start',
    'event-after-summary',
    'duplicate-summary',
    'sequence-gap',
    'sequence-duplicate',
    'runid-change',
    'unterminated',
    'blank-line',
    'stderr-mismatch',
    'stderr-multiline',
    'stderr-empty-on-failure',
    'exit-code-mismatch',
    'premature-exit',
    'oversized-record',
  ] as const;

  it.each(invalidModes)(
    'rejects the %s run stream as a protocol failure',
    async (mode) => {
      const extraEnv: Record<string, string> = { FAKE_PROVIDER_RUN_MODE: mode };
      if (mode === 'oversized-record')
        extraEnv.FAKE_PROVIDER_PAD_BYTES = '2000000';
      try {
        await runStub(makeDeps(extraEnv), baseInput());
        throw new Error(`expected ${mode} to reject`);
      } catch (err) {
        expect(err).toBeInstanceOf(GoalEngineError);
        expect((err as GoalEngineError).code).toMatch(
          /^GOAL_PROTOCOL_(INVALID|TRANSPORT)$/
        );
      }
    }
  );

  it('accepts CRLF-terminated records as valid framing', async () => {
    const result = await runStub(
      makeDeps({ FAKE_PROVIDER_RUN_MODE: 'crlf' }),
      baseInput()
    );
    expect(result.summary.status).toBe('succeeded');
  });

  it('rejects a malformed JSON record mid-stream as GOAL_PROTOCOL_INVALID', async () => {
    await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_RUN_MODE: 'malformed-json' }),
        baseInput()
      ),
      'GOAL_PROTOCOL_INVALID'
    );
  });

  it('splits the stream across small chunks and still validates it', async () => {
    const result = await runStub(
      makeDeps({ FAKE_PROVIDER_CHUNK_BYTES: '1' }),
      baseInput()
    );
    expect(result.summary.status).toBe('succeeded');
  });

  it('treats an empty run stdout with a structured preflight error as the existing engine-failure path', async () => {
    await expectGoalError(
      runStub(
        makeDeps({
          FAKE_PROVIDER_RUN_MODE: 'no-output',
          FAKE_PROVIDER_EXIT_CODE: '1',
          FAKE_PROVIDER_PREFLIGHT_STDERR: JSON.stringify({
            error: { code: 'VALIDATION_FAILED', message: 'bad request' },
          }),
        }),
        baseInput()
      ),
      'GOAL_ENGINE_FAILED'
    );
  });
});

describe('runStub — cancellation and deadlines', () => {
  it('rejects an already-aborted signal without spawning anything', async () => {
    const controller = new AbortController();
    controller.abort();
    await expectGoalError(
      runStub(makeDeps(), baseInput({ signal: controller.signal })),
      'GOAL_RUN_CANCELLED'
    );
    expect(verbsInvoked()).toEqual([]);
  });

  it('rejects an already-elapsed deadline without spawning anything', async () => {
    await expectGoalError(
      runStub(makeDeps(), baseInput({ deadlineMs: -1000 })),
      'GOAL_RUN_DEADLINE_EXCEEDED'
    );
    expect(verbsInvoked()).toEqual([]);
  });

  it('cancels during the version probe and spawns nothing further', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({ FAKE_PROVIDER_VERSION_DELAY_MS: '5000' }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('version');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
    expect(verbsInvoked()).toEqual(['version']);
  });

  it('cancels during the capabilities probe and never spawns run', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({ FAKE_PROVIDER_CAPABILITIES_DELAY_MS: '5000' }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('capabilities');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
    expect(verbsInvoked()).toEqual(['version', 'capabilities']);
  });

  it('cancels between phases without ever spawning run', async () => {
    // Aborting immediately lands either before phase 1 or in the gap
    // between phases 1 and 2 (both fast with no configured delay); either
    // way `run` must never be spawned.
    const controller = new AbortController();
    const promise = runStub(
      makeDeps(),
      baseInput({ signal: controller.signal })
    );
    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(GoalEngineError);
    expect(verbsInvoked()).not.toContain('run');
  });

  it('reports a deadline exceeded during the run phase as the local cause', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps(),
        baseInput({
          scenario: 'await-cancel',
          timeoutMs: 60_000,
          deadlineMs: 3000,
        })
      ),
      'GOAL_RUN_DEADLINE_EXCEEDED'
    );
    expect(err.localCause).toBe('deadline');
  });

  it('cancels the await-cancel run via a forwarded caller signal', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps(),
      baseInput({
        scenario: 'await-cancel',
        timeoutMs: 60_000,
        signal: controller.signal,
      })
    );
    await waitUntilInvoked('run');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
  });

  it('treats an incomplete stream interrupted by cancellation as transport, not invalid', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({
        FAKE_PROVIDER_RUN_MODE: 'interrupted-before-summary',
        FAKE_PROVIDER_RUN_DELAY_MS: '5000',
      }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('run');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_PROTOCOL_TRANSPORT');
    expect(err.cause).toBeInstanceOf(GoalEngineError);
    expect(err.localCause).toBe('caller-cancelled');
    expect(err.toJson()).not.toHaveProperty('cause');
  });

  it('lets a local cause win over an already-valid success observed before close', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({ FAKE_PROVIDER_RUN_DELAY_MS: '5000' }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('run');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
  });

  it('maps an ignored SIGTERM escalated to SIGKILL as GOAL_PROTOCOL_TRANSPORT', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({
        FAKE_PROVIDER_RUN_MODE: 'interrupted-before-summary',
        FAKE_PROVIDER_RUN_DELAY_MS: '20000',
        FAKE_PROVIDER_IGNORE_SIGTERM: '1',
      }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('run');
    controller.abort();
    await expectGoalError(promise, 'GOAL_PROTOCOL_TRANSPORT');
  }, 10_000);
});

describe('runStub — argument validation before any spawn', () => {
  it('rejects an unknown scenario before spawning', async () => {
    await expectGoalError(
      runStub(
        makeDeps(),
        baseInput({
          scenario:
            'not-a-real-scenario' as unknown as RunStubInput['scenario'],
        })
      ),
      'GOAL_INVALID_INPUT'
    );
    expect(verbsInvoked()).toEqual([]);
  });

  it('rejects await-cancel without --timeout-ms before spawning', async () => {
    await expectGoalError(
      runStub(makeDeps(), baseInput({ scenario: 'await-cancel' })),
      'GOAL_INVALID_INPUT'
    );
    expect(verbsInvoked()).toEqual([]);
  });

  it.each([0, -1, 1.5, 3_600_001, Number.MAX_SAFE_INTEGER])(
    'rejects an out-of-range timeout-ms value %s before spawning',
    async (timeoutMs) => {
      await expectGoalError(
        runStub(makeDeps(), baseInput({ timeoutMs })),
        'GOAL_INVALID_INPUT'
      );
      expect(verbsInvoked()).toEqual([]);
    }
  );
});

describe('runStub probe outcome hardening (review dispositions)', () => {
  it.each(['valid-then-exit-1', 'valid-with-stderr'])(
    'rejects a version probe whose stdout contradicts its exit/stderr (%s) and never runs',
    async (mode) => {
      await expectGoalError(
        runStub(makeDeps({ FAKE_PROVIDER_VERSION_MODE: mode }), baseInput()),
        'GOAL_PROTOCOL_INVALID'
      );
      expect(verbsInvoked()).toEqual(['version']);
    }
  );

  it('maps an expected SIGTERM close of a default-disposition probe to the local cause', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({
        FAKE_PROVIDER_DEFAULT_SIGNAL: '1',
        FAKE_PROVIDER_VERSION_DELAY_MS: '20000',
      }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('version');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
    expect(verbsInvoked()).toEqual(['version']);
  });

  it('maps a deadline that kills a default-disposition capabilities probe to GOAL_RUN_DEADLINE_EXCEEDED', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps({
          FAKE_PROVIDER_DEFAULT_SIGNAL: '1',
          FAKE_PROVIDER_CAPABILITIES_DELAY_MS: '20000',
        }),
        baseInput({ deadlineMs: 1500 })
      ),
      'GOAL_RUN_DEADLINE_EXCEEDED'
    );
    expect(err.localCause).toBe('deadline');
    expect(verbsInvoked()).toEqual(['version', 'capabilities']);
  });

  it('classifies RUN_STDOUT_TRANSPORT_FAILED with no events as transport', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps({
          FAKE_PROVIDER_RUN_MODE: 'no-output',
          FAKE_PROVIDER_EXIT_CODE: '1',
          FAKE_PROVIDER_PREFLIGHT_STDERR: JSON.stringify({
            error: { code: 'RUN_STDOUT_TRANSPORT_FAILED', message: 'drain' },
          }),
        }),
        baseInput()
      ),
      'GOAL_PROTOCOL_TRANSPORT'
    );
    expect(err.retryable).toBe(true);
  });
});

describe('runStub scenario binding and pre-admission cancellation', () => {
  it('rejects a peer that reports a different scenario than requested', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_REPORT_SCENARIO: 'success' }),
        baseInput({ scenario: 'failed' })
      ),
      'GOAL_PROTOCOL_INVALID'
    );
    expect(err.message).toContain('instead of failed');
  });

  it('maps a SIGTERM that lands before run.start on a default-disposition engine to the local cause', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({
        FAKE_PROVIDER_DEFAULT_SIGNAL: '1',
        FAKE_PROVIDER_RUN_START_DELAY_MS: '20000',
      }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('run');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
    expect(err.runId).toBeUndefined();
  });
});

describe('runStub zero-spend invariant and cooperative pre-admission closes', () => {
  it('rejects a stub success that reports a nonzero cost', async () => {
    const err = await expectGoalError(
      runStub(makeDeps({ FAKE_PROVIDER_COST_USD: '0.25' }), baseInput()),
      'GOAL_PROTOCOL_INVALID'
    );
    expect(err.message).toContain('nonzero cost');
  });

  it('accepts the simulated accounting of a budget-exhausted stub run', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps({ FAKE_PROVIDER_COST_USD: '20' }),
        baseInput({ scenario: 'budget-exhausted' })
      ),
      'GOAL_RUN_BUDGET_EXHAUSTED'
    );
    expect(err.terminalStatus).toBe('budget-exhausted');
  });

  it('maps a cooperative exit before run.start after a caller abort to the local cause', async () => {
    const controller = new AbortController();
    const promise = runStub(
      makeDeps({ FAKE_PROVIDER_RUN_START_DELAY_MS: '20000' }),
      baseInput({ signal: controller.signal })
    );
    await waitUntilInvoked('run');
    controller.abort();
    const err = await expectGoalError(promise, 'GOAL_RUN_CANCELLED');
    expect(err.localCause).toBe('caller-cancelled');
  });
});

function realInput(overrides: Partial<RunRealInput> = {}): RunRealInput {
  return {
    request: 'req.json',
    approvalPath: path.join(scratchBase, 'operator-approval.json'),
    profile: 'config-repair',
    maxTurns: '4',
    perActionUsd: '1',
    totalUsd: '5',
    authMode: 'subscription',
    allowedTools: ['Read'],
    bundleDir: path.join(scratchBase, 'bundle'),
    spendLedger: path.join(scratchBase, 'spend.jsonl'),
    ...overrides,
  };
}

function realDeps(source: Record<string, string> = {}): ProtocolRuntimeDeps {
  return {
    env: {
      ...process.env,
      GOAL_GEN_BIN: fixturePath,
      GOAL_GEN_SCRATCH: path.join(scratchBase, 'op'),
      ...source,
    },
    childEnvOverride: {
      FAKE_PROVIDER_CAPTURE: captureFile,
      FAKE_PROVIDER_READY: readyFile,
    },
  };
}

async function parentTimerDelays(
  run: () => Promise<unknown>
): Promise<number[]> {
  const delays: number[] = [];
  const original = global.setTimeout;
  global.setTimeout = ((
    handler: TimerHandler,
    timeout?: number,
    ...args: unknown[]
  ) => {
    if (typeof timeout === 'number') delays.push(timeout);
    return original(handler, timeout, ...(args as []));
  }) as unknown as typeof setTimeout;
  try {
    await run();
    return delays;
  } finally {
    global.setTimeout = original;
  }
}

describe('runReal — deadline and child environment', () => {
  it('computes bootstrap slack plus the released 600000ms wall clock', () => {
    expect(realRunConsumerDeadlineMs(undefined)).toBe(120_000 + 600_000);
    expect(realRunConsumerDeadlineMs('600000')).toBe(120_000 + 600_000);
    expect(realRunConsumerDeadlineMs('3600000')).toBe(120_000 + 3_600_000);
  });

  it('arms that deadline on the children runReal spawns', async () => {
    const delays = await parentTimerDelays(() =>
      runReal(realDeps(), realInput())
    );
    const longest = Math.max(...delays);
    expect(longest).toBeGreaterThanOrEqual(120_000 + 600_000 - 5_000);
    expect(longest).toBeLessThanOrEqual(120_000 + 600_000);
  });

  it('uses an operator wall clock instead of the 600000ms default', async () => {
    const delays = await parentTimerDelays(() =>
      runReal(realDeps(), realInput({ runWallClockMs: '1000' }))
    );
    const longest = Math.max(...delays);
    expect(longest).toBeGreaterThanOrEqual(120_000 + 1_000 - 5_000);
    expect(longest).toBeLessThan(120_000 + 60_000);
  });

  it('rejects a wall clock above the engine ceiling before spawning', async () => {
    await expectGoalError(
      runReal(realDeps(), realInput({ runWallClockMs: '3600001' })),
      'GOAL_INVALID_INPUT'
    );
    expect(verbsInvoked()).toEqual([]);
  });

  it('spawns the real-run child with the operator home and no API key under subscription', async () => {
    const operatorHome = path.join(scratchBase, 'operator-home');
    const operatorState = path.join(scratchBase, 'operator-state');
    await runReal(
      realDeps({
        HOME: operatorHome,
        XDG_STATE_HOME: operatorState,
        ANTHROPIC_API_KEY: 'test-api-key',
        GH_TOKEN: 'gh-secret',
      }),
      realInput({ authMode: 'subscription' })
    );
    const invocations = readCapture();
    expect(invocations.length).toBeGreaterThan(0);
    for (const invocation of invocations) {
      expect(invocation.env['HOME']).toBe(operatorHome);
      expect(invocation.env['XDG_STATE_HOME']).toBe(operatorState);
      expect(invocation.env['ANTHROPIC_API_KEY']).toBeUndefined();
      expect(invocation.env['GH_TOKEN']).toBeUndefined();
      expect(invocation.env['HOME']).not.toContain(
        path.join(scratchBase, 'op', 'home')
      );
    }
  });

  it('forwards ANTHROPIC_API_KEY only when --auth-mode is api-key', async () => {
    const operatorHome = path.join(scratchBase, 'operator-home');
    await runReal(
      realDeps({
        HOME: operatorHome,
        ANTHROPIC_API_KEY: 'test-api-key',
        CLAUDE_CODE_OAUTH_TOKEN: 'oauth-secret',
      }),
      realInput({ authMode: 'api-key' })
    );
    const invocations = readCapture();
    expect(invocations.some((entry) => entry.argv[1] === 'manifest')).toBe(
      true
    );
    expect(
      invocations.some((entry) => entry.argv.includes('agx-claude-code'))
    ).toBe(true);
    for (const invocation of invocations) {
      expect(invocation.env['ANTHROPIC_API_KEY']).toBe('test-api-key');
      expect(invocation.env['CLAUDE_CODE_OAUTH_TOKEN']).toBeUndefined();
      expect(invocation.env['HOME']).toBe(operatorHome);
    }
  });

  it('forwards a request or approval path named approve', async () => {
    const approvalPath = path.join(scratchBase, 'approve');
    fs.writeFileSync(approvalPath, '{}\n');
    await runReal(realDeps(), realInput({ request: 'approve', approvalPath }));
    const runInvocation = readCapture().find((entry) =>
      entry.argv.includes('agx-claude-code')
    );
    expect(runInvocation?.argv).toContain('--approval');
    expect(runInvocation?.argv).toContain(approvalPath);
    expect(runInvocation?.argv.at(-1)).toBe('approve');
    expect(runInvocation?.argv[1]).not.toBe('approve');
  });

  it.each([
    ['late-violation', 'timeout'],
    ['late-framing', 'timeout'],
    ['start-violation', 'signal'],
    ['violation-then-overspend', 'signal'],
    ['late-unknown-status', 'signal'],
  ])(
    'never SIGKILLs an approved run over rejected output (%s)',
    async (mode, endedBy) => {
      const bundleDir = path.join(scratchBase, 'bundle');
      const err = await expectGoalError(
        runReal(
          realDeps(),
          realInput({
            approvalPath: path.join(scratchBase, `mode-${mode}.json`),
            bundleDir,
          })
        ),
        'GOAL_PROTOCOL_INVALID'
      );
      expect(err.message).toContain('check the spend ledger and bundle');
      expect(err.engineStderr).toBe('RUN_WORKER_FAILED: the worker run failed');
      expect(
        JSON.parse(
          fs.readFileSync(path.join(bundleDir, 'fake-end.json'), 'utf8')
        )
      ).toEqual({ endedBy });
    }
  );

  it.each(['late-violation', 'refusal-bad-exit'])(
    'keeps the forwarded API key out of the reported stderr (%s)',
    async (mode) => {
      const bad = mode === 'refusal-bad-exit';
      const deps = realDeps({ ANTHROPIC_API_KEY: 'plain-test-key' });
      const err = await expectGoalError(
        runReal(
          bad
            ? {
                ...deps,
                childEnvOverride: {
                  ...deps.childEnvOverride,
                  FAKE_PROVIDER_EXIT_CODE: '3',
                },
              }
            : deps,
          realInput({
            authMode: 'api-key',
            approvalPath: path.join(
              scratchBase,
              `mode-${bad ? 'refusal' : mode}.json`
            ),
          })
        ),
        'GOAL_PROTOCOL_INVALID'
      );
      expect(err.engineStderr).toBe(
        bad
          ? 'APPROVAL_MISSING: the approval file is missing'
          : 'RUN_WORKER_FAILED: the worker run failed'
      );
      expect(JSON.stringify(err.toJson())).not.toContain('plain-test-key');
    }
  );

  it('keeps the forwarded API key out of a refusal', async () => {
    const result = await runReal(
      realDeps({ ANTHROPIC_API_KEY: 'plain-test-key' }),
      realInput({
        authMode: 'api-key',
        approvalPath: path.join(scratchBase, 'mode-refusal.json'),
      })
    );
    expect(result).toMatchObject({
      outcome: 'refused',
      refusalCode: 'APPROVAL_MISSING',
      refusalMessage: 'approval file is missing [REDACTED]',
    });
  });

  it('keeps ledger advice and withholds an unrecognized refusal code', async () => {
    const err = await expectGoalError(
      runReal(
        realDeps({ ANTHROPIC_API_KEY: 'plain-test-key' }),
        realInput({
          authMode: 'api-key',
          approvalPath: path.join(scratchBase, 'mode-refusal-odd-code.json'),
        })
      ),
      'GOAL_PROTOCOL_INVALID'
    );
    expect(err.toJson()).toMatchObject({
      retryable: false,
      recoveryAction: expect.stringContaining('Check the spend ledger'),
    });
    expect(JSON.stringify(err.toJson())).not.toContain('plain-test-key');
  });

  it.each(['version', 'capabilities', 'run manifest'])(
    'keeps the forwarded API key out of a failed %s step',
    async (verb) => {
      const deps = realDeps({ ANTHROPIC_API_KEY: 'plain-test-key' });
      const err = await expectGoalError(
        runReal(
          {
            ...deps,
            childEnvOverride: {
              ...deps.childEnvOverride,
              FAKE_PROVIDER_LEAK_VERB: verb,
            },
          },
          realInput({ authMode: 'api-key' })
        ),
        'GOAL_ENGINE_FAILED'
      );
      expect(err.message).toBe('INTERNAL: rejected [REDACTED]');
      expect(err.recoveryAction).not.toContain('spend ledger');
    }
  );

  it.each([
    ['wait', 'cancel', 'GOAL_PROTOCOL_TRANSPORT'],
    ['wait', 'deadline', 'GOAL_PROTOCOL_TRANSPORT'],
    ['wait-before-start', 'cancel', 'GOAL_RUN_CANCELLED'],
    ['wait-before-start', 'deadline', 'GOAL_RUN_DEADLINE_EXCEEDED'],
  ])(
    'never advises a retry when a started approved run ends early (%s, %s)',
    async (mode, cause, code) => {
      const controller = new AbortController();
      const promise = runReal(
        realDeps(),
        realInput({
          approvalPath: path.join(scratchBase, `mode-${mode}.json`),
          signal: controller.signal,
          ...(cause === 'deadline' ? { deadlineMs: 2500 } : {}),
        })
      );
      const checked = expectGoalError(promise, code);
      if (cause === 'cancel') {
        // `run` is only marked ready by the approved run, not the manifest.
        await waitUntilInvoked('run');
        controller.abort();
      }
      const err = await checked;
      if (mode === 'wait') {
        expect(err.cause).toBeInstanceOf(GoalEngineError);
        expect(err.toJson()).not.toHaveProperty('cause');
      }
      expect(err.toJson()).toMatchObject({
        retryable: false,
        recoveryAction: expect.stringContaining('Do not retry'),
        localCause: cause === 'cancel' ? 'caller-cancelled' : 'deadline',
        engineStderr: 'RUN_CANCELLED: the run was cancelled',
      });
    }
  );

  it('keeps a contradictory summary when cancellation follows it', async () => {
    const controller = new AbortController();
    const checked = expectGoalError(
      runReal(
        realDeps(),
        realInput({
          approvalPath: path.join(
            scratchBase,
            'mode-wait-after-invalid-summary.json'
          ),
          signal: controller.signal,
        })
      ),
      'GOAL_PROTOCOL_INVALID'
    );
    await waitUntilInvoked('run');
    controller.abort();
    expect((await checked).toJson()).toMatchObject({
      message: expect.stringContaining('requires a successful worker spend'),
      eventCount: 3,
      localCause: 'caller-cancelled',
      engineStderr: 'RUN_CANCELLED: the run was cancelled',
      retryable: false,
      recoveryAction: expect.stringContaining('Check the spend ledger'),
    });
  });

  it('retains owned scratch and cancellation diagnostics until a failed kill is followed by close', async () => {
    const controller = new AbortController();
    const checked = expectGoalError(
      runReal(
        realDeps({ GOAL_GEN_SCRATCH: '' }),
        realInput({
          approvalPath: path.join(scratchBase, 'mode-wait.json'),
          signal: controller.signal,
        })
      ),
      'GOAL_PROTOCOL_TRANSPORT'
    );
    await waitUntilInvoked('run');
    const tmp = readCapture().at(-1)?.env['TMPDIR'] as string;
    const scratch = path.dirname(tmp);
    let stopFixture: (() => void) | undefined;
    const kill = vi
      .spyOn(ChildProcess.prototype, 'kill')
      .mockImplementationOnce(function (this: ChildProcess) {
        stopFixture = () => this.kill('SIGTERM');
        this.emit(
          'error',
          Object.assign(new Error('kill EPERM'), { code: 'EPERM' })
        );
        return false;
      });
    try {
      controller.abort();
      await sleep(0);
      expect(kill).toHaveBeenCalledWith('SIGTERM');
      expect(fs.existsSync(tmp)).toBe(true);
    } finally {
      kill.mockRestore();
      stopFixture?.();
    }
    expect((await checked).toJson()).toMatchObject({
      localCause: 'caller-cancelled',
      retryable: false,
      recoveryAction: expect.stringContaining('Do not retry'),
      engineStderr: 'RUN_CANCELLED: the run was cancelled',
    });
    expect(fs.existsSync(scratch)).toBe(false);
  });

  it('keeps the approved-run advice for an unexpected error', async () => {
    const original = new TypeError(
      'unexpected plain-test-key and child-only-value\n--- end ---'
    );
    const finish = vi
      .spyOn(RealRunStreamValidator.prototype, 'finish')
      .mockImplementation(() => {
        throw original;
      });
    try {
      const deps = realDeps({ ANTHROPIC_API_KEY: 'plain-test-key' });
      const err = await expectGoalError(
        runReal(
          {
            ...deps,
            childEnvOverride: {
              ...deps.childEnvOverride,
              CHILD_SECRET: 'child-only-value',
            },
          },
          realInput()
        ),
        'GOAL_ENGINE_FAILED'
      );
      expect(err.message).toBe(
        'unexpected [REDACTED] and [REDACTED] -- end --'
      );
      expect(err.cause).toBe(original);
      expect(JSON.stringify(err)).not.toContain('plain-test-key');
      expect(err.toJson()).not.toHaveProperty('cause');
      expect(err.retryable).toBe(false);
      expect(err.recoveryAction).toContain('Do not retry');
    } finally {
      finish.mockRestore();
    }
  });

  it('keeps an unexpected stream error private through transport and run diagnostics', async () => {
    const original = new TypeError(
      'stream plain-test-key and parent-only-value\n--- end ---'
    );
    const accept = vi
      .spyOn(RealRunStreamValidator.prototype, 'accept')
      .mockImplementation(() => {
        throw original;
      });
    try {
      const err = await expectGoalError(
        runReal(
          realDeps({
            ANTHROPIC_API_KEY: 'plain-test-key',
            PARENT_SECRET: 'parent-only-value',
          }),
          realInput({ authMode: 'api-key' })
        ),
        'GOAL_PROTOCOL_TRANSPORT'
      );
      expect(err.message).toContain(
        'stream [REDACTED] and [REDACTED] -- end --'
      );
      expect(err.cause).toBe(original);
      expect(JSON.stringify(err.toJson())).not.toContain('plain-test-key');
      expect(err.retryable).toBe(false);
      expect(err.recoveryAction).toContain('spend ledger');
    } finally {
      accept.mockRestore();
    }
  });

  it('does not claim a used approval when the run was never started', async () => {
    const err = await expectGoalError(
      runReal(realDeps(), realInput({ approvalPath: '--yes' })),
      'GOAL_INVALID_INPUT'
    );
    expect(err.recoveryAction).not.toContain('Do not retry');
    expect(readCapture().some((c) => c.argv.includes('--approval'))).toBe(
      false
    );
  });

  it('gives only the approved run 30 s between SIGTERM and SIGKILL', async () => {
    const delays = await parentTimerDelays(() =>
      expectGoalError(
        runReal(
          realDeps(),
          realInput({
            approvalPath: path.join(scratchBase, 'mode-start-violation.json'),
          })
        ),
        'GOAL_PROTOCOL_INVALID'
      )
    );
    expect(delays).toContain(30_000);
    expect(delays).not.toContain(5000);
  });

  it('rejects a refusal that exits with a status other than 1', async () => {
    const err = await expectGoalError(
      runReal(
        {
          env: {
            ...process.env,
            GOAL_GEN_BIN: fixturePath,
            GOAL_GEN_SCRATCH: path.join(scratchBase, 'op'),
          },
          childEnvOverride: {
            FAKE_PROVIDER_CAPTURE: captureFile,
            FAKE_PROVIDER_READY: readyFile,
            FAKE_PROVIDER_EXIT_CODE: '3',
          },
        },
        realInput({
          approvalPath: path.join(scratchBase, 'mode-refusal.json'),
        })
      ),
      'GOAL_PROTOCOL_INVALID'
    );
    expect(err.message).toContain('refusal requires exit 1');
  });

  it('keeps a source API key out of the stub child', async () => {
    const operatorHome = path.join(scratchBase, 'operator-home');
    await runStub(
      realDeps({
        HOME: operatorHome,
        ANTHROPIC_API_KEY: 'test-api-key',
      }),
      baseInput()
    );
    for (const invocation of readCapture()) {
      expect(invocation.env['ANTHROPIC_API_KEY']).toBeUndefined();
      expect(invocation.env['HOME']).toBe(path.join(scratchBase, 'op', 'home'));
    }
  });
});

describe('runStub cost exception is keyed to the actual terminal', () => {
  it('rejects a nonzero cost on a budget-exhausted request that ended cancelled', async () => {
    const err = await expectGoalError(
      runStub(
        makeDeps({
          FAKE_PROVIDER_RUN_MODE: 'gate-required',
          FAKE_PROVIDER_COST_USD: '20',
        }),
        baseInput({ scenario: 'budget-exhausted', yes: false })
      ),
      'GOAL_PROTOCOL_INVALID'
    );
    expect(err.message).toContain('nonzero cost');
  });
});
