"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APPROVED_RUN_SIGKILL_GRACE_MS = void 0;
exports.spawnProtocolChild = spawnProtocolChild;
exports.buildChildEnv = buildChildEnv;
exports.createOperationScratchDir = createOperationScratchDir;
/**
 * Async fixed-authority process transport for Provider Protocol v1 probes
 * and runs. One child at a time; the caller owns a single AbortController
 * and one absolute deadline shared across every phase. This module only
 * mechanically spawns/kills/collects — protocol interpretation (JSON
 * shape, terminal agreement) lives in provider-protocol.ts and runtime.ts.
 */
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const errors_js_1 = require("./errors.js");
const SIGKILL_GRACE_MS = 5000;
/**
 * An approved run needs longer after SIGTERM: the engine gives its own worker
 * and check process groups 5 s before SIGKILL, then records spend and rolls
 * back an unfinished candidate. Killing it at 5 s can orphan those groups.
 */
exports.APPROVED_RUN_SIGKILL_GRACE_MS = 30_000;
/** How long a surviving descendant may hold the pipes open after the child
 *  itself ended with a pending failure or cancellation. */
const PIPE_DRAIN_MS = 2000;
function mapSpawnError(error, env) {
    if (error instanceof Error && 'code' in error) {
        if (error.code === 'ENOENT') {
            return new errors_js_1.GoalEngineError('GOAL_ENGINE_MISSING', `protocol engine binary not found (${(0, errors_js_1.redactSecrets)(error.message, env)})`, { cause: error });
        }
        if (error.code === 'EACCES' || error.code === 'EPERM') {
            return new errors_js_1.GoalEngineError('GOAL_ENGINE_UNRUNNABLE', `protocol engine binary could not be executed (${error.code})`, { cause: error });
        }
    }
    return errors_js_1.GoalEngineError.unexpected('GOAL_PROTOCOL_TRANSPORT', error, env, 'protocol child spawn error: ');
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
function spawnProtocolChild(opts) {
    return new Promise((resolve, reject) => {
        const redactionEnv = opts.redactionEnv ?? opts.env;
        let child;
        try {
            child = (0, node_child_process_1.spawn)(opts.bin, [...opts.argv], {
                cwd: opts.cwd,
                env: opts.env,
                stdio: ['ignore', 'pipe', 'pipe'],
                shell: false,
                windowsHide: true,
            });
        }
        catch (error) {
            reject(mapSpawnError(error, redactionEnv));
            return;
        }
        if (child.pid !== undefined)
            opts.onSpawned?.();
        let settled = false;
        let localCause;
        let forcedKill = false;
        let pendingFailure;
        let sigkillTimer;
        let deadlineTimer;
        let drainTimer;
        const stdoutChunks = [];
        const stderrChunks = [];
        let stdoutBytes = 0;
        let stderrBytes = 0;
        const clearTimers = () => {
            if (sigkillTimer !== undefined)
                clearTimeout(sigkillTimer);
            if (deadlineTimer !== undefined)
                clearTimeout(deadlineTimer);
            if (drainTimer !== undefined)
                clearTimeout(drainTimer);
            sigkillTimer = undefined;
            deadlineTimer = undefined;
            drainTimer = undefined;
        };
        const swallow = () => {
            // Late errors after settlement (a pipe closing under SIGKILL, or a
            // kill() failure event) must never surface as an unhandled 'error'.
        };
        const removeListeners = () => {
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
        const finish = (action) => {
            if (settled)
                return;
            settled = true;
            clearTimers();
            removeListeners();
            action();
        };
        function sendSignal(signal) {
            if (child.pid === undefined ||
                child.exitCode !== null ||
                child.signalCode !== null)
                return false;
            try {
                return child.kill(signal);
            }
            catch (error) {
                onChildError(error);
                return false;
            }
        }
        function killSigkill() {
            forcedKill = sendSignal('SIGKILL');
            return forcedKill;
        }
        function beginCancellation(cause) {
            if (localCause !== undefined)
                return;
            localCause = cause;
            terminate();
        }
        function terminate() {
            if (sigkillTimer !== undefined)
                return;
            // The child can already be gone while a descendant holds the pipes.
            if (!sendSignal('SIGTERM'))
                boundDrain();
            if (settled || drainTimer !== undefined)
                return;
            sigkillTimer = setTimeout(killSigkill, opts.killGraceMs ?? SIGKILL_GRACE_MS);
        }
        function onAbort() {
            beginCancellation('caller-cancelled');
        }
        function stopIfAsked() {
            if (opts.onOutputFailure?.() === 'stop')
                terminate();
        }
        /** `close` waits for every holder of the pipes; `exit` only for the child. */
        function boundDrain() {
            const { exitCode, signalCode } = child;
            if (exitCode === null && signalCode === null)
                return;
            if (pendingFailure === undefined && localCause === undefined)
                return;
            if (drainTimer !== undefined || settled)
                return;
            drainTimer = setTimeout(() => {
                onClose(exitCode, signalCode);
                child.stdout?.destroy();
                child.stderr?.destroy();
            }, PIPE_DRAIN_MS);
        }
        function failOutput(err) {
            if (pendingFailure !== undefined)
                return;
            const failure = err instanceof errors_js_1.GoalEngineError
                ? err
                : errors_js_1.GoalEngineError.unexpected('GOAL_PROTOCOL_TRANSPORT', err, redactionEnv);
            // kill() can synchronously emit 'error'. Record the original failure first.
            pendingFailure = failure;
            if (opts.onOutputFailure === undefined && killSigkill()) {
                finish(() => reject(failure));
                return;
            }
            stopIfAsked();
            boundDrain();
        }
        function onChildError(error) {
            if (child.pid === undefined) {
                finish(() => reject(mapSpawnError(error, redactionEnv)));
                return;
            }
            // A failed kill says nothing about completion. Keep the deadline, grace
            // timer and spend tap alive. Only exit can start the pipe-drain limit.
            if (pendingFailure === undefined) {
                pendingFailure = errors_js_1.GoalEngineError.unexpected('GOAL_PROTOCOL_TRANSPORT', error, redactionEnv, 'protocol child error: ');
            }
            boundDrain();
        }
        const onStdoutData = (chunk) => {
            if (settled)
                return;
            opts.tapStdout?.(chunk);
            if (pendingFailure !== undefined) {
                if (sigkillTimer === undefined)
                    stopIfAsked();
                return;
            }
            stdoutBytes += chunk.length;
            if (stdoutBytes > opts.limits.maxStdoutBytes) {
                failOutput(new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'stdout exceeded its byte bound'));
                return;
            }
            if (opts.onStdout !== undefined) {
                try {
                    opts.onStdout(chunk);
                }
                catch (err) {
                    failOutput(err);
                }
            }
            else {
                stdoutChunks.push(chunk);
            }
        };
        const onStderrData = (chunk) => {
            if (settled)
                return;
            if (pendingFailure !== undefined) {
                const all = Buffer.concat([...stderrChunks, chunk]);
                stderrChunks.splice(0, stderrChunks.length, all.subarray(-errors_js_1.STDERR_TAIL_BYTES));
                return;
            }
            stderrBytes += chunk.length;
            if (stderrBytes > opts.limits.maxStderrBytes) {
                stderrChunks.push(chunk);
                failOutput(new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'stderr exceeded its byte bound'));
                return;
            }
            stderrChunks.push(chunk);
        };
        const onStdoutError = (error) => {
            failOutput(errors_js_1.GoalEngineError.unexpected('GOAL_PROTOCOL_TRANSPORT', error, redactionEnv, 'stdout stream error: '));
            if (!settled)
                terminate();
        };
        const onStderrError = (error) => {
            failOutput(errors_js_1.GoalEngineError.unexpected('GOAL_PROTOCOL_TRANSPORT', error, redactionEnv, 'stderr stream error: '));
        };
        const onClose = (code, signal) => {
            const failure = pendingFailure;
            if (failure !== undefined) {
                const end = signal ?? `exit ${String(code)}`;
                finish(() => reject(new errors_js_1.GoalEngineError(failure.code, `${failure.message}; later output was discarded until the engine ended (${end})`, {
                    cause: errors_js_1.GoalEngineError.originalCause(failure),
                    localCause,
                    engineStderr: (0, errors_js_1.describeEngineStderr)(Buffer.concat(stderrChunks)),
                })));
                return;
            }
            finish(() => resolve({
                exitCode: code,
                signal,
                stdout: Buffer.concat(stdoutChunks),
                stderr: Buffer.concat(stderrChunks),
                ...(localCause !== undefined ? { localCause } : {}),
                forcedKill,
            }));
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
        deadlineTimer = setTimeout(() => beginCancellation('deadline'), Math.max(0, opts.deadlineAt - Date.now()));
        if (opts.signal.aborted)
            onAbort();
    });
}
function copyNonEmpty(env, source, key) {
    const value = source[key];
    if (typeof value === 'string' && value.length > 0)
        env[key] = value;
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
function buildChildEnv(input) {
    const { sourceEnv, scratchDir, childEnvOverride, realRunAuthMode } = input;
    const home = (0, node_path_1.join)(scratchDir, 'home');
    const tmp = (0, node_path_1.join)(scratchDir, 'tmp');
    (0, node_fs_1.mkdirSync)(home, { recursive: true });
    (0, node_fs_1.mkdirSync)(tmp, { recursive: true });
    const env = {
        PATH: sourceEnv['PATH'] ?? '',
        TMPDIR: tmp,
        XDG_CONFIG_HOME: (0, node_path_1.join)(home, '.config'),
        XDG_CACHE_HOME: (0, node_path_1.join)(home, '.cache'),
    };
    if (realRunAuthMode === undefined) {
        env['HOME'] = home;
    }
    else {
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
    if (lang !== undefined)
        env['LANG'] = lang;
    const lcAll = sourceEnv['LC_ALL'];
    if (lcAll !== undefined)
        env['LC_ALL'] = lcAll;
    if (childEnvOverride !== undefined) {
        for (const [key, value] of Object.entries(childEnvOverride)) {
            if (value !== undefined)
                env[key] = value;
        }
    }
    return env;
}
function createOperationScratchDir(env) {
    const override = env['GOAL_GEN_SCRATCH'];
    if (typeof override === 'string' && override.length > 0) {
        return { path: override, owned: false };
    }
    return { path: (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'yellow-goal-op-')), owned: true };
}
