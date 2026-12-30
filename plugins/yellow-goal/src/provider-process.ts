/**
 * Async fixed-authority process transport for Provider Protocol v1 probes
 * and runs. One child at a time; the caller owns a single AbortController
 * and one absolute deadline shared across every phase. This module only
 * mechanically spawns/kills/collects — protocol interpretation (JSON
 * shape, terminal agreement) lives in provider-protocol.ts and runtime.ts.
 */
import { spawn as spawnChild, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  GoalEngineError,
  STDERR_TAIL_BYTES,
  describeEngineStderr,
  redactSecrets,
} from './errors.js';

const SIGKILL_GRACE_MS = 5000;
/**
 * An approved run needs longer after SIGTERM: the engine gives its own worker
 * and check process groups 5 s before SIGKILL, then records spend and rolls
 * back an unfinished candidate. Killing it at 5 s can orphan those groups.
 */
export const APPROVED_RUN_SIGKILL_GRACE_MS = 30_000;

/** How long a surviving descendant may hold the pipes open after the child
 *  itself ended with a pending failure or cancellation. */
const PIPE_DRAIN_MS = 2000;

export interface ProtocolChildResult {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: Buffer;
  readonly stderr: Buffer;
  readonly localCause?: 'caller-cancelled' | 'deadline';
  readonly forcedKill: boolean;
}

export interface ProtocolChildLimits {
  readonly maxStdoutBytes: number;
  readonly maxStderrBytes: number;
}

export interface SpawnProtocolChildOptions {
  readonly bin: string;
  readonly argv: readonly string[];
  readonly cwd?: string;
  readonly env: NodeJS.ProcessEnv;
  /** Environment for diagnostics only. Includes parent and child credentials. */
  readonly redactionEnv?: NodeJS.ProcessEnv;
  /** Absolute epoch ms; this child's own cancellation race, not a fresh one. */
  readonly deadlineAt: number;
  readonly signal: AbortSignal;
  readonly limits: ProtocolChildLimits;
  /** Called once if the child process starts, before any of its output. */
  readonly onSpawned?: () => void;
  /** When supplied, stdout chunks are streamed here and never buffered. */
  readonly onStdout?: (chunk: Buffer) => void;
  /** Sees every stdout chunk, also after an output failure. Must not throw. */
  readonly tapStdout?: (chunk: Buffer) => void;
  /** Delay between SIGTERM and SIGKILL; defaults to {@link SIGKILL_GRACE_MS}. */
  readonly killGraceMs?: number;
  /**
   * When supplied, an output failure (a thrown `onStdout`, a stream error or
   * a byte-bound overflow) no longer SIGKILLs the child. Later stdout reaches
   * only `tapStdout`, and only the end of stderr is kept. The promise rejects
   * with that failure and what stderr reports once the child closes, or
   * {@link PIPE_DRAIN_MS} after it exits. `finish` leaves the child running
   * under the same deadline and abort signal; `stop` sends SIGTERM first.
   * Asked again after each later stdout chunk until a stop is requested,
   * so a run left to finish can still be stopped. A stdout read error always
   * sends SIGTERM because later output can no longer be watched.
   */
  readonly onOutputFailure?: () => 'finish' | 'stop';
}

function mapSpawnError(
  error: unknown,
  env: NodeJS.ProcessEnv
): GoalEngineError {
  if (error instanceof Error && 'code' in error) {
    if (error.code === 'ENOENT') {
      return new GoalEngineError(
        'GOAL_ENGINE_MISSING',
        `protocol engine binary not found (${redactSecrets(error.message, env)})`,
        { cause: error }
      );
    }
    if (error.code === 'EACCES' || error.code === 'EPERM') {
      return new GoalEngineError(
        'GOAL_ENGINE_UNRUNNABLE',
        `protocol engine binary could not be executed (${error.code})`,
        { cause: error }
      );
    }
  }
  return GoalEngineError.unexpected(
    'GOAL_PROTOCOL_TRANSPORT',
    error,
    env,
    'protocol child spawn error: '
  );
}

/**
 * Spawn one protocol child under one shared abort signal and one absolute
 * deadline. Cancellation (either the signal firing or the deadline
 * elapsing) is recorded as a local cause before SIGTERM; a child that
 * ignores SIGTERM for `killGraceMs` (default {@link SIGKILL_GRACE_MS}) is
 * escalated to SIGKILL. Spawn failures reject immediately. Without
 * `onOutputFailure`, a rejected stream also rejects immediately if SIGKILL
 * was sent. A failed signal leaves the child under supervision. Report the
 * first failure on `close`, or {@link PIPE_DRAIN_MS} after the child exits if a
 * descendant still holds its pipes. Every timer and every active listener is
 * released at settlement; only inert no-op `error` guards stay attached so a
 * late pipe or kill() error after settlement can never surface as an
 * unhandled event.
 */
export function spawnProtocolChild(
  opts: SpawnProtocolChildOptions
): Promise<ProtocolChildResult> {
  return new Promise((resolve, reject) => {
    const redactionEnv = opts.redactionEnv ?? opts.env;
    let child: ChildProcess;
    try {
      child = spawnChild(opts.bin, [...opts.argv], {
        cwd: opts.cwd,
        env: opts.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
        windowsHide: true,
      });
    } catch (error) {
      reject(mapSpawnError(error, redactionEnv));
      return;
    }

    if (child.pid !== undefined) opts.onSpawned?.();

    let settled = false;
    let localCause: 'caller-cancelled' | 'deadline' | undefined;
    let forcedKill = false;
    let pendingFailure: GoalEngineError | undefined;
    let sigkillTimer: NodeJS.Timeout | undefined;
    let deadlineTimer: NodeJS.Timeout | undefined;
    let drainTimer: NodeJS.Timeout | undefined;
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;

    const clearTimers = (): void => {
      if (sigkillTimer !== undefined) clearTimeout(sigkillTimer);
      if (deadlineTimer !== undefined) clearTimeout(deadlineTimer);
      if (drainTimer !== undefined) clearTimeout(drainTimer);
      sigkillTimer = undefined;
      deadlineTimer = undefined;
      drainTimer = undefined;
    };

    const swallow = (): void => {
      // Late errors after settlement (a pipe closing under SIGKILL, or a
      // kill() failure event) must never surface as an unhandled 'error'.
    };
    const removeListeners = (): void => {
      child.stdout?.off('data', onStdoutData);
      child.stderr?.off('data', onStderrData);
      child.stdout?.off('error', onStdoutError);
      child.stderr?.off('error', onStderrError);
      child.off('error', onChildError);
      child.off('exit', boundDrain);
      child.off('close', onClose);
      child.stdout?.on('error', swallow);
      child.stderr?.on('error', swallow);
      child.on('error', swallow);
      opts.signal.removeEventListener('abort', onAbort);
    };

    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimers();
      removeListeners();
      action();
    };

    function sendSignal(signal: 'SIGTERM' | 'SIGKILL'): boolean {
      if (
        child.pid === undefined ||
        child.exitCode !== null ||
        child.signalCode !== null
      )
        return false;
      try {
        return child.kill(signal);
      } catch (error) {
        onChildError(error);
        return false;
      }
    }

    function killSigkill(): boolean {
      forcedKill = sendSignal('SIGKILL');
      return forcedKill;
    }

    function beginCancellation(cause: 'caller-cancelled' | 'deadline'): void {
      if (localCause !== undefined) return;
      localCause = cause;
      terminate();
    }

    function terminate(): void {
      if (sigkillTimer !== undefined) return;
      // The child can already be gone while a descendant holds the pipes.
      if (!sendSignal('SIGTERM')) boundDrain();
      if (settled || drainTimer !== undefined) return;
      sigkillTimer = setTimeout(
        killSigkill,
        opts.killGraceMs ?? SIGKILL_GRACE_MS
      );
    }

    function onAbort(): void {
      beginCancellation('caller-cancelled');
    }

    function stopIfAsked(): void {
      if (opts.onOutputFailure?.() === 'stop') terminate();
    }

    /** `close` waits for every holder of the pipes; `exit` only for the child. */
    function boundDrain(): void {
      const { exitCode, signalCode } = child;
      if (exitCode === null && signalCode === null) return;
      if (pendingFailure === undefined && localCause === undefined) return;
      if (drainTimer !== undefined || settled) return;
      drainTimer = setTimeout(() => {
        onClose(exitCode, signalCode);
        child.stdout?.destroy();
        child.stderr?.destroy();
      }, PIPE_DRAIN_MS);
    }

    function failOutput(err: unknown): void {
      if (pendingFailure !== undefined) return;
      const failure =
        err instanceof GoalEngineError
          ? err
          : GoalEngineError.unexpected(
              'GOAL_PROTOCOL_TRANSPORT',
              err,
              redactionEnv
            );
      // kill() can synchronously emit 'error'. Record the original failure first.
      pendingFailure = failure;
      if (opts.onOutputFailure === undefined && killSigkill()) {
        finish(() => reject(failure));
        return;
      }
      stopIfAsked();
      boundDrain();
    }

    function onChildError(error: unknown): void {
      if (child.pid === undefined) {
        finish(() => reject(mapSpawnError(error, redactionEnv)));
        return;
      }
      // A failed kill says nothing about completion. Keep the deadline, grace
      // timer and spend tap alive. Only exit can start the pipe-drain limit.
      if (pendingFailure === undefined) {
        pendingFailure = GoalEngineError.unexpected(
          'GOAL_PROTOCOL_TRANSPORT',
          error,
          redactionEnv,
          'protocol child error: '
        );
      }
      boundDrain();
    }
    const onStdoutData = (chunk: Buffer): void => {
      if (settled) return;
      opts.tapStdout?.(chunk);
      if (pendingFailure !== undefined) {
        if (sigkillTimer === undefined) stopIfAsked();
        return;
      }
      stdoutBytes += chunk.length;
      if (stdoutBytes > opts.limits.maxStdoutBytes) {
        failOutput(
          new GoalEngineError(
            'GOAL_PROTOCOL_TRANSPORT',
            'stdout exceeded its byte bound'
          )
        );
        return;
      }
      if (opts.onStdout !== undefined) {
        try {
          opts.onStdout(chunk);
        } catch (err) {
          failOutput(err);
        }
      } else {
        stdoutChunks.push(chunk);
      }
    };
    const onStderrData = (chunk: Buffer): void => {
      if (settled) return;
      if (pendingFailure !== undefined) {
        const all = Buffer.concat([...stderrChunks, chunk]);
        stderrChunks.splice(
          0,
          stderrChunks.length,
          all.subarray(-STDERR_TAIL_BYTES)
        );
        return;
      }
      stderrBytes += chunk.length;
      if (stderrBytes > opts.limits.maxStderrBytes) {
        stderrChunks.push(chunk);
        failOutput(
          new GoalEngineError(
            'GOAL_PROTOCOL_TRANSPORT',
            'stderr exceeded its byte bound'
          )
        );
        return;
      }
      stderrChunks.push(chunk);
    };
    const onStdoutError = (error: Error): void => {
      failOutput(
        GoalEngineError.unexpected(
          'GOAL_PROTOCOL_TRANSPORT',
          error,
          redactionEnv,
          'stdout stream error: '
        )
      );
      if (!settled) terminate();
    };
    const onStderrError = (error: Error): void => {
      failOutput(
        GoalEngineError.unexpected(
          'GOAL_PROTOCOL_TRANSPORT',
          error,
          redactionEnv,
          'stderr stream error: '
        )
      );
    };
    const onClose = (
      code: number | null,
      signal: NodeJS.Signals | null
    ): void => {
      const failure = pendingFailure;
      if (failure !== undefined) {
        const end = signal ?? `exit ${String(code)}`;
        finish(() =>
          reject(
            new GoalEngineError(
              failure.code,
              `${failure.message}; later output was discarded until the engine ended (${end})`,
              {
                cause: GoalEngineError.originalCause(failure),
                localCause,
                engineStderr: describeEngineStderr(Buffer.concat(stderrChunks)),
              }
            )
          )
        );
        return;
      }
      finish(() =>
        resolve({
          exitCode: code,
          signal,
          stdout: Buffer.concat(stdoutChunks),
          stderr: Buffer.concat(stderrChunks),
          ...(localCause !== undefined ? { localCause } : {}),
          forcedKill,
        })
      );
    };

    child.on('error', onChildError);
    child.stdout?.on('data', onStdoutData);
    child.stderr?.on('data', onStderrData);
    child.stdout?.on('error', onStdoutError);
    child.stderr?.on('error', onStderrError);
    child.on('exit', boundDrain);
    child.on('close', onClose);

    // A pre-aborted call can signal the child immediately. Listen first.
    opts.signal.addEventListener('abort', onAbort);
    deadlineTimer = setTimeout(
      () => beginCancellation('deadline'),
      Math.max(0, opts.deadlineAt - Date.now())
    );
    if (opts.signal.aborted) onAbort();
  });
}

export interface ChildEnvInput {
  readonly sourceEnv: NodeJS.ProcessEnv;
  readonly scratchDir: string;
  /** Test-only injection seam (e.g. a NODE_OPTIONS preload); production
   *  callers never set this. */
  readonly childEnvOverride?: NodeJS.ProcessEnv;
  /**
   * Real-run only. Stub children stay credential-free. A real run must see
   * the operator HOME (subscription credentials and `os.homedir()`; on
   * Windows, `USERPROFILE` is forwarded and used as the HOME fallback),
   * the operator `XDG_STATE_HOME` (approval consumption markers), and
   * `ANTHROPIC_API_KEY` only when `--auth-mode` is `api-key`.
   */
  readonly realRunAuthMode?: 'subscription' | 'api-key';
}

function copyNonEmpty(
  env: NodeJS.ProcessEnv,
  source: NodeJS.ProcessEnv,
  key: string
): void {
  const value = source[key];
  if (typeof value === 'string' && value.length > 0) env[key] = value;
}

/**
 * Allowlisted child environment. Stub runs (no `realRunAuthMode`) get PATH,
 * LANG/LC_ALL when present, and a disposable HOME/TMPDIR/XDG_CONFIG_HOME/
 * XDG_CACHE_HOME under `scratchDir`. Ambient provider credentials and
 * NODE_OPTIONS are never forwarded from `sourceEnv`.
 *
 * A real run keeps the disposable TMPDIR and XDG config/cache, and instead
 * forwards the operator HOME (and USERPROFILE, with USERPROFILE as the
 * HOME fallback) and XDG_STATE_HOME so the engine's consumption marker
 * and the subscription credential directory survive scratch cleanup.
 * `ANTHROPIC_API_KEY` is copied only when `--auth-mode` is `api-key`.
 */
export function buildChildEnv(input: ChildEnvInput): NodeJS.ProcessEnv {
  const { sourceEnv, scratchDir, childEnvOverride, realRunAuthMode } = input;
  const home = join(scratchDir, 'home');
  const tmp = join(scratchDir, 'tmp');
  mkdirSync(home, { recursive: true });
  mkdirSync(tmp, { recursive: true });

  const env: NodeJS.ProcessEnv = {
    PATH: sourceEnv['PATH'] ?? '',
    TMPDIR: tmp,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
  };
  if (realRunAuthMode === undefined) {
    env['HOME'] = home;
  } else {
    copyNonEmpty(env, sourceEnv, 'HOME');
    copyNonEmpty(env, sourceEnv, 'USERPROFILE');
    if (env['HOME'] === undefined && env['USERPROFILE'] !== undefined) {
      env['HOME'] = env['USERPROFILE'];
    }
    copyNonEmpty(env, sourceEnv, 'XDG_STATE_HOME');
    if (realRunAuthMode === 'api-key') {
      copyNonEmpty(env, sourceEnv, 'ANTHROPIC_API_KEY');
    }
  }
  const lang = sourceEnv['LANG'];
  if (lang !== undefined) env['LANG'] = lang;
  const lcAll = sourceEnv['LC_ALL'];
  if (lcAll !== undefined) env['LC_ALL'] = lcAll;

  if (childEnvOverride !== undefined) {
    for (const [key, value] of Object.entries(childEnvOverride)) {
      if (value !== undefined) env[key] = value;
    }
  }
  return env;
}

/**
 * One scratch directory per operation (shared HOME/TMPDIR base across every
 * phase of a single `runStub` lifecycle). `GOAL_GEN_SCRATCH` lets tests pin
 * a directory they control instead of a fresh `mkdtemp`; the returned
 * `owned` flag is the single source of truth for whether the caller may
 * delete it afterwards.
 */
export interface OperationScratch {
  readonly path: string;
  readonly owned: boolean;
}

export function createOperationScratchDir(
  env: NodeJS.ProcessEnv
): OperationScratch {
  const override = env['GOAL_GEN_SCRATCH'];
  if (typeof override === 'string' && override.length > 0) {
    return { path: override, owned: false };
  }
  return { path: mkdtempSync(join(tmpdir(), 'yellow-goal-op-')), owned: true };
}
