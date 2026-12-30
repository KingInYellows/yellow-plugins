import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdapterError } from '../src/errors.js';
import {
  delegate,
  followUp,
  status,
  type RuntimeDeps,
} from '../src/runtime.js';
import { CursorSdkAdapter } from '../src/sdk-adapter.js';
import { resolveSdk } from '../src/sdk-resolver.js';
import { isTerminalStatus, readIndex } from '../src/state.js';

import {
  FakeSdkAdapter,
  makeFakeClock,
  resetFakeSdkSequence,
} from './fake-sdk.js';

vi.mock('../src/sdk-resolver.js', () => ({ resolveSdk: vi.fn() }));

let tmpDir: string;
let deps: RuntimeDeps;
let adapter: FakeSdkAdapter;

beforeEach(async () => {
  resetFakeSdkSequence();
  tmpDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), 'yellow-cursor-idem-')
  );
  adapter = new FakeSdkAdapter();
  deps = {
    adapter,
    dataDir: tmpDir,
    stateFilePath: path.join(tmpDir, 'state', 'agents.json'),
    clock: makeFakeClock(),
    env: {},
  };
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

function baseArgs(overrides: Partial<Parameters<typeof delegate>[1]> = {}) {
  return {
    repoUrl: 'https://github.com/org/repo',
    prompt: 'do the thing',
    idempotencyKey: 'fixed-key',
    maxActive: 3,
    yes: true,
    dryRun: false,
    autoCreatePr: true,
    ...overrides,
  };
}

describe('duplicate idempotency key', () => {
  it('refuses a second delegate with the same key while the first is non-terminal, without touching the network', async () => {
    await delegate(deps, baseArgs());

    let listCalls = 0;
    adapter.listAgentsImpl = async () => {
      listCalls += 1;
      return { items: [] };
    };

    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
    expect(listCalls).toBe(0);
  });

  it('allows a retry with the same key once the prior attempt reached a terminal state', async () => {
    adapter.sendImpl = async () => {
      throw new AdapterError('auth', 'bad key', { isRetryable: false });
    };
    await expect(delegate(deps, baseArgs())).rejects.toThrow();

    adapter.sendImpl = async (state) => ({
      id: 'run-retry',
      agentId: state.agentId,
      status: 'running',
      branches: [],
    });
    // A definite (non-ambiguous) failure marks the record 'error', which is terminal, so retrying is allowed.
    const result = await delegate(deps, baseArgs());
    expect(result.status).toBe('running');
  });
});

describe('unknown-outcome marking', () => {
  function failSends(...failures: AdapterError[]): string[] {
    const keys: string[] = [];
    const send = adapter.sendImpl;
    adapter.sendImpl = async (state, prompt, options) => {
      keys.push(options.idempotencyKey);
      const failure = failures.shift();
      if (failure) throw failure;
      return send(state, prompt, options);
    };
    return keys;
  }

  const timeout = new AdapterError('service_unavailable', 'timeout', {
    isRetryable: true,
    requestId: 'req-timeout',
  });
  const busy = new AdapterError('agent_busy', 'busy');
  const limited = new AdapterError('rate_limited', 'slow down', {
    isRetryable: true,
  });

  it('keeps a launch unknown when a retry is refused after a timeout', async () => {
    const keys = failSends(timeout, busy);
    const start = deps.clock.now();
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_UNKNOWN_OUTCOME', requestId: 'req-timeout' },
    });
    expect(keys).toEqual(['fixed-key', 'fixed-key']);
    expect(deps.clock.now() - start).toBe(500);
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']).toMatchObject({
      status: 'unknown',
      requestId: 'req-timeout',
    });
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
  });

  it('keeps the prior agent record when a follow-up times out then gets a refusal', async () => {
    const { agentId } = await delegate(deps, baseArgs());
    const before = await readIndex(deps.stateFilePath);
    const keys = failSends(timeout, limited, busy);
    await expect(
      followUp(deps, {
        agentId: agentId as string,
        prompt: 'continue',
        idempotencyKey: 'follow-key',
        yes: true,
      })
    ).rejects.toMatchObject({
      appError: { code: 'CURSOR_UNKNOWN_OUTCOME', requestId: 'req-timeout' },
    });
    expect(keys).toEqual(['follow-key', 'follow-key', 'follow-key']);
    expect(await readIndex(deps.stateFilePath)).toEqual(before);
  });

  it('retains the first request ID when a retry has no usable run', async () => {
    failSends(timeout, new AdapterError('malformed_response', 'no run ID'));
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_UNKNOWN_OUTCOME', requestId: 'req-timeout' },
    });
  });

  it.each([
    [
      'timeouts',
      new AdapterError('service_unavailable', 'later timeout', {
        requestId: 'req-later',
        isRetryable: true,
      }),
    ],
    ['rate limits', limited],
  ] as const)(
    'keeps the first timeout when retries exhaust on %s',
    async (_, last) => {
      const keys = failSends(timeout, last, last);
      const start = deps.clock.now();
      await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
        appError: {
          code: 'CURSOR_UNKNOWN_OUTCOME',
          requestId: 'req-timeout',
          retryable: false,
        },
      });
      expect(keys).toEqual(['fixed-key', 'fixed-key', 'fixed-key']);
      expect(deps.clock.now() - start).toBe(1500);
    }
  );

  it('keeps a later run ID with the first request ID and no provisional ID', async () => {
    let calls = 0;
    adapter.sendImpl = async (state) => {
      if (++calls === 1) throw timeout;
      throw new AdapterError('malformed_response', 'unknown status', {
        requestId: 'req-later',
        run: { runId: 'run-later', agentId: state.agentId },
      });
    };
    const ids = { runId: 'run-later', requestId: 'req-timeout' };
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_UNKNOWN_OUTCOME', ...ids },
    });
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']).toMatchObject({ status: 'unknown', ...ids });
    expect(index['fixed-key']?.agentId).toBeUndefined();
  });

  it('accepts a successful same-key retry after a timeout', async () => {
    const keys = failSends(timeout, limited);
    const start = deps.clock.now();
    const result = await delegate(deps, baseArgs());
    expect(keys).toEqual(['fixed-key', 'fixed-key', 'fixed-key']);
    expect(deps.clock.now() - start).toBe(1500);
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']?.runId).toBe(result.runId);
    expect(index['fixed-key']?.status).toBe('running');
  });

  it('leaves a definite refusal terminal when no attempt was ambiguous', async () => {
    const keys = failSends(limited, busy);
    await expect(delegate(deps, baseArgs())).rejects.toBe(busy);
    expect(keys).toEqual(['fixed-key', 'fixed-key']);
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']?.status).toBe('error');
  });

  it('keeps the run without a provisional agent ID if lookup fails', async () => {
    adapter.listAgentsImpl = async () => ({ items: [] });
    adapter.sendImpl = async ({ agentId }) => ({
      id: 'run-known',
      agentId,
      requestId: 'req-known',
      status: 'running',
      branches: [],
    });
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: {
        code: 'CURSOR_UNKNOWN_OUTCOME',
        runId: 'run-known',
        requestId: 'req-known',
      },
    });
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']).toMatchObject({
      status: 'unknown',
      runId: 'run-known',
      requestId: 'req-known',
    });
    expect(index['fixed-key']?.agentId).toBeUndefined();
  });

  it('keeps the original send error if saving the unknown outcome fails', async () => {
    adapter.sendImpl = async () => {
      vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(
        new Error('disk full')
      );
      throw new AdapterError('service_unavailable', 'lost reply', {
        requestId: 'req-lost',
      });
    };
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: {
        code: 'CURSOR_UNKNOWN_OUTCOME',
        message: 'lost reply',
        requestId: 'req-lost',
        recoveryAction: expect.stringContaining('local'),
      },
    });
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
  });

  it('reports confirmed IDs when both launch state writes fail', async () => {
    adapter.sendImpl = async () => {
      vi.spyOn(fs.promises, 'rename')
        .mockRejectedValueOnce(new Error('initial write failed'))
        .mockRejectedValueOnce(new Error('recovery write failed'));
      return {
        id: 'run-accepted',
        agentId: 'bc-accepted',
        requestId: 'req-accepted',
        status: 'running',
        branches: [],
      };
    };
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: {
        code: 'CURSOR_UNKNOWN_OUTCOME',
        message: 'initial write failed',
        retryable: false,
        agentId: 'bc-accepted',
        runId: 'run-accepted',
        requestId: 'req-accepted',
        recoveryAction: expect.stringContaining('local'),
      },
    });
    const before = await readIndex(deps.stateFilePath);
    expect(before.index['fixed-key']?.status).toBe('pending-launch');

    // A plain read must not release the key. Only a reconcile may.
    adapter.getAgentImpl = async () => ({
      agentId: 'bc-deadbeef-0002',
      name: '',
      summary: '',
      archived: false,
      metadata: { yellowIdempotencyKey: 'fixed-key' },
      status: 'finished',
    });
    const read = { agentId: 'bc-deadbeef-0002', reconcile: false };
    await status(deps, read);
    expect(await readIndex(deps.stateFilePath)).toEqual(before);
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
    await status(deps, { ...read, reconcile: true });
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']).toMatchObject({
      agentId: 'bc-deadbeef-0002',
      status: 'finished',
    });
  });

  it('reports the confirmed follow-up even if the index cannot be updated', async () => {
    const { agentId } = await delegate(deps, baseArgs());
    const before = await readIndex(deps.stateFilePath);
    vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(
      new Error('disk full')
    );
    await expect(
      followUp(deps, {
        agentId: agentId as string,
        prompt: 'continue',
        idempotencyKey: 'follow-key',
        yes: true,
      })
    ).rejects.toMatchObject({
      appError: {
        code: 'CURSOR_UNKNOWN_OUTCOME',
        agentId,
        runId: expect.any(String),
        requestId: expect.any(String),
        retryable: false,
        recoveryAction: expect.stringContaining('local'),
      },
    });
    expect(await readIndex(deps.stateFilePath)).toEqual(before);
  });

  it('keeps a confirmed launch reserved if its local state update fails', async () => {
    adapter.sendImpl = async () => {
      await fs.promises.writeFile(deps.stateFilePath, 'broken index');
      return {
        id: 'run-accepted',
        agentId: 'bc-accepted',
        status: 'running',
        branches: [],
      };
    };
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_STATE_CORRUPT' },
    });
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']).toMatchObject({
      status: 'unknown',
      agentId: 'bc-accepted',
      runId: 'run-accepted',
    });
    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
  });

  it.each([
    { status: 'running' },
    { id: 'run-1' },
    { id: 'run-1', status: 'unexpected' },
    { id: 'run 1', status: 'running' },
  ])('keeps an incomplete SDK run unresolved: %j', async (partial) => {
    // Exercise the SDK translation before it can turn a missing status into
    // a terminal error. The resolver is a test-only stub, even on failure.
    const send = async () => ({
      agentId: 'bc-b',
      requestId: 'req-1',
      ...partial,
    });
    const sdk = {
      Agent: {
        list: async () => ({ items: [] }),
        create: async () => ({ agentId: 'bc-a', send }),
        get: async () => ({ agentId: 'bc-b', archived: false }),
        resume: async () => ({ agentId: 'bc-b', send }),
      },
    };
    vi.mocked(resolveSdk).mockReturnValue(
      sdk as unknown as ReturnType<typeof resolveSdk>
    );
    const local = { ...deps, adapter: new CursorSdkAdapter(tmpDir) };
    const error = {
      code: 'CURSOR_UNKNOWN_OUTCOME',
      requestId: 'req-1',
      ...('id' in partial ? { runId: partial.id } : {}),
    };
    await expect(
      followUp(local, {
        agentId: 'bc-b',
        prompt: 'continue',
        idempotencyKey: 'follow-key',
        yes: true,
      })
    ).rejects.toMatchObject({ appError: error });
    expect((await readIndex(deps.stateFilePath)).index).toEqual({});
    await expect(delegate(local, baseArgs())).rejects.toMatchObject({
      appError: error,
    });
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']?.status).toBe('unknown');
    if ('id' in partial) {
      expect(index['fixed-key']).toMatchObject({
        runId: partial.id,
        agentId: 'bc-b',
        requestId: 'req-1',
      });
    }
    await expect(delegate(local, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
  });

  it('keeps the IDs of a confirmed send if an optional SDK field is malformed', async () => {
    const send = async () => ({
      id: 'run-1',
      agentId: 'bc-b',
      requestId: 'req-1',
      status: 'running',
      createdAt: 'not a date',
    });
    vi.mocked(resolveSdk).mockReturnValue({
      Agent: {
        list: async () => ({ items: [] }),
        create: async () => ({ agentId: 'bc-a', send }),
      },
    } as unknown as ReturnType<typeof resolveSdk>);
    const local = { ...deps, adapter: new CursorSdkAdapter(tmpDir) };
    await expect(delegate(local, baseArgs())).resolves.toMatchObject({
      agentId: 'bc-b',
      runId: 'run-1',
      requestId: 'req-1',
      status: 'running',
    });
  });

  it('keeps an uncertain launch reserved until its own run is read', async () => {
    const agentId = 'bc-deadbeef-0001';
    adapter.sendImpl = async () => {
      await fs.promises.writeFile(deps.stateFilePath, 'broken index');
      return {
        id: 'run-accepted',
        agentId,
        requestId: 'req-accepted',
        status: 'running',
        branches: [],
      };
    };
    await expect(delegate(deps, baseArgs())).rejects.toThrow();
    adapter.getAgentImpl = async () => ({
      agentId,
      name: '',
      summary: '',
      archived: false,
      metadata: {},
      status: 'finished',
    });
    let runStatus: 'unknown' | 'running' = 'unknown';
    adapter.getRunImpl = async (id) => ({
      id,
      agentId,
      status: runStatus,
      branches: [],
    });
    const read = { agentId, reconcile: true };
    const record = async () =>
      (await readIndex(deps.stateFilePath)).index['fixed-key'];
    const reserved = {
      status: 'unknown',
      runId: 'run-accepted',
      requestId: 'req-accepted',
    };

    await status(deps, { ...read, reconcile: false });
    expect(await record()).toMatchObject(reserved);
    await status(deps, read);
    expect(await record()).toMatchObject(reserved);
    await status(deps, { ...read, runId: 'run-other' });
    expect(await record()).toMatchObject(reserved);
    await status(deps, { ...read, runId: 'run-accepted' });
    expect(await record()).toMatchObject(reserved);
    runStatus = 'running';
    await status(deps, { ...read, runId: 'run-other' });
    expect(await record()).toMatchObject(reserved);
    await status(deps, { ...read, runId: 'run-accepted' });
    expect(await record()).toMatchObject({ ...reserved, status: 'running' });
  });

  it('finds a reservation without the agent ID by its key', async () => {
    const agentId = 'bc-deadbeef-0001';
    adapter.sendImpl = async () => ({
      id: 'run-accepted',
      agentId: '',
      requestId: 'req-accepted',
      status: 'running',
      branches: [],
    });
    adapter.listAgentsImpl = async () => ({ items: [] });
    await expect(delegate(deps, baseArgs())).rejects.toThrow();
    const record = async () =>
      (await readIndex(deps.stateFilePath)).index['fixed-key'];
    const reserved = {
      status: 'unknown',
      runId: 'run-accepted',
      requestId: 'req-accepted',
    };
    expect(await record()).toMatchObject(reserved);
    adapter.getAgentImpl = async () => ({
      agentId,
      name: '',
      summary: '',
      archived: false,
      metadata: { yellowIdempotencyKey: 'fixed-key' },
      status: 'finished',
    });
    await status(deps, { agentId, reconcile: true });
    expect(await record()).toMatchObject({ ...reserved, agentId });
  });

  it('marks the state record unknown when send() fails ambiguously after create()', async () => {
    adapter.sendImpl = async () => {
      throw new AdapterError(
        'service_unavailable',
        'timeout talking to Cursor',
        { isRetryable: false }
      );
    };

    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_UNKNOWN_OUTCOME' },
    });

    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']?.status).toBe('unknown');
    expect(index['fixed-key']?.agentId).toBeDefined();
  });

  it('a duplicate-launch check on an "unknown" record still refuses (unknown is non-terminal)', async () => {
    adapter.sendImpl = async () => {
      throw new AdapterError('service_unavailable', 'timeout', {
        isRetryable: false,
      });
    };
    await expect(delegate(deps, baseArgs())).rejects.toThrow();

    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });
  });
});

describe('createAgent() failure does not strand the reservation', () => {
  it('an auth-shaped createAgent() failure surfaces its normal code and allows a same-key retry', async () => {
    adapter.createImpl = async () => {
      throw new AdapterError('auth', 'Invalid User API Key', {
        isRetryable: false,
      });
    };

    let caught: unknown;
    try {
      await delegate(deps, baseArgs());
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AdapterError);
    expect((caught as AdapterError).kind).toBe('auth');

    // The pending-launch reservation must have been terminal-marked, not
    // left stranded — otherwise every retry with the same key would
    // permanently hit CURSOR_DUPLICATE_LAUNCH with no path to recovery.
    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']?.status).toBe('error');
    expect(index['fixed-key']?.agentId).toBeUndefined();

    // Restore a working createAgent and confirm the same key can retry.
    adapter.createImpl = async (options) => {
      const state = {
        agentId: 'bc-retry-provisional',
        name: 'agent',
        summary: '',
        status: 'running' as const,
        archived: false,
        metadata: { yellowIdempotencyKey: options.idempotencyKey },
        createdAt: new Date().toISOString(),
        runs: new Map(),
        repository: options.repoUrl,
      };
      adapter.agents.set(state.agentId, state);
      return state;
    };
    adapter.sendImpl = async (state) => {
      const run = {
        id: 'run-retry',
        agentId: 'bc-retry-created',
        status: 'running' as const,
        branches: [],
      };
      state.runs.set(run.id, run);
      return run;
    };
    const result = await delegate(deps, baseArgs());
    expect(result.status).toBe('running');
    expect(result.agentId).toBe('bc-retry-created');
  });

  it('a rate-limit-shaped createAgent() failure also terminal-marks the reservation for retry', async () => {
    adapter.createImpl = async () => {
      throw new AdapterError('rate_limited', 'too many requests', {
        isRetryable: true,
      });
    };

    await expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      kind: 'rate_limited',
    });

    const { index } = await readIndex(deps.stateFilePath);
    expect(index['fixed-key']?.status).toBe('error');
    expect(isTerminalStatus(index['fixed-key']?.status as string)).toBe(true);
  });
});

describe('reconcile by metadata', () => {
  it('carries the idempotency key as agent metadata so remote listing can find it later', async () => {
    const result = await delegate(deps, baseArgs());
    const info = await adapter.getAgent(result.agentId as string);
    expect(info.metadata['yellowIdempotencyKey']).toBe('fixed-key');
  });
});
