import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdapterError } from '../src/errors.js';
import {
  archive,
  cancel,
  delegate,
  followUp,
  status,
  unarchive,
  type RuntimeDeps,
} from '../src/runtime.js';
import { CursorSdkAdapter } from '../src/sdk-adapter.js';
import { resolveSdk } from '../src/sdk-resolver.js';
import {
  isTerminalStatus,
  readIndex,
  writeIndex,
  type AgentRecord,
} from '../src/state.js';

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
        agentId: 'bc-acce5',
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
        agentId: 'bc-acce5',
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
        agentId: 'bc-acce5',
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
      agentId: 'bc-acce5',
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

describe('an unresolved launch and later work on its agent', () => {
  const agentId = 'bc-deadbeef-0001';
  const launch: AgentRecord = {
    agentId,
    runId: 'run-launch',
    requestId: 'req-launch',
    repository: 'https://github.com/org/repo',
    status: 'unknown',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    idempotencyKey: 'fixed-key',
  };
  const withoutRun: AgentRecord = (({ runId: _, ...rest }) => rest)(launch);
  const follow = {
    agentId,
    prompt: 'continue',
    idempotencyKey: 'follow-key',
    yes: true,
  };

  /** An agent with the launch's run and one other finished run. */
  async function seed(record: AgentRecord, linked = true): Promise<void> {
    await fs.promises.mkdir(path.dirname(deps.stateFilePath), {
      recursive: true,
    });
    await writeIndex(deps.stateFilePath, { [record.idempotencyKey]: record });
    const run = (id: string, runStatus: 'running' | 'finished') =>
      [id, { id, agentId, status: runStatus, branches: [] }] as const;
    adapter.agents.set(agentId, {
      agentId,
      name: '',
      summary: '',
      status: 'finished',
      archived: false,
      metadata: linked ? { yellowIdempotencyKey: 'fixed-key' } : {},
      createdAt: launch.createdAt,
      runs: new Map([
        run('run-launch', 'running'),
        run('run-other', 'finished'),
        run('run-active', 'running'),
      ]),
    });
    adapter.sendImpl = async () => ({
      id: 'run-follow',
      agentId,
      requestId: 'req-follow',
      status: 'running',
      branches: [],
    });
  }
  const records = async () => (await readIndex(deps.stateFilePath)).index;
  const expectReserved = async () =>
    expect(delegate(deps, baseArgs())).rejects.toMatchObject({
      appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
    });

  it.each([
    ['with the agent metadata', true],
    ['without the agent metadata', false],
  ])('keeps a follow-up under its own key %s', async (_, linked) => {
    await seed(launch, linked);
    await followUp(deps, follow);
    expect((await records())['fixed-key']).toEqual(launch);
    expect((await records())['follow-key']).toMatchObject({
      agentId,
      runId: 'run-follow',
      requestId: 'req-follow',
      repository: launch.repository,
      status: 'running',
    });

    // Reading the follow-up settles only the follow-up.
    adapter.agents.get(agentId)?.runs.set('run-follow', {
      id: 'run-follow',
      agentId,
      status: 'finished',
      branches: [],
    });
    await status(deps, { agentId, runId: 'run-follow', reconcile: true });
    expect((await records())['fixed-key']).toEqual(launch);
    expect((await records())['follow-key']?.status).toBe('finished');
    await expectReserved();

    // The launch's own run still settles the launch.
    await status(deps, { agentId, runId: 'run-launch', reconcile: false });
    expect((await records())['fixed-key']).toMatchObject({
      runId: 'run-launch',
      status: 'running',
    });
  });

  it('finds the launch by key when only the follow-up has the agent ID', async () => {
    const { agentId: _, ...unnamed } = launch;
    await seed(unnamed);
    await followUp(deps, follow);
    await status(deps, { agentId, runId: 'run-launch', reconcile: false });
    expect((await records())['fixed-key']).toMatchObject({
      agentId,
      runId: 'run-launch',
      status: 'running',
    });
  });

  it.each(['unknown', 'pending-launch'])(
    "refuses a follow-up that reuses an %s launch's key before sending it",
    async (launchStatus) => {
      const record = { ...launch, status: launchStatus };
      await seed(record);
      const send = vi.spyOn(adapter, 'sendImpl');
      await expect(
        followUp(deps, { ...follow, idempotencyKey: 'fixed-key' })
      ).rejects.toMatchObject({
        appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
      });
      expect(send).not.toHaveBeenCalled();
      expect(await records()).toEqual({ 'fixed-key': record });
    }
  );

  it.each([
    ['a recorded run', launch],
    ['no recorded run', withoutRun],
  ])(
    'is not settled by an archive or by cancelling another run, with %s',
    async (_, record) => {
      await seed(record);
      await cancel(deps, { agentId, runId: 'run-active', yes: true });
      expect((await records())['fixed-key']).toEqual(record);
      await archive(deps, { agentId, yes: true, force: true });
      expect((await records())['fixed-key']).toEqual(record);
      await expectReserved();
    }
  );

  it('is settled by cancelling its own run', async () => {
    await seed(launch);
    await cancel(deps, { agentId, runId: 'run-launch', yes: true });
    expect((await records())['fixed-key']?.status).toBe('cancelled');
  });

  it('does not let the cancel of an older run end a newer recorded run', async () => {
    await seed({ ...launch, status: 'running' });
    await cancel(deps, { agentId, runId: 'run-active', yes: true });
    expect((await records())['fixed-key']?.status).toBe('running');
  });

  it('keeps each of two follow-ups under its own key', async () => {
    await seed(launch);
    await followUp(deps, follow);
    const send = adapter.sendImpl;
    adapter.sendImpl = async (...args) => ({
      ...(await send(...args)),
      id: 'run-second',
    });
    await followUp(deps, { ...follow, idempotencyKey: 'second-key' });
    const index = await records();
    expect(index['fixed-key']).toEqual(launch);
    expect(index['follow-key']?.runId).toBe('run-follow');
    expect(index['second-key']?.runId).toBe('run-second');
  });

  it.each(['unknown', 'running'])(
    'leaves the %s launch of another agent that reused the key alone',
    async (launchStatus) => {
      const other = {
        ...launch,
        agentId: 'bc-deadbeef-0002',
        status: launchStatus,
      };
      await seed(other);
      await status(deps, { agentId, reconcile: false });
      await status(deps, { agentId, runId: 'run-other', reconcile: true });
      expect(await records()).toEqual({ 'fixed-key': other });

      await expect(
        followUp(deps, { ...follow, idempotencyKey: 'fixed-key' })
      ).rejects.toMatchObject({
        appError: { code: 'CURSOR_DUPLICATE_LAUNCH' },
      });
      await followUp(deps, follow);
      await status(deps, { agentId, reconcile: true });
      expect((await records())['fixed-key']).toEqual(other);
      expect((await records())['follow-key']?.status).toBe('finished');
    }
  );

  it('matches a launch saved with a provisional agent ID only on a reconcile', async () => {
    const provisional = { ...withoutRun, agentId: 'bc-deadbeef-0009' };
    await seed(provisional);
    await status(deps, { agentId, reconcile: false });
    expect(await records()).toEqual({ 'fixed-key': provisional });
    await status(deps, { agentId, reconcile: true });
    expect((await records())['fixed-key']).toMatchObject({
      agentId,
      status: 'finished',
    });
  });

  it('is not what a settled record becomes when Cursor reports no status', async () => {
    await seed({ ...launch, status: 'running' });
    adapter.getRun = async (id) => ({
      id,
      agentId,
      status: 'unknown',
      branches: [],
    });
    adapter.cancelRun = async () => undefined;
    await cancel(deps, { agentId, runId: 'run-launch', yes: true });
    expect((await records())['fixed-key']?.status).toBe('running');

    await archive(deps, { agentId, yes: true, force: true });
    const getAgent = adapter.getAgent.bind(adapter);
    adapter.getAgent = async (id) => {
      const { status: _, ...info } = await getAgent(id);
      return info;
    };
    await unarchive(deps, { agentId, yes: true });
    expect((await records())['fixed-key']?.status).toBe('archived');
  });

  it('needs a reconcile, not just any finished run, when no run was recorded', async () => {
    await seed(withoutRun);
    const read = { agentId, runId: 'run-other' };
    await status(deps, { ...read, reconcile: false });
    const { 'fixed-key': record } = await records();
    expect(record).toMatchObject({
      status: 'unknown',
      requestId: 'req-launch',
    });
    expect(record?.runId).toBeUndefined();
    await expectReserved();
    await status(deps, { ...read, reconcile: true });
    expect((await records())['fixed-key']?.status).toBe('finished');
  });

  it.each([
    ['finds the real agent by its key', 'bc-c0de', 'running'],
    ['keeps the launch unresolved', 'agent/2', 'unknown'],
  ])(
    'with an unusable agent ID from the send, %s',
    async (_, listedId, expected) => {
      adapter.sendImpl = async () => ({
        id: 'run-launch',
        agentId: 'agent/1',
        status: 'running',
        branches: [],
      });
      adapter.listAgentsImpl = async () => ({
        items: [
          {
            agentId: listedId,
            name: '',
            summary: '',
            archived: false,
            metadata: { yellowIdempotencyKey: 'fixed-key' },
          },
        ],
      });
      const sent = delegate(deps, baseArgs());
      if (expected === 'running') {
        await expect(sent).resolves.toMatchObject({ agentId: listedId });
      } else {
        await expect(sent).rejects.toMatchObject({
          appError: { code: 'CURSOR_UNKNOWN_OUTCOME', runId: 'run-launch' },
        });
        expect((await records())['fixed-key']?.agentId).toBeUndefined();
      }
      expect((await records())['fixed-key']).toMatchObject({
        runId: 'run-launch',
        status: expected,
      });
      await expectReserved();
    }
  );

  it.each([
    [{ status: 'running' }, 'bc-c0de'],
    [{ status: 'unexpected' }, undefined],
  ])(
    'drops wrongly typed SDK fields of a send: %j',
    async (fields, expectedAgent) => {
      const send = async () => ({
        id: 'run-1',
        agentId: expectedAgent ?? 'agent/1',
        requestId: 7,
        git: { branches: [{ repoUrl: 'r', branch: {}, prUrl: 5 }] },
        ...fields,
      });
      vi.mocked(resolveSdk).mockReturnValue({
        Agent: {
          list: async () => ({ items: [] }),
          create: async () => ({ agentId: 'bc-a', send }),
        },
      } as unknown as ReturnType<typeof resolveSdk>);
      const local = { ...deps, adapter: new CursorSdkAdapter(tmpDir) };
      await delegate(local, baseArgs()).catch(() => undefined);
      const { 'fixed-key': record } = await records();
      expect(record).toMatchObject({
        runId: 'run-1',
        status: expectedAgent ? 'running' : 'unknown',
      });
      expect(record?.agentId).toBe(expectedAgent);
      for (const field of ['requestId', 'targetBranch', 'prUrl']) {
        expect(record).not.toHaveProperty(field);
      }
    }
  );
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
        agentId: 'bc-4e50',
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
        agentId: 'bc-4e51',
        status: 'running' as const,
        branches: [],
      };
      state.runs.set(run.id, run);
      return run;
    };
    const result = await delegate(deps, baseArgs());
    expect(result.status).toBe('running');
    expect(result.agentId).toBe('bc-4e51');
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
