/**
 * Async fixed-authority transport unit coverage. Uses short inline
 * `node -e` scripts and a controlled child for signal races, never a real
 * engine. Deep protocol-shaped behavior (version/capabilities/run
 * event streams) is covered in runtime-protocol.test.ts via the portable
 * fake fixture.
 */
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { PassThrough } from 'node:stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoalEngineError } from '../src/errors.js';
import {
  buildChildEnv,
  createOperationScratchDir,
  spawnProtocolChild,
  type ProtocolChildLimits,
} from '../src/provider-process.js';

const spawned = vi.hoisted(() => ({
  last: undefined as ChildProcess | undefined,
  next: undefined as ChildProcess | undefined,
}));
vi.mock('node:child_process', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:child_process')>();
  const spawn = (...args: Parameters<typeof real.spawn>): ChildProcess => {
    const child = spawned.next ?? real.spawn(...args);
    spawned.next = undefined;
    spawned.last = child;
    return child;
  };
  return { ...real, spawn };
});

const GENEROUS_LIMITS: ProtocolChildLimits = {
  maxStdoutBytes: 1_048_576,
  maxStderrBytes: 1_048_576,
};

function farFutureDeadline(): number {
  return Date.now() + 60_000;
}

function neverAbortingSignal(): AbortSignal {
  return new AbortController().signal;
}

describe('spawnProtocolChild', () => {
  it('resolves with buffered stdout/stderr on a clean exit', async () => {
    const result = await spawnProtocolChild({
      bin: process.execPath,
      argv: [
        '-e',
        "process.stdout.write('out'); process.stderr.write('err'); process.exit(0)",
      ],
      env: process.env,
      deadlineAt: farFutureDeadline(),
      signal: neverAbortingSignal(),
      limits: GENEROUS_LIMITS,
    });
    expect(result.exitCode).toBe(0);
    expect(result.signal).toBeNull();
    expect(result.stdout.toString('utf8')).toBe('out');
    expect(result.stderr.toString('utf8')).toBe('err');
    expect(result.forcedKill).toBe(false);
    expect(result.localCause).toBeUndefined();
  });

  it('streams stdout to onStdout and never buffers it', async () => {
    const chunks: Buffer[] = [];
    const result = await spawnProtocolChild({
      bin: process.execPath,
      argv: ['-e', "process.stdout.write('hello-stream'); process.exit(0)"],
      env: process.env,
      deadlineAt: farFutureDeadline(),
      signal: neverAbortingSignal(),
      limits: GENEROUS_LIMITS,
      onStdout: (chunk) => chunks.push(chunk),
    });
    expect(Buffer.concat(chunks).toString('utf8')).toBe('hello-stream');
    expect(result.stdout.length).toBe(0);
  });

  it('kills and rejects with GOAL_PROTOCOL_TRANSPORT on stdout overflow', async () => {
    await expect(
      spawnProtocolChild({
        bin: process.execPath,
        argv: ['-e', "process.stdout.write('x'.repeat(1000))"],
        env: process.env,
        deadlineAt: farFutureDeadline(),
        signal: neverAbortingSignal(),
        limits: { maxStdoutBytes: 10, maxStderrBytes: 1024 },
      })
    ).rejects.toMatchObject({ code: 'GOAL_PROTOCOL_TRANSPORT' });
  });

  it('kills and rejects with GOAL_PROTOCOL_TRANSPORT on stderr overflow', async () => {
    await expect(
      spawnProtocolChild({
        bin: process.execPath,
        argv: ['-e', "process.stderr.write('x'.repeat(1000))"],
        env: process.env,
        deadlineAt: farFutureDeadline(),
        signal: neverAbortingSignal(),
        limits: { maxStdoutBytes: 1024, maxStderrBytes: 10 },
      })
    ).rejects.toMatchObject({ code: 'GOAL_PROTOCOL_TRANSPORT' });
  });

  it('propagates a thrown onStdout error and kills the child', async () => {
    const boom = new GoalEngineError('GOAL_PROTOCOL_INVALID', 'bad record');
    await expect(
      spawnProtocolChild({
        bin: process.execPath,
        argv: [
          '-e',
          "process.stdout.write('a\\n'); setTimeout(() => process.stdout.write('b\\n'), 20); setTimeout(() => process.exit(0), 2000)",
        ],
        env: process.env,
        deadlineAt: farFutureDeadline(),
        signal: neverAbortingSignal(),
        limits: GENEROUS_LIMITS,
        onStdout: () => {
          throw boom;
        },
      })
    ).rejects.toBe(boom);
  });

  // Each child proves it reached its own end by writing a marker file.
  describe('with onOutputFailure', () => {
    let dir: string;
    let marker: string;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yellow-goal-output-'));
      marker = path.join(dir, 'end');
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    const end = "require('fs').writeFileSync(process.argv[1], ";
    const spawn = (
      script: string,
      extra: Partial<Parameters<typeof spawnProtocolChild>[0]>
    ) =>
      spawnProtocolChild({
        bin: process.execPath,
        argv: ['-e', script, marker],
        env: process.env,
        deadlineAt: farFutureDeadline(),
        signal: neverAbortingSignal(),
        limits: GENEROUS_LIMITS,
        ...extra,
      });
    const reject = (): never => {
      throw new GoalEngineError('GOAL_PROTOCOL_INVALID', 'bad record');
    };

    it('lets the child finish, reports the first failure once and keeps draining', async () => {
      let chunks = 0;
      const original = new GoalEngineError(
        'GOAL_PROTOCOL_INVALID',
        'bad record'
      );
      await expect(
        spawn(
          `process.stdout.write('a\\n'); setTimeout(() => process.stdout.write('b'.repeat(4e6), () => { ${end}'finished'); process.exit(0); }), 100)`,
          {
            onStdout: () => {
              chunks += 1;
              throw original;
            },
            onOutputFailure: () => 'finish',
          }
        )
      ).rejects.toMatchObject({
        code: 'GOAL_PROTOCOL_INVALID',
        cause: original,
        message: expect.stringMatching(/^bad record; .*\(exit 0\)$/),
      });
      expect(chunks).toBe(1);
      expect(fs.readFileSync(marker, 'utf8')).toBe('finished');
    });

    it.each(['stdout', 'stderr'])(
      'lets the child finish after a %s byte overflow',
      async (stream) => {
        await expect(
          spawn(
            `process.${stream}.write('a'.repeat(5000)); setTimeout(() => { ${end}'finished'); process.exit(0); }, 100)`,
            {
              limits: { maxStdoutBytes: 100, maxStderrBytes: 100 },
              onOutputFailure: () => 'finish',
            }
          )
        ).rejects.toMatchObject({
          code: 'GOAL_PROTOCOL_TRANSPORT',
          engineStderr:
            stream === 'stderr'
              ? expect.stringMatching(/^\[withheld/)
              : undefined,
        });
        expect(fs.readFileSync(marker, 'utf8')).toBe('finished');
      }
    );

    it.each([
      ['early words\n', 'RUN_WORKER_FAILED: the worker run failed'],
      ['Z'.repeat(20_000) + '\n', 'RUN_WORKER_FAILED: the worker run failed'],
      ['no line end ', '[withheld: not a known engine error]'],
    ])('reports the error that ends stderr (%#)', async (early, expected) => {
      const err: unknown = await spawn(
        `process.stderr.write(${JSON.stringify(early)});
         process.stdout.write('a\\n');
         const message = 'the engine key ' + process.env.ANTHROPIC_API_KEY;
         const line = JSON.stringify({ error: { code: 'RUN_WORKER_FAILED', message } });
         setTimeout(() => process.stderr.write(line + '\\n'), 100)`,
        {
          env: { ...process.env, ANTHROPIC_API_KEY: 'plain-test-key' },
          onStdout: reject,
          onOutputFailure: () => 'finish',
        }
      ).catch((error: unknown) => error);
      expect(err).toMatchObject({ engineStderr: expected });
    });

    it('stops the child with SIGTERM and waits for its cleanup', async () => {
      await expect(
        spawn(
          `process.on('SIGTERM', () => setTimeout(() => { ${end}'stopped'); process.exit(1); }, 100)); process.stdout.write('a\\n'); setTimeout(() => {}, 20000)`,
          { onStdout: reject, onOutputFailure: () => 'stop' }
        )
      ).rejects.toMatchObject({ code: 'GOAL_PROTOCOL_INVALID' });
      expect(fs.readFileSync(marker, 'utf8')).toBe('stopped');
    });

    it.each([
      ['before', undefined, 'GOAL_PROTOCOL_TRANSPORT', /^stdout stream error/],
      ['after', reject, 'GOAL_PROTOCOL_INVALID', /^bad record/],
    ])(
      'stops the child when stdout is lost %s a rejection',
      async (_when, onStdout, code, message) => {
        const run = spawn(
          `process.on('SIGTERM', () => { ${end}'stopped'); process.exit(1); }); process.stdout.write('a\\n'); setTimeout(() => {}, 20000)`,
          {
            onStdout: onStdout ?? ((): void => {}),
            onOutputFailure: () => 'finish',
          }
        );
        const { stdout } = spawned.last as ChildProcess;
        stdout?.once('data', () => stdout.destroy(new Error('pipe gone')));
        await expect(run).rejects.toMatchObject({
          code,
          message: expect.stringMatching(message),
        });
        expect(fs.readFileSync(marker, 'utf8')).toBe('stopped');
      }
    );

    it('settles when a descendant outlives the child and holds its pipes', async () => {
      const started = Date.now();
      await expect(
        spawn(
          "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 12000)'], { stdio: 'inherit' }); c.unref(); process.stdout.write('a\\n'); setTimeout(() => process.exit(0), 200)",
          { onStdout: reject, onOutputFailure: () => 'finish' }
        )
      ).rejects.toMatchObject({
        message: expect.stringMatching(/^bad record; .*\(exit 0\)$/),
      });
      expect(Date.now() - started).toBeLessThan(8000);
    }, 15_000);

    it('kills a child that ignores SIGTERM after killGraceMs', async () => {
      await expect(
        spawn(
          "process.on('SIGTERM', () => {}); process.stdout.write('a\\n'); setTimeout(() => {}, 20000)",
          {
            onStdout: reject,
            onOutputFailure: () => 'stop',
            killGraceMs: 200,
          }
        )
      ).rejects.toMatchObject({
        message: expect.stringContaining('SIGKILL'),
      });
    });

    it('still honours the deadline while the child finishes', async () => {
      await expect(
        spawn("process.stdout.write('a\\n'); setTimeout(() => {}, 20000)", {
          deadlineAt: Date.now() + 2000,
          onStdout: reject,
          onOutputFailure: () => 'finish',
        })
      ).rejects.toMatchObject({
        code: 'GOAL_PROTOCOL_INVALID',
        localCause: 'deadline',
      });
    });

    it('still honours a caller cancel while the child finishes', async () => {
      const controller = new AbortController();
      await expect(
        spawn("process.stdout.write('a\\n'); setTimeout(() => {}, 20000)", {
          signal: controller.signal,
          onStdout: reject,
          onOutputFailure: () => {
            setTimeout(() => controller.abort(), 50);
            return 'finish';
          },
        })
      ).rejects.toMatchObject({
        code: 'GOAL_PROTOCOL_INVALID',
        localCause: 'caller-cancelled',
      });
    });
  });

  describe('failed signals', () => {
    const makeChild = () =>
      Object.assign(new EventEmitter(), {
        pid: 123,
        exitCode: null as number | null,
        signalCode: null,
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        kill: vi.fn(() => false),
      });
    let child: ReturnType<typeof makeChild>;
    let controller: AbortController;
    beforeEach(() => {
      vi.useFakeTimers();
      controller = new AbortController();
      child = makeChild();
      spawned.next = child as unknown as ChildProcess;
    });
    afterEach(() => {
      spawned.next = undefined;
      vi.useRealTimers();
    });
    const start = (
      extra: Partial<Parameters<typeof spawnProtocolChild>[0]> = {}
    ) =>
      spawnProtocolChild({
        bin: 'fixture',
        argv: [],
        env: {},
        deadlineAt: Date.now() + 1000,
        signal: controller.signal,
        limits: GENEROUS_LIMITS,
        ...extra,
      });

    it('keeps the first output failure, deadline and spend tap through failed signals', async () => {
      child.kill.mockImplementation(() => {
        child.emit('error', new Error('kill EPERM'));
        return false;
      });
      const tap = vi.fn();
      const validate = vi.fn(() => {
        throw new GoalEngineError('GOAL_PROTOCOL_INVALID', 'bad record');
      });
      const run = start({
        tapStdout: tap,
        onStdout: validate,
        onOutputFailure: () => 'stop',
        killGraceMs: 30_000,
      });
      child.stdout.write('invalid\n');
      vi.advanceTimersByTime(29_999);
      expect(child.kill.mock.calls).toEqual([['SIGTERM']]);
      vi.advanceTimersByTime(1);
      expect(child.kill.mock.calls).toEqual([['SIGTERM'], ['SIGKILL']]);
      const spend = Buffer.from('{"type":"run.spend"}\n');
      child.stdout.write(spend);
      child.stderr.write(
        '{"error":{"code":"RUN_WORKER_FAILED","message":"late"}}\n'
      );
      expect(tap).toHaveBeenLastCalledWith(spend);
      expect(validate).toHaveBeenCalledTimes(1);
      child.emit('close', 1, null);
      await expect(run).rejects.toMatchObject({
        code: 'GOAL_PROTOCOL_INVALID',
        message: expect.stringMatching(/^bad record; .*exit 1/),
        localCause: 'deadline',
        engineStderr: 'RUN_WORKER_FAILED: the worker run failed',
      });
    });

    it('keeps supervising a probe when its immediate SIGKILL throws', async () => {
      child.kill.mockImplementationOnce(() => {
        throw new Error('kill ENOSYS');
      });
      const run = start({ limits: { ...GENEROUS_LIMITS, maxStdoutBytes: 0 } });
      child.stdout.write('x');
      expect(child.kill).toHaveBeenCalledWith('SIGKILL');
      child.stderr.write(
        '{"error":{"code":"RUN_CANCELLED","message":"late"}}\n'
      );
      child.emit('close', 1, null);
      await expect(run).rejects.toMatchObject({
        code: 'GOAL_PROTOCOL_TRANSPORT',
        message: expect.stringContaining('stdout exceeded its byte bound'),
        engineStderr: 'RUN_CANCELLED: the run was cancelled',
      });
    });

    it('listens before an immediate abort and clears escalation on close', async () => {
      controller.abort();
      const onSpawned = vi.fn();
      child.kill.mockImplementation(() => {
        child.emit(
          'error',
          Object.assign(new Error('kill EPERM'), { code: 'EPERM' })
        );
        return false;
      });
      const run = start({ onSpawned });
      expect(onSpawned).toHaveBeenCalledTimes(1);
      child.emit('close', 0, null);
      await expect(run).rejects.toMatchObject({
        code: 'GOAL_PROTOCOL_TRANSPORT',
        message: expect.stringContaining('kill EPERM'),
        localCause: 'caller-cancelled',
      });
      expect(vi.getTimerCount()).toBe(0);
      expect(child.kill.mock.calls).toEqual([['SIGTERM']]);
      expect(() => child.emit('error', new Error('late'))).not.toThrow();
    });

    it.each(['before', 'after'])(
      'bounds inherited pipes when cancellation comes %s exit',
      async (order) => {
        const run = start();
        if (order === 'before') controller.abort();
        child.exitCode = 0;
        child.emit('exit', 0, null);
        if (order === 'after') controller.abort();
        // No close event. The child has exited, but a descendant holds a pipe.
        vi.advanceTimersByTime(1999);
        expect(child.stdout.destroyed).toBe(false);
        vi.advanceTimersByTime(1);
        expect(child.stdout.destroyed).toBe(true);
        expect(child.kill.mock.calls).toEqual(
          order === 'before' ? [['SIGTERM']] : []
        );
        await expect(run).resolves.toMatchObject({
          exitCode: 0,
          localCause: 'caller-cancelled',
        });
      }
    );
  });

  it('redacts a synchronous spawn failure without reporting a start', async () => {
    const onSpawned = vi.fn();
    const promise = spawnProtocolChild({
      bin: 'private-fixture\0invalid',
      argv: [],
      env: {},
      redactionEnv: { PARENT_SECRET: 'private-fixture' },
      deadlineAt: farFutureDeadline(),
      signal: neverAbortingSignal(),
      limits: GENEROUS_LIMITS,
      onSpawned,
    });
    await expect(promise).rejects.toMatchObject({
      code: 'GOAL_PROTOCOL_TRANSPORT',
      message: expect.not.stringContaining('private-fixture'),
      cause: expect.any(TypeError),
    });
    expect(onSpawned).not.toHaveBeenCalled();
  });

  it('does not report a start when the binary cannot be spawned', async () => {
    const onSpawned = vi.fn();
    await expect(
      spawnProtocolChild({
        bin: '/nonexistent/goal-gen',
        argv: [],
        env: process.env,
        deadlineAt: farFutureDeadline(),
        signal: neverAbortingSignal(),
        limits: GENEROUS_LIMITS,
        onSpawned,
      })
    ).rejects.toMatchObject({ code: 'GOAL_ENGINE_MISSING' });
    expect(onSpawned).not.toHaveBeenCalled();
  });

  it('rejects with GOAL_ENGINE_MISSING when the binary does not exist', async () => {
    await expect(
      spawnProtocolChild({
        bin: path.join(os.tmpdir(), 'yellow-goal-does-not-exist-binary'),
        argv: [],
        env: process.env,
        deadlineAt: farFutureDeadline(),
        signal: neverAbortingSignal(),
        limits: GENEROUS_LIMITS,
      })
    ).rejects.toMatchObject({ code: 'GOAL_ENGINE_MISSING' });
  });

  it('rejects with GOAL_ENGINE_UNRUNNABLE for a non-executable binary', async () => {
    if (process.getuid?.() === 0) return; // root ignores the permission bit
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yellow-goal-noexec-'));
    const file = path.join(dir, 'not-executable');
    fs.writeFileSync(file, '#!/bin/sh\nexit 0\n', { mode: 0o600 });
    try {
      await expect(
        spawnProtocolChild({
          bin: file,
          argv: [],
          env: process.env,
          deadlineAt: farFutureDeadline(),
          signal: neverAbortingSignal(),
          limits: GENEROUS_LIMITS,
        })
      ).rejects.toMatchObject({
        code: 'GOAL_ENGINE_UNRUNNABLE',
        message: expect.not.stringContaining(file),
        cause: expect.objectContaining({ code: 'EACCES' }),
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('records caller-cancelled and reports a graceful close when the child cooperates with SIGTERM', async () => {
    const controller = new AbortController();
    const resultPromise = spawnProtocolChild({
      bin: process.execPath,
      argv: [
        '-e',
        "process.on('SIGTERM', () => process.exit(7)); process.stdout.write('ready\\n'); setTimeout(() => {}, 5000)",
      ],
      env: process.env,
      deadlineAt: farFutureDeadline(),
      signal: controller.signal,
      limits: GENEROUS_LIMITS,
      // Abort only once the child has proven its SIGTERM handler is installed.
      onStdout: (chunk) => {
        if (chunk.includes('ready')) controller.abort();
      },
    });
    const result = await resultPromise;
    expect(result.exitCode).toBe(7);
    expect(result.signal).toBeNull();
    expect(result.forcedKill).toBe(false);
    expect(result.localCause).toBe('caller-cancelled');
  });

  it('records deadline as the local cause when the deadline elapses first', async () => {
    let ready = false;
    const resultPromise = spawnProtocolChild({
      bin: process.execPath,
      argv: [
        '-e',
        "process.on('SIGTERM', () => process.exit(9)); process.stdout.write('ready\\n'); setTimeout(() => {}, 5000)",
      ],
      env: process.env,
      // The deadline cannot be gated on readiness (it must fire on its
      // own), so give the child a generous margin to install its handler
      // under parallel-worker load; the readiness flag is asserted after the
      // await so a missed marker is a real test failure.
      deadlineAt: Date.now() + 4000,
      signal: neverAbortingSignal(),
      limits: GENEROUS_LIMITS,
      onStdout: (chunk) => {
        if (chunk.includes('ready')) ready = true;
      },
    });
    const result = await resultPromise;
    expect(ready).toBe(true);
    expect(result.exitCode).toBe(9);
    expect(result.signal).toBeNull();
    expect(result.localCause).toBe('deadline');
  }, 10_000);

  it('escalates to SIGKILL after the grace period when the child ignores SIGTERM', async () => {
    const controller = new AbortController();
    let abortedAt = 0;
    const resultPromise = spawnProtocolChild({
      bin: process.execPath,
      argv: [
        '-e',
        "process.on('SIGTERM', () => {}); process.stdout.write('ready\\n'); setTimeout(() => {}, 20000)",
      ],
      env: process.env,
      deadlineAt: farFutureDeadline(),
      signal: controller.signal,
      limits: GENEROUS_LIMITS,
      // Abort only once the child has proven its ignore-SIGTERM handler is
      // installed; a signal sent earlier would hit the OS default action.
      onStdout: (chunk) => {
        if (chunk.includes('ready') && abortedAt === 0) {
          abortedAt = Date.now();
          controller.abort();
        }
      },
    });
    const result = await resultPromise;
    expect(Date.now() - abortedAt).toBeGreaterThanOrEqual(4900);
    expect(result.forcedKill).toBe(true);
    expect(result.localCause).toBe('caller-cancelled');
    expect(result.signal).not.toBeNull();
  }, 10_000);

  it('settles exactly once with no dangling timers on an unrelated fast exit', async () => {
    const controller = new AbortController();
    const result = await spawnProtocolChild({
      bin: process.execPath,
      argv: ['-e', 'process.exit(0)'],
      env: process.env,
      deadlineAt: farFutureDeadline(),
      signal: controller.signal,
      limits: GENEROUS_LIMITS,
    });
    expect(result.exitCode).toBe(0);
    // If timers/listeners leaked, aborting after settlement would throw or
    // hang; it must be a harmless no-op.
    expect(() => controller.abort()).not.toThrow();
  });
});

describe('buildChildEnv', () => {
  it('allowlists PATH/LANG/LC_ALL and creates a scratch HOME/TMPDIR', () => {
    const scratchDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'yellow-goal-env-')
    );
    try {
      const env = buildChildEnv({
        sourceEnv: {
          PATH: '/usr/bin',
          LANG: 'en_US.UTF-8',
          LC_ALL: 'C',
          ANTHROPIC_API_KEY: 'sk-secret',
          CLAUDE_CODE_OAUTH_TOKEN: 'oauth-secret',
          OPENAI_API_KEY: 'openai-secret',
          CODEX_API_KEY: 'codex-secret',
          GH_TOKEN: 'gh-secret',
          GITHUB_TOKEN: 'gh-secret-2',
          NPM_TOKEN: 'npm-secret',
          NODE_AUTH_TOKEN: 'node-secret',
          NODE_OPTIONS: '--some-real-option',
        },
        scratchDir,
      });
      expect(env['PATH']).toBe('/usr/bin');
      expect(env['LANG']).toBe('en_US.UTF-8');
      expect(env['LC_ALL']).toBe('C');
      expect(env['HOME']).toBe(path.join(scratchDir, 'home'));
      expect(env['TMPDIR']).toBe(path.join(scratchDir, 'tmp'));
      expect(env['XDG_CONFIG_HOME']).toBe(
        path.join(scratchDir, 'home', '.config')
      );
      expect(env['XDG_CACHE_HOME']).toBe(
        path.join(scratchDir, 'home', '.cache')
      );
      expect(fs.existsSync(env['HOME'] as string)).toBe(true);
      expect(fs.existsSync(env['TMPDIR'] as string)).toBe(true);
      for (const key of [
        'ANTHROPIC_API_KEY',
        'CLAUDE_CODE_OAUTH_TOKEN',
        'OPENAI_API_KEY',
        'CODEX_API_KEY',
        'GH_TOKEN',
        'GITHUB_TOKEN',
        'NPM_TOKEN',
        'NODE_AUTH_TOKEN',
        'NODE_OPTIONS',
      ]) {
        expect(env[key]).toBeUndefined();
      }
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  });

  it('applies childEnvOverride as a test-only injection seam', () => {
    const scratchDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'yellow-goal-env-override-')
    );
    try {
      const env = buildChildEnv({
        sourceEnv: { PATH: '/usr/bin' },
        scratchDir,
        childEnvOverride: {
          NODE_OPTIONS: '--import=file:///fixture.mjs',
          FAKE_PROVIDER_MODE: 'ok',
        },
      });
      expect(env['NODE_OPTIONS']).toBe('--import=file:///fixture.mjs');
      expect(env['FAKE_PROVIDER_MODE']).toBe('ok');
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  });

  it('forwards operator HOME and XDG_STATE_HOME, and the API key only for api-key', () => {
    const scratchDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'yellow-goal-env-real-')
    );
    const operatorHome = path.join(scratchDir, 'operator-home');
    const operatorState = path.join(scratchDir, 'operator-state');
    try {
      const shared = {
        PATH: '/usr/bin',
        HOME: operatorHome,
        XDG_STATE_HOME: operatorState,
        ANTHROPIC_API_KEY: 'test-api-key',
        GH_TOKEN: 'gh-secret',
      };
      const subscription = buildChildEnv({
        sourceEnv: shared,
        scratchDir,
        realRunAuthMode: 'subscription',
      });
      expect(subscription['HOME']).toBe(operatorHome);
      expect(subscription['XDG_STATE_HOME']).toBe(operatorState);
      expect(subscription['ANTHROPIC_API_KEY']).toBeUndefined();
      expect(subscription['GH_TOKEN']).toBeUndefined();
      expect(subscription['TMPDIR']).toBe(path.join(scratchDir, 'tmp'));

      const apiKey = buildChildEnv({
        sourceEnv: shared,
        scratchDir,
        realRunAuthMode: 'api-key',
      });
      expect(apiKey['HOME']).toBe(operatorHome);
      expect(apiKey['XDG_STATE_HOME']).toBe(operatorState);
      expect(apiKey['ANTHROPIC_API_KEY']).toBe('test-api-key');
      expect(apiKey['GH_TOKEN']).toBeUndefined();
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  });

  it('forwards USERPROFILE and uses it as the HOME fallback on real runs', () => {
    const scratchDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'yellow-goal-env-userprofile-')
    );
    const operatorProfile = path.join(scratchDir, 'operator-profile');
    try {
      const env = buildChildEnv({
        sourceEnv: {
          PATH: '/usr/bin',
          USERPROFILE: operatorProfile,
        },
        scratchDir,
        realRunAuthMode: 'subscription',
      });
      expect(env['USERPROFILE']).toBe(operatorProfile);
      expect(env['HOME']).toBe(operatorProfile);
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  });

  it('omits LANG/LC_ALL when absent from the source environment', () => {
    const scratchDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'yellow-goal-env-nolang-')
    );
    try {
      const env = buildChildEnv({
        sourceEnv: { PATH: '/usr/bin' },
        scratchDir,
      });
      expect('LANG' in env).toBe(false);
      expect('LC_ALL' in env).toBe(false);
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  });
});

describe('createOperationScratchDir', () => {
  it('honors GOAL_GEN_SCRATCH when set', () => {
    const pinned = fs.mkdtempSync(
      path.join(os.tmpdir(), 'yellow-goal-pinned-scratch-')
    );
    try {
      expect(createOperationScratchDir({ GOAL_GEN_SCRATCH: pinned })).toEqual({
        path: pinned,
        owned: false,
      });
    } finally {
      fs.rmSync(pinned, { recursive: true, force: true });
    }
  });

  it('creates a fresh directory per call when unset', () => {
    const a = createOperationScratchDir({});
    const b = createOperationScratchDir({});
    try {
      expect(a.owned).toBe(true);
      expect(b.owned).toBe(true);
      expect(a.path).not.toBe(b.path);
      expect(fs.existsSync(a.path)).toBe(true);
      expect(fs.existsSync(b.path)).toBe(true);
    } finally {
      fs.rmSync(a.path, { recursive: true, force: true });
      fs.rmSync(b.path, { recursive: true, force: true });
    }
  });
});
