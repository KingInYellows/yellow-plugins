"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REAL_RUN_MAX_WALL_CLOCK_MS = exports.REAL_RUN_DEFAULT_WALL_CLOCK_MS = void 0;
exports.setup = setup;
exports.requestCreate = requestCreate;
exports.requestValidate = requestValidate;
exports.realRunConsumerDeadlineMs = realRunConsumerDeadlineMs;
exports.runStub = runStub;
exports.runReal = runReal;
exports.runTargetBound = runTargetBound;
const node_fs_1 = require("node:fs");
const errors_js_1 = require("./errors.js");
const pin_js_1 = require("./pin.js");
const provider_process_js_1 = require("./provider-process.js");
const provider_protocol_js_1 = require("./provider-protocol.js");
const spawn_js_1 = require("./spawn.js");
const spend_watch_js_1 = require("./spend-watch.js");
const target_manifest_js_1 = require("./target-manifest.js");
const target_protocol_js_1 = require("./target-protocol.js");
function firstJsonLine(text) {
    const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
    const line = lines[0];
    if (lines.length !== 1 || line === undefined) {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'goal-gen must produce exactly one JSON line on stdout');
    }
    try {
        return JSON.parse(line);
    }
    catch {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'goal-gen stdout was not JSON');
    }
}
function isRecord(value) {
    return value !== null && typeof value === 'object';
}
function isValidationError(value) {
    return (isRecord(value) &&
        typeof value['path'] === 'string' &&
        typeof value['message'] === 'string');
}
function isSchemaInvalidValidationResult(value, validationPath) {
    if (!isRecord(value))
        return false;
    if (value['valid'] !== false || value['path'] !== validationPath)
        return false;
    return (Array.isArray(value['errors']) &&
        value['errors'].length > 0 &&
        value['errors'].every(isValidationError));
}
function engineErrorMessage(result, env, validationPath) {
    if (result.stderr.trim()) {
        if (result.stdout.trim()) {
            throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'engine failure contains both stdout and stderr');
        }
        try {
            const parsed = JSON.parse(result.stderr.trim());
            if (result.stderr.trim().split(/\r?\n/).length === 1 &&
                typeof parsed?.error?.code === 'string' &&
                typeof parsed.error.message === 'string' &&
                (result.exitCode === 2) === (parsed.error.code === 'USAGE_ERROR')) {
                return (0, errors_js_1.redactSecrets)(`${parsed.error.code}: ${parsed.error.message}`, env);
            }
        }
        catch {
            throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'engine stderr is not a structured error');
        }
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'engine stderr disagrees with its exit code or error contract');
    }
    // request validate reports schema-invalid data on stdout with exit 1.
    const parsed = firstJsonLine(result.stdout);
    if (validationPath !== undefined &&
        result.exitCode === 1 &&
        isSchemaInvalidValidationResult(parsed, validationPath)) {
        // JSON quoting can hide part of a credential. Only use decoded fields.
        const details = parsed.errors
            .map(({ path, message }) => `${path}: ${message}`)
            .join(' | ');
        return `request validation failed: ${(0, errors_js_1.redactSecrets)(details, env).slice(0, 400)}`;
    }
    throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'engine failure has no structured error or validation result');
}
function throwOnEngineFailure(result, env, validationPath) {
    if (![0, 1, 2].includes(result.exitCode)) {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', `engine returned unsupported exit code ${result.exitCode}`);
    }
    if (result.exitCode === 0) {
        if (result.stderr.trim()) {
            throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'engine success contains stderr diagnostics');
        }
        return;
    }
    if (result.exitCode === 2) {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_USAGE_ERROR', engineErrorMessage(result, env, validationPath));
    }
    throw new errors_js_1.GoalEngineError('GOAL_ENGINE_FAILED', engineErrorMessage(result, env, validationPath));
}
function setup(deps) {
    const result = deps.spawn(['version', '--json']);
    throwOnEngineFailure(result, deps.env);
    const parsed = firstJsonLine(result.stdout);
    if (parsed === null ||
        typeof parsed !== 'object' ||
        !('engineVersion' in parsed) ||
        typeof parsed.engineVersion !== 'string') {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'goal-gen version --json did not include a string engineVersion');
    }
    const engineVersion = parsed.engineVersion;
    if (engineVersion !== pin_js_1.PINNED_ENGINE_VERSION) {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_VERSION_MISMATCH', `engineVersion ${engineVersion} does not match pin ${pin_js_1.PINNED_ENGINE_VERSION}`, { engineVersion, pinnedVersion: pin_js_1.PINNED_ENGINE_VERSION });
    }
    return {
        engineVersion,
        pinnedVersion: pin_js_1.PINNED_ENGINE_VERSION,
        binary: (0, spawn_js_1.resolveEngineBin)(deps.env),
    };
}
function requestCreate(deps, input) {
    setup(deps);
    const result = deps.spawn([
        'request',
        'create',
        '--repo',
        input.repo,
        '--goal',
        input.goal,
        '--output',
        input.output,
        '--json',
    ]);
    throwOnEngineFailure(result, deps.env);
    const parsed = firstJsonLine(result.stdout);
    if (parsed === null ||
        typeof parsed !== 'object' ||
        !('requestId' in parsed) ||
        typeof parsed.requestId !== 'string') {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_UNPARSEABLE', 'goal-gen request create --json did not include a string requestId');
    }
    return {
        requestId: parsed.requestId,
        output: input.output,
    };
}
function requestValidate(deps, input) {
    setup(deps);
    const result = deps.spawn([
        'request',
        'validate',
        '--json',
        '--',
        input.request,
    ]);
    throwOnEngineFailure(result, deps.env, input.request);
    const parsed = firstJsonLine(result.stdout);
    if (parsed === null ||
        typeof parsed !== 'object' ||
        parsed.valid !== true) {
        throw new errors_js_1.GoalEngineError('GOAL_ENGINE_FAILED', 'request validate did not return valid:true');
    }
    return { valid: true, request: input.request };
}
const DEFAULT_DEADLINE_BASE_MS = 120_000;
const MIN_TIMEOUT_MS = 1;
const MAX_TIMEOUT_MS = 3_600_000;
/**
 * Released engine defaults (goal-gen `REAL_RUN_WALL_CLOCK_MS` /
 * `RUN_WALL_CLOCK_MS`). The consumer deadline is the stub bootstrap slack
 * plus this budget. The action timeout sits inside the wall clock and is
 * not added again.
 */
exports.REAL_RUN_DEFAULT_WALL_CLOCK_MS = 600_000;
exports.REAL_RUN_MAX_WALL_CLOCK_MS = 3_600_000;
/** Bootstrap slack plus the engine wall clock. Omitted flag uses 600000ms. */
function realRunConsumerDeadlineMs(runWallClockMs) {
    if (runWallClockMs === undefined) {
        return DEFAULT_DEADLINE_BASE_MS + exports.REAL_RUN_DEFAULT_WALL_CLOCK_MS;
    }
    if (!/^[1-9][0-9]*$/.test(runWallClockMs)) {
        runStubUsageError('--run-wall-clock-ms must be a positive decimal integer');
    }
    const wall = Number(runWallClockMs);
    if (!Number.isSafeInteger(wall) || wall > exports.REAL_RUN_MAX_WALL_CLOCK_MS) {
        runStubUsageError(`--run-wall-clock-ms must be <= ${exports.REAL_RUN_MAX_WALL_CLOCK_MS}`);
    }
    return DEFAULT_DEADLINE_BASE_MS + wall;
}
function runStubUsageError(message) {
    throw new errors_js_1.GoalEngineError('GOAL_INVALID_INPUT', message);
}
function validateScenario(scenario) {
    if (!provider_protocol_js_1.STUB_SCENARIOS.includes(scenario)) {
        runStubUsageError(`unknown stub scenario "${scenario}"; expected one of: ${provider_protocol_js_1.STUB_SCENARIOS.join(', ')}`);
    }
}
function validateTimeoutMs(timeoutMs, scenario) {
    if (timeoutMs === undefined) {
        if (scenario === 'await-cancel') {
            runStubUsageError('the await-cancel scenario requires --timeout-ms');
        }
        return;
    }
    if (!Number.isSafeInteger(timeoutMs) ||
        timeoutMs < MIN_TIMEOUT_MS ||
        timeoutMs > MAX_TIMEOUT_MS) {
        runStubUsageError(`--timeout-ms must be a safe integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}`);
    }
}
function localCauseError(cause, extras = {}) {
    if (cause === 'caller-cancelled') {
        return new errors_js_1.GoalEngineError('GOAL_RUN_CANCELLED', 'run cancelled by the caller before completion', { ...extras, localCause: cause });
    }
    return new errors_js_1.GoalEngineError('GOAL_RUN_DEADLINE_EXCEEDED', 'the consumer deadline elapsed before completion', { ...extras, localCause: cause });
}
/** Rethrow a caught failure with runId/eventCount filled in when absent. */
function attachRunDiagnostics(err, runId, eventCount) {
    if (err instanceof errors_js_1.GoalEngineError) {
        throw new errors_js_1.GoalEngineError(err.code, err.message, {
            cause: errors_js_1.GoalEngineError.originalCause(err),
            engineVersion: err.engineVersion,
            pinnedVersion: err.pinnedVersion,
            runId: err.runId ?? runId,
            eventCount: err.eventCount ?? eventCount,
            terminalStatus: err.terminalStatus,
            terminationReason: err.terminationReason,
            gateKind: err.gateKind,
            localCause: err.localCause,
            engineStderr: err.engineStderr,
        });
    }
    throw err;
}
const BOOTSTRAP_LIMITS = {
    maxStdoutBytes: provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStdoutBytes,
    maxStderrBytes: provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStderrBytes,
};
/** A graceful exit, or death by the signal we sent (or a terminal-delivered
 *  SIGINT to the whole foreground group), is the expected close after a
 *  recorded local cause; anything else is transport. */
function isExpectedCancellationClose(signal) {
    return signal === null || signal === 'SIGTERM' || signal === 'SIGINT';
}
/**
 * Probe-phase outcome (reconciliation): a forced kill is transport; a
 * recorded local cause with a graceful close or the expected SIGTERM close
 * maps to the local cancellation/deadline code and discards partial output;
 * any other signal exit is transport. A probe that produced stdout must also
 * have exited 0 with empty stderr, otherwise its output is not trusted.
 */
function probeOutcome(result, label) {
    if (result.forcedKill) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', `${label} probe was force-killed`);
    }
    if (result.localCause !== undefined &&
        isExpectedCancellationClose(result.signal)) {
        throw localCauseError(result.localCause);
    }
    if (result.signal !== null) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', `${label} probe did not close cleanly`);
    }
    if (result.stdout.length === 0)
        return;
    if (result.exitCode !== 0 || result.stderr.length !== 0) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', `${label} probe output contradicts its exit code or stderr`);
    }
}
/**
 * A compatible engine must honor the requested scenario: run.start must echo
 * it and the terminal status must be one the scenario can produce. Otherwise
 * a requested deterministic failure could be reported as a success.
 */
function assertScenarioBinding(scenario, snapshot) {
    const start = snapshot.start;
    const summary = snapshot.summary;
    if (start === undefined || summary === undefined) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', 'run stream is missing its start or summary');
    }
    if (start.stubScenario !== scenario) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', `engine ran scenario ${start.stubScenario} instead of ${scenario}`, { runId: snapshot.runId, eventCount: snapshot.eventCount });
    }
    const allowed = {
        success: ['succeeded', 'cancelled'],
        failed: ['failed', 'cancelled'],
        'budget-exhausted': ['budget-exhausted', 'cancelled'],
        'await-cancel': ['cancelled'],
    };
    if (!allowed[scenario].includes(summary.status)) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', `terminal status ${summary.status} is not a ${scenario} outcome`, {
            runId: snapshot.runId,
            eventCount: snapshot.eventCount,
            terminalStatus: summary.status,
        });
    }
    // Zero-spend contract: stub runs never cost anything. The one exception is
    // an actual budget-exhausted terminal, whose summary carries the simulated
    // accounting that tripped the budget (PP-10), never metered spend. A
    // budget-exhausted request that ended cancelled must still report zero.
    const expectZeroCost = summary.status !== 'budget-exhausted';
    const anyActionCost = summary.actions.some((action) => action.costUsd !== 0);
    if (expectZeroCost && (summary.costUsd !== 0 || anyActionCost)) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', `stub ${scenario} run reported a nonzero cost`, {
            runId: snapshot.runId,
            eventCount: snapshot.eventCount,
            terminalStatus: summary.status,
        });
    }
}
async function runStub(deps, input) {
    validateScenario(input.scenario);
    validateTimeoutMs(input.timeoutMs, input.scenario);
    const scratch = (0, provider_process_js_1.createOperationScratchDir)(deps.env);
    try {
        return await runStubInScratch(deps, input, scratch.path);
    }
    finally {
        if (scratch.owned) {
            try {
                (0, node_fs_1.rmSync)(scratch.path, { recursive: true, force: true });
            }
            catch {
                // Cleanup must never mask the run outcome (EBUSY/EPERM etc.).
            }
        }
    }
}
async function runStubInScratch(deps, input, scratchDir) {
    const controller = new AbortController();
    let localCause;
    const deadlineAt = Date.now() +
        (input.deadlineMs ?? DEFAULT_DEADLINE_BASE_MS + (input.timeoutMs ?? 0));
    const recordLocalCause = (cause) => {
        if (localCause === undefined)
            localCause = cause;
    };
    const onCallerAbort = () => {
        recordLocalCause('caller-cancelled');
        controller.abort();
    };
    if (input.signal !== undefined) {
        if (input.signal.aborted)
            onCallerAbort();
        else
            input.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
    try {
        return await runStubPhases(deps, input, scratchDir, {
            controller,
            deadlineAt,
            localCause: () => localCause,
            recordLocalCause,
        });
    }
    finally {
        input.signal?.removeEventListener('abort', onCallerAbort);
    }
}
async function runStubPhases(deps, input, scratchDir, lifecycle) {
    const { controller, deadlineAt, recordLocalCause } = lifecycle;
    function checkNotCancelled() {
        const cause = lifecycle.localCause();
        if (cause !== undefined)
            throw localCauseError(cause);
        if (Date.now() >= deadlineAt) {
            recordLocalCause('deadline');
            controller.abort();
            throw localCauseError('deadline');
        }
    }
    checkNotCancelled();
    const bin = (0, spawn_js_1.resolveEngineBin)(deps.env);
    const env = (0, provider_process_js_1.buildChildEnv)({
        sourceEnv: deps.env,
        scratchDir,
        childEnvOverride: deps.childEnvOverride,
    });
    const redactionEnv = { ...deps.env, ...env };
    function runChild(argv, limits, onStdout) {
        return (0, provider_process_js_1.spawnProtocolChild)({
            bin,
            argv,
            env,
            redactionEnv,
            deadlineAt,
            signal: controller.signal,
            limits,
            ...(onStdout !== undefined ? { onStdout } : {}),
        });
    }
    // Phase 1: version.
    const versionResult = await runChild(['version', '--json'], BOOTSTRAP_LIMITS);
    probeOutcome(versionResult, 'version');
    if (versionResult.stdout.length === 0) {
        throw (0, provider_protocol_js_1.classifyPreflightFailure)({
            exitCode: versionResult.exitCode,
            signal: versionResult.signal,
            stdout: versionResult.stdout,
            stderr: versionResult.stderr,
            env: redactionEnv,
        });
    }
    const engineVersion = (0, provider_protocol_js_1.validateVersionProbe)((0, provider_protocol_js_1.parseSingleJsonObject)(versionResult.stdout, 'version probe', provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStdoutBytes), pin_js_1.PINNED_ENGINE_VERSION);
    checkNotCancelled();
    // Phase 2: capabilities.
    const capabilitiesResult = await runChild(['capabilities', '--json', '--protocol', 'v2'], BOOTSTRAP_LIMITS);
    probeOutcome(capabilitiesResult, 'capabilities');
    if (capabilitiesResult.stdout.length === 0) {
        throw (0, provider_protocol_js_1.classifyPreflightFailure)({
            exitCode: capabilitiesResult.exitCode,
            signal: capabilitiesResult.signal,
            stdout: capabilitiesResult.stdout,
            stderr: capabilitiesResult.stderr,
            env: redactionEnv,
        });
    }
    const capabilities = (0, provider_protocol_js_1.validateCapabilities)((0, provider_protocol_js_1.parseSingleJsonObject)(capabilitiesResult.stdout, 'capabilities probe', provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStdoutBytes), pin_js_1.PINNED_ENGINE_VERSION);
    if (!capabilities.stubScenarios.includes(input.scenario)) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INCOMPATIBLE', `engine did not advertise the ${input.scenario} stub scenario`, {
            engineVersion: capabilities.engineVersion,
            pinnedVersion: pin_js_1.PINNED_ENGINE_VERSION,
        });
    }
    checkNotCancelled();
    // Phase 3: run.
    const runArgv = [
        'run',
        '--executor',
        'stub',
        '--protocol',
        'v2',
        '--stub-scenario',
        input.scenario,
        ...(input.timeoutMs !== undefined
            ? ['--timeout-ms', String(input.timeoutMs)]
            : []),
        ...(input.yes === true ? ['--yes'] : []),
        '--',
        input.request,
    ];
    const framer = new provider_protocol_js_1.JsonLinesFramer({
        maxRecordBytes: Math.min(provider_protocol_js_1.CONSUMER_LIMITS.maxEventBytes, capabilities.limits.maxEventBytes),
        maxTotalBytes: provider_protocol_js_1.CONSUMER_LIMITS.maxStdoutBytes,
    });
    const validator = new provider_protocol_js_1.RunStreamValidator();
    const onStdout = (chunk) => {
        for (const record of framer.push(chunk))
            validator.accept(record);
    };
    let runResult;
    try {
        runResult = await runChild(runArgv, {
            maxStdoutBytes: provider_protocol_js_1.CONSUMER_LIMITS.maxStdoutBytes,
            maxStderrBytes: provider_protocol_js_1.CONSUMER_LIMITS.maxStderrBytes,
        }, onStdout);
    }
    catch (err) {
        attachRunDiagnostics(err, validator.snapshot.runId, validator.snapshot.eventCount);
    }
    if (!runResult.forcedKill &&
        runResult.localCause !== undefined &&
        isExpectedCancellationClose(runResult.signal) &&
        framer.bytesConsumed === 0) {
        // Our cancellation landed before the engine admitted the run (no event
        // was ever framed), so there is no stream to be incomplete: whether the
        // child exited cooperatively or died by the expected signal, this is the
        // probe-like local cancellation/deadline, not a transport failure.
        recordLocalCause(runResult.localCause);
        throw localCauseError(runResult.localCause);
    }
    if (runResult.forcedKill || runResult.signal !== null) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'run did not close cleanly', {
            runId: validator.snapshot.runId,
            eventCount: validator.snapshot.eventCount,
            localCause: runResult.localCause,
        });
    }
    function finalizeRunStream() {
        framer.finish();
        const snapshot = validator.snapshot;
        if (framer.bytesConsumed === 0) {
            if (runResult.exitCode === 1 &&
                (0, provider_protocol_js_1.isEngineStdoutTransportFailure)(runResult.stderr)) {
                throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'engine reported stdout transport failure before any event', { runId: snapshot.runId, eventCount: snapshot.eventCount });
            }
            throw (0, provider_protocol_js_1.classifyPreflightFailure)({
                exitCode: runResult.exitCode,
                signal: runResult.signal,
                stdout: Buffer.alloc(0),
                stderr: runResult.stderr,
                env: redactionEnv,
            });
        }
        validator.finish();
        const finished = validator.snapshot;
        if (finished.summary === undefined) {
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', 'run stream ended without a validated summary');
        }
        return (0, provider_protocol_js_1.validateTerminalAgreement)({
            exitCode: runResult.exitCode,
            signal: runResult.signal,
            stderr: runResult.stderr,
            summary: finished.summary,
            gateKind: finished.gateKind,
        });
    }
    let outcome;
    try {
        outcome = finalizeRunStream();
    }
    catch (err) {
        if (runResult.localCause !== undefined) {
            // A cancellation interrupted the stream before it could fully agree;
            // that is a transport artifact of our own signal, never a protocol
            // violation by the engine.
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'run stream was incomplete after cancellation', {
                cause: errors_js_1.GoalEngineError.originalCause(err),
                runId: validator.snapshot.runId,
                eventCount: validator.snapshot.eventCount,
                localCause: runResult.localCause,
            });
        }
        attachRunDiagnostics(err, validator.snapshot.runId, validator.snapshot.eventCount);
    }
    const snapshot = validator.snapshot;
    assertScenarioBinding(input.scenario, snapshot);
    if (runResult.localCause !== undefined) {
        // The stream fully and validly agreed (success or an engine terminal),
        // but a local cause still wins: it was observed before this close.
        recordLocalCause(runResult.localCause);
        throw new errors_js_1.GoalEngineError(runResult.localCause === 'caller-cancelled'
            ? 'GOAL_RUN_CANCELLED'
            : 'GOAL_RUN_DEADLINE_EXCEEDED', runResult.localCause === 'caller-cancelled'
            ? 'run cancelled by the caller before completion'
            : 'the consumer deadline elapsed before completion', {
            runId: snapshot.runId,
            eventCount: snapshot.eventCount,
            terminalStatus: snapshot.summary?.status,
            terminationReason: snapshot.summary?.terminationReason,
            gateKind: snapshot.gateKind,
            localCause: runResult.localCause,
        });
    }
    if (outcome.kind === 'succeeded') {
        if (snapshot.runId === undefined) {
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', 'succeeded run stream is missing its run identity');
        }
        return {
            engineVersion,
            protocolVersion: capabilities.protocolVersion,
            runId: snapshot.runId,
            eventCount: snapshot.eventCount,
            summary: snapshot.summary,
        };
    }
    throw new errors_js_1.GoalEngineError(outcome.code, outcome.message, {
        runId: snapshot.runId,
        eventCount: snapshot.eventCount,
        terminalStatus: snapshot.summary?.status,
        terminationReason: snapshot.summary?.terminationReason,
        gateKind: snapshot.gateKind,
    });
}
function requireRealText(value, flag) {
    if (value.length === 0)
        runStubUsageError(`missing required flag ${flag}`);
}
function validateTargetInput(input) {
    requireRealText(input.prompt, '--prompt');
    if (!/^[a-f0-9]{40}$/.test(input.baseSha) ||
        ![1, 2, 3].includes(input.maxAttempts)) {
        runStubUsageError('expected --base-sha (40 lowercase hex) and --max-attempts (1..3)');
    }
    if (!input.allowedPaths.length || !input.requiredChecks.length) {
        runStubUsageError('at least one --allowed-path and --required-check are required');
    }
    // parseArgs accepts --key=--flag. Never reinterpret a value as engine authority.
    const { expectedManifestHash: _previewHash, ...engineInput } = input;
    if (Object.values(engineInput).flat().some(isInvalidTargetArgument)) {
        runStubUsageError('target-bound values must be nonempty and cannot begin with a hyphen');
    }
}
function isInvalidTargetArgument(value) {
    return typeof value === 'string' && (!value.trim() || value.startsWith('-'));
}
function validateRealInput(input) {
    requireRealText(input.request, '<request>');
    requireRealText(input.approvalPath, '--approval');
    if ('baseSha' in input)
        validateTargetInput(input);
    else
        requireRealText(input.profile, '--profile');
    requireRealText(input.maxTurns, '--max-turns');
    requireRealText(input.perActionUsd, '--per-action-usd');
    requireRealText(input.totalUsd, '--total-usd');
    requireRealText(input.authMode, '--auth-mode');
    requireRealText(input.bundleDir, '--bundle-dir');
    requireRealText(input.spendLedger, '--spend-ledger');
    if (input.allowedTools.length === 0) {
        runStubUsageError('at least one --allowed-tool is required');
    }
    if (input.allowedTools.some((tool) => tool.length === 0)) {
        runStubUsageError('--allowed-tool must be a nonempty string');
    }
    if (input.authMode !== 'subscription' && input.authMode !== 'api-key') {
        runStubUsageError('--auth-mode must be subscription or api-key');
    }
}
function targetFlags(input) {
    const argv = [
        '--target-bound',
        '--base-sha',
        input.baseSha,
        '--prompt',
        input.prompt,
        '--max-attempts',
        String(input.maxAttempts),
    ];
    for (const path of input.allowedPaths)
        argv.push('--allowed-path', path);
    for (const check of input.requiredChecks)
        argv.push('--required-check', check);
    for (const mount of input.roMounts)
        argv.push('--ro-mount', mount);
    return argv;
}
/** Flags shared by `run manifest` and the real run. Never `--yes`. */
function realRunFlagArgv(input) {
    const argv = 'baseSha' in input ? targetFlags(input) : ['--profile', input.profile];
    argv.push('--max-turns', input.maxTurns, '--per-action-usd', input.perActionUsd, '--total-usd', input.totalUsd, '--auth-mode', input.authMode);
    for (const tool of input.allowedTools)
        argv.push('--allowed-tool', tool);
    argv.push('--bundle-dir', input.bundleDir, '--spend-ledger', input.spendLedger);
    return argv.concat(optionalRunFlags(input));
}
function optionalRunFlags(input) {
    const argv = [];
    if (input.model !== undefined && input.model.length > 0) {
        argv.push('--model', input.model);
    }
    if (input.actionTimeoutMs !== undefined) {
        argv.push('--action-timeout-ms', input.actionTimeoutMs);
    }
    if (input.runWallClockMs !== undefined) {
        argv.push('--run-wall-clock-ms', input.runWallClockMs);
    }
    if (input.expiresInMinutes !== undefined) {
        argv.push('--expires-in-minutes', input.expiresInMinutes);
    }
    for (const tool of input.disallowedTools ?? []) {
        argv.push('--disallowed-tool', tool);
    }
    return argv;
}
function assertForwardingOnly(argv) {
    if (argv.includes('--yes') || (argv[0] === 'run' && argv[1] === 'approve')) {
        throw new errors_js_1.GoalEngineError('GOAL_INVALID_INPUT', 'real-run cannot pass --yes or mint an approval');
    }
}
function runReal(deps, input) {
    return runApproved(deps, input, 'v2');
}
function runTargetBound(deps, input) {
    return runApproved(deps, input, 'v3');
}
async function runApproved(deps, input, protocol) {
    if ('baseSha' in input !== (protocol === 'v3')) {
        runStubUsageError('manifest flags do not match the selected command');
    }
    validateRealInput(input);
    const scratch = (0, provider_process_js_1.createOperationScratchDir)(deps.env);
    try {
        return await runRealInScratch(deps, input, scratch.path);
    }
    finally {
        if (scratch.owned) {
            try {
                (0, node_fs_1.rmSync)(scratch.path, { recursive: true, force: true });
            }
            catch {
                // Cleanup must never mask the run outcome.
            }
        }
    }
}
async function runRealInScratch(deps, input, scratchDir) {
    const controller = new AbortController();
    let localCause;
    const deadlineAt = Date.now() +
        (input.deadlineMs ?? realRunConsumerDeadlineMs(input.runWallClockMs));
    const recordLocalCause = (cause) => {
        if (localCause === undefined)
            localCause = cause;
    };
    const onCallerAbort = () => {
        recordLocalCause('caller-cancelled');
        controller.abort();
    };
    if (input.signal !== undefined) {
        if (input.signal.aborted)
            onCallerAbort();
        else
            input.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
    const approvedRun = {};
    try {
        return await runRealPhases(deps, input, scratchDir, {
            controller,
            deadlineAt,
            localCause: () => localCause,
            recordLocalCause,
        }, approvedRun);
    }
    catch (err) {
        if (!approvedRun.started)
            throw err;
        // An unexpected error must not hide that the approval may be used.
        const failure = err instanceof errors_js_1.GoalEngineError
            ? err
            : errors_js_1.GoalEngineError.unexpected('GOAL_ENGINE_FAILED', err, approvedRun.started.redactionEnv);
        throw failure.afterApprovedStart(approvedRun.engineStderr);
    }
    finally {
        input.signal?.removeEventListener('abort', onCallerAbort);
    }
}
async function runRealPhases(deps, input, scratchDir, lifecycle, approvedRun) {
    const { controller, deadlineAt, recordLocalCause } = lifecycle;
    function checkNotCancelled() {
        const cause = lifecycle.localCause();
        if (cause !== undefined)
            throw localCauseError(cause);
        if (Date.now() >= deadlineAt) {
            recordLocalCause('deadline');
            controller.abort();
            throw localCauseError('deadline');
        }
    }
    checkNotCancelled();
    const bin = (0, spawn_js_1.resolveEngineBin)(deps.env);
    const env = (0, provider_process_js_1.buildChildEnv)({
        sourceEnv: deps.env,
        scratchDir,
        childEnvOverride: deps.childEnvOverride,
        realRunAuthMode: 'baseSha' in input && input.preview
            ? undefined
            : input.authMode === 'api-key'
                ? 'api-key'
                : 'subscription',
    });
    const redactionEnv = { ...deps.env, ...env };
    function runChild(argv, limits, onStdout, approvedRunOptions = {}) {
        assertForwardingOnly(argv);
        return (0, provider_process_js_1.spawnProtocolChild)({
            bin,
            argv,
            env,
            redactionEnv,
            deadlineAt,
            signal: controller.signal,
            limits,
            ...(onStdout !== undefined ? { onStdout } : {}),
            ...approvedRunOptions,
        });
    }
    const versionResult = await runChild(['version', '--json'], BOOTSTRAP_LIMITS);
    probeOutcome(versionResult, 'version');
    if (versionResult.stdout.length === 0) {
        throw (0, provider_protocol_js_1.classifyPreflightFailure)({
            exitCode: versionResult.exitCode,
            signal: versionResult.signal,
            stdout: versionResult.stdout,
            stderr: versionResult.stderr,
            env: redactionEnv,
        });
    }
    const engineVersion = (0, provider_protocol_js_1.validateVersionProbe)((0, provider_protocol_js_1.parseSingleJsonObject)(versionResult.stdout, 'version probe', provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStdoutBytes), pin_js_1.PINNED_ENGINE_VERSION);
    checkNotCancelled();
    const protocol = 'baseSha' in input ? 'v3' : 'v2';
    const capabilitiesResult = await runChild(['capabilities', '--json', '--protocol', protocol], BOOTSTRAP_LIMITS);
    probeOutcome(capabilitiesResult, 'capabilities');
    if (capabilitiesResult.stdout.length === 0) {
        throw (0, provider_protocol_js_1.classifyPreflightFailure)({
            exitCode: capabilitiesResult.exitCode,
            signal: capabilitiesResult.signal,
            stdout: capabilitiesResult.stdout,
            stderr: capabilitiesResult.stderr,
            env: redactionEnv,
        });
    }
    const discover = protocol === 'v3' ? provider_protocol_js_1.validateTargetCapabilities : provider_protocol_js_1.validateCapabilities;
    const capabilities = discover((0, provider_protocol_js_1.parseSingleJsonObject)(capabilitiesResult.stdout, 'capabilities probe', provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStdoutBytes), pin_js_1.PINNED_ENGINE_VERSION);
    checkNotCancelled();
    const flags = realRunFlagArgv(input);
    const manifestArgv = [
        'run',
        'manifest',
        ...flags,
        '--json',
        '--',
        input.request,
    ];
    const manifestResult = await runChild(manifestArgv, BOOTSTRAP_LIMITS);
    probeOutcome(manifestResult, 'manifest');
    if (manifestResult.stdout.length === 0) {
        throw (0, provider_protocol_js_1.classifyPreflightFailure)({
            exitCode: manifestResult.exitCode,
            signal: manifestResult.signal,
            stdout: manifestResult.stdout,
            stderr: manifestResult.stderr,
            env: redactionEnv,
        });
    }
    const manifest = (0, provider_protocol_js_1.parseSingleJsonObject)(manifestResult.stdout, 'run manifest', provider_protocol_js_1.CONSUMER_LIMITS.bootstrapMaxStdoutBytes);
    checkNotCancelled();
    const runArgv = [
        'run',
        '--protocol',
        protocol,
        '--executor',
        'agx-claude-code',
        ...flags,
        '--approval',
        input.approvalPath,
        '--',
        input.request,
    ];
    const maxRecordBytes = Math.min(provider_protocol_js_1.CONSUMER_LIMITS.maxEventBytes, capabilities.limits.maxEventBytes);
    const framer = new provider_protocol_js_1.JsonLinesFramer({
        maxRecordBytes,
        maxTotalBytes: provider_protocol_js_1.CONSUMER_LIMITS.maxStdoutBytes,
    });
    const target = 'baseSha' in input ? (0, target_manifest_js_1.validateTargetManifest)(manifest, input) : undefined;
    const validator = target
        ? new target_protocol_js_1.TargetRunStreamValidator(target)
        : new provider_protocol_js_1.RealRunStreamValidator();
    // A v2 run makes one attempt.
    const spendWatch = new spend_watch_js_1.SpendWatch(target ?? { maxAttempts: 1 }, maxRecordBytes);
    if ('baseSha' in input && input.preview) {
        return {
            engineVersion,
            protocolVersion: capabilities.protocolVersion,
            manifest,
            outcome: 'preview',
            eventCount: 0,
        };
    }
    if ('baseSha' in input &&
        input.expectedManifestHash !== manifest['manifestHash']) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', 'missing or mismatched target-bound preview hash');
    }
    const onStdout = (chunk) => {
        for (const record of framer.records(chunk))
            validator.accept(record);
    };
    // The run consumes a one-use approval and can spend money, so output this
    // validator rejects must not SIGKILL it mid-attempt: the engine still has to
    // stop its workers and write its ledger and bundle. A run that announced the
    // approved identity finishes under its own caps. One that never did, or that
    // reports spend past the approval at any point, is asked to stop.
    let outputFailed = false;
    const onOutputFailure = () => {
        outputFailed = true;
        return validator.started && !spendWatch.exceeded ? 'finish' : 'stop';
    };
    let runResult;
    try {
        runResult = await runChild(runArgv, {
            maxStdoutBytes: provider_protocol_js_1.CONSUMER_LIMITS.maxStdoutBytes,
            maxStderrBytes: provider_protocol_js_1.CONSUMER_LIMITS.maxStderrBytes,
        }, onStdout, {
            onSpawned: () => {
                approvedRun.started = { redactionEnv };
            },
            killGraceMs: provider_process_js_1.APPROVED_RUN_SIGKILL_GRACE_MS,
            tapStdout: (chunk) => spendWatch.push(chunk),
            onOutputFailure,
        });
        approvedRun.engineStderr = (0, errors_js_1.describeEngineStderr)(runResult.stderr);
    }
    catch (err) {
        attachRunDiagnostics(outputFailed && err instanceof errors_js_1.GoalEngineError
            ? new errors_js_1.GoalEngineError(err.code, `${err.message}. The approval may be used and money spent: check the spend ledger and bundle before another run`, {
                cause: errors_js_1.GoalEngineError.originalCause(err),
                localCause: err.localCause,
                engineStderr: err.engineStderr,
            })
            : err, validator.snapshot.runId, validator.snapshot.eventCount);
    }
    if (!runResult.forcedKill &&
        runResult.localCause !== undefined &&
        isExpectedCancellationClose(runResult.signal) &&
        framer.bytesConsumed === 0) {
        recordLocalCause(runResult.localCause);
        throw localCauseError(runResult.localCause);
    }
    if (runResult.forcedKill || runResult.signal !== null) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'run did not close cleanly', {
            runId: validator.snapshot.runId,
            eventCount: validator.snapshot.eventCount,
            localCause: runResult.localCause,
        });
    }
    const base = {
        engineVersion,
        protocolVersion: capabilities.protocolVersion,
        manifest,
    };
    if (framer.bytesConsumed === 0) {
        // A partial first event is a broken stream, never a zero-event refusal.
        if (protocol === 'v3')
            framer.finish();
        if (runResult.exitCode === 1 &&
            (0, provider_protocol_js_1.isEngineStdoutTransportFailure)(runResult.stderr)) {
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'engine reported stdout transport failure before any event');
        }
        if (runResult.exitCode === 2) {
            throw (0, provider_protocol_js_1.classifyPreflightFailure)({
                exitCode: runResult.exitCode,
                signal: runResult.signal,
                stdout: Buffer.alloc(0),
                stderr: runResult.stderr,
                env: redactionEnv,
            });
        }
        if (runResult.exitCode !== 1) {
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', `refusal requires exit 1, received ${String(runResult.exitCode)}`);
        }
        const refusal = (0, provider_protocol_js_1.validateRealRunRefusal)(runResult.stderr);
        const { approvalId } = refusal;
        if (protocol === 'v3' &&
            (['RUN_VERIFICATION_REJECTED', 'RUN_WORKER_FAILED'].includes(refusal.code) ||
                (approvalId !== undefined && !(0, target_protocol_js_1.validApprovalId)(approvalId)))) {
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', 'invalid target-bound refusal or missing event stream');
        }
        return {
            ...base,
            outcome: 'refused',
            eventCount: 0,
            refusalCode: (0, errors_js_1.redactSecrets)(refusal.code, redactionEnv),
            refusalMessage: (0, errors_js_1.redactSecrets)(refusal.message, redactionEnv),
            // A v2 refusal can supply arbitrary text here. Never display a partial
            // or redacted ID that an operator might mistake for a usable reference.
            ...((0, target_protocol_js_1.validApprovalId)(approvalId) &&
                (0, errors_js_1.redactSecrets)(approvalId, redactionEnv) === approvalId
                ? { approvalId }
                : {}),
        };
    }
    try {
        framer.finish();
        validator.finish();
    }
    catch (err) {
        if (runResult.localCause !== undefined) {
            throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_TRANSPORT', 'run stream was incomplete after cancellation', {
                cause: errors_js_1.GoalEngineError.originalCause(err),
                runId: validator.snapshot.runId,
                eventCount: validator.snapshot.eventCount,
                localCause: runResult.localCause,
            });
        }
        attachRunDiagnostics(err, validator.snapshot.runId, validator.snapshot.eventCount);
    }
    const snapshot = validator.snapshot;
    if (snapshot.summary === undefined || snapshot.runId === undefined) {
        throw new errors_js_1.GoalEngineError('GOAL_PROTOCOL_INVALID', 'real-run stream ended without a validated summary', { runId: snapshot.runId, eventCount: snapshot.eventCount });
    }
    try {
        (0, provider_protocol_js_1.validateRealRunTerminalAgreement)({
            exitCode: runResult.exitCode,
            signal: runResult.signal,
            stderr: runResult.stderr,
            summary: snapshot.summary,
        });
    }
    catch (err) {
        attachRunDiagnostics(err, snapshot.runId, snapshot.eventCount);
    }
    if (runResult.localCause !== undefined) {
        recordLocalCause(runResult.localCause);
        throw localCauseError(runResult.localCause, {
            runId: snapshot.runId,
            eventCount: snapshot.eventCount,
        });
    }
    return {
        ...base,
        outcome: snapshot.summary.outcome,
        eventCount: snapshot.eventCount,
        runId: snapshot.runId,
        approvalId: snapshot.summary.approvalId,
        ...('spends' in snapshot.summary ? snapshot.summary : {}),
        ...('spend' in snapshot && snapshot.spend !== undefined
            ? { spend: snapshot.spend }
            : {}),
        ...(snapshot.summary.bundleDir !== undefined
            ? { bundleDir: snapshot.summary.bundleDir }
            : {}),
    };
}
