#!/usr/bin/env node
// Portable fake Provider Protocol v1/v2/v3 engine for yellow-goal tests only. Runs
// two ways, both handled below, and never proxies to a real engine:
//  1. Directly executable — GOAL_GEN_BIN points straight at this file, so
//     argv is [thisFile, verb, ...flags].
//  2. As a Node `--import` preload with GOAL_GEN_BIN=<node>, so argv is
//     [verb, ...flags] with no entry file. Node resolves that bare verb as
//     an absolute entry-script candidate (e.g. "<cwd>/version") before this
//     preload runs, so the verb is recovered via basename(), same as
//     fake-engine.mjs's FAKE_GOAL_CLI_PATH sibling technique.
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const KNOWN_VERBS = ['version', 'capabilities', 'run'];
const verbCandidate = basename(process.argv[1] ?? '');
const isPreloadMode = KNOWN_VERBS.includes(verbCandidate);
const args = isPreloadMode
  ? [verbCandidate, ...process.argv.slice(2)]
  : process.argv.slice(2);

const PROTOCOL_V1 = 'yellow-goal/provider-protocol/v1';
const PROTOCOL_V2 = 'yellow-goal/provider-protocol/v2';
const PROTOCOL_V3 = 'yellow-goal/provider-protocol/v3';
const CAPABILITIES_SCHEMA_VERSION = 'yellow-goal/provider-capabilities/v1';
const REQUEST_SCHEMA_VERSION = 'yellow-goal/request/v1';
const RUN_EVENT_SCHEMA_VERSION = 'yellow-goal/run-event/v1';
const REQUIRED_OPERATIONS = [
  'capabilities',
  'request.create',
  'request.validate',
  'run',
  'version',
];
const REQUIRED_CAPABILITIES = [
  'run.cancel.os-signal',
  'run.executor.stub',
  'run.gate.noninteractive',
  'run.stdout.jsonl',
  'run.timeout',
];
const STUB_SCENARIOS = [
  'success',
  'failed',
  'budget-exhausted',
  'await-cancel',
];

function captureInvocation() {
  const capturePath = process.env.FAKE_PROVIDER_CAPTURE;
  if (!capturePath) return;
  const line = `${JSON.stringify({ argv: args, env: { ...process.env } })}\n`;
  appendFileSync(capturePath, line);
}

function markReady() {
  const readyPath = process.env.FAKE_PROVIDER_READY;
  if (!readyPath) return;
  appendFileSync(readyPath, `${args[0]}\n`);
}

/** Writes to a piped stdout/stderr are asynchronous on POSIX; awaiting the
 *  write callback (not just the synchronous `.write()` return) is required
 *  before a following `process.exit()`, or the write can be truncated. */
function writeAndWait(stream, text) {
  return new Promise((resolve, reject) => {
    stream.write(text, (err) => (err ? reject(err) : resolve()));
  });
}

async function emit(value) {
  await writeAndWait(process.stdout, `${JSON.stringify(value)}\n`);
}

async function writeStderr(error) {
  await writeAndWait(process.stderr, `${JSON.stringify({ error })}\n`);
}

function argOf(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function installIgnoreSigterm() {
  if (process.env.FAKE_PROVIDER_IGNORE_SIGTERM === '1') {
    process.on('SIGTERM', () => {});
  }
}

/** Waits `ms`, resolving early with 'signal' on a cooperative SIGTERM
 *  (unless FAKE_PROVIDER_IGNORE_SIGTERM=1, in which case only the no-op
 *  handler installed by installIgnoreSigterm() sees it, and this waits out
 *  the full delay). Mirrors how a well-behaved protocol child is expected
 *  to exit gracefully in response to cancellation. */
async function raceSignalOrTimeout(ms) {
  // FAKE_PROVIDER_DEFAULT_SIGNAL=1 installs no SIGTERM listener at all, so
  // the OS default disposition terminates the child by signal (the real
  // engine behaves this way outside an admitted run).
  const ignoreSigterm =
    process.env.FAKE_PROVIDER_IGNORE_SIGTERM === '1' ||
    process.env.FAKE_PROVIDER_DEFAULT_SIGNAL === '1';
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve('timeout');
    }, ms);
    const onSigterm = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve('signal');
    };
    if (!ignoreSigterm) process.once('SIGTERM', onSigterm);
    markReady();
  });
}

/** Optional artificial delay before a probe answers, used to give
 *  cancellation/deadline tests a window to act. `envKey` lets each verb
 *  target its own delay independently (falling back to the shared
 *  FAKE_PROVIDER_DELAY_MS); a cooperative SIGTERM during the delay exits
 *  gracefully and discards the pending response. */
async function maybeCancellableDelay(envKey) {
  const ms = Number(
    process.env[envKey] || process.env.FAKE_PROVIDER_DELAY_MS || '0'
  );
  if (ms <= 0) return;
  const outcome = await raceSignalOrTimeout(ms);
  if (outcome === 'signal') process.exit(1);
}

/** Optional artificial delay after `run.start` (before the terminal
 *  summary), used the same way for mid-run cancellation tests. */
async function maybeCancellableRunDelay() {
  const ms = Number(process.env.FAKE_PROVIDER_RUN_DELAY_MS || '0');
  if (ms <= 0) return 'timeout';
  return raceSignalOrTimeout(ms);
}

function maybeSelfSignal() {
  const signal = process.env.FAKE_PROVIDER_EXIT_SIGNAL;
  if (signal) process.kill(process.pid, signal);
}

// ---------------------------------------------------------------------------
// version
// ---------------------------------------------------------------------------

async function handleVersion() {
  captureInvocation();
  installIgnoreSigterm();
  maybeSelfSignal();
  await maybeCancellableDelay('FAKE_PROVIDER_VERSION_DELAY_MS');
  const version = process.env.FAKE_PROVIDER_VERSION || '0.5.0';
  const mode = process.env.FAKE_PROVIDER_VERSION_MODE || 'ok';
  if (mode === 'empty') process.exit(1);
  if (mode === 'usage-error') {
    await writeStderr({ code: 'USAGE_ERROR', message: 'unknown version flag' });
    process.exit(2);
    return;
  }
  if (mode === 'engine-error') {
    await writeStderr({ code: 'INTERNAL', message: 'version boom' });
    process.exit(1);
    return;
  }
  if (mode === 'malformed') {
    await writeAndWait(process.stdout, 'not-json\n');
    process.exit(0);
    return;
  }
  if (mode === 'valid-then-exit-1') {
    await emit({ engineVersion: version });
    process.exit(1);
    return;
  }
  if (mode === 'valid-with-stderr') {
    await emit({ engineVersion: version });
    await writeAndWait(process.stderr, 'warning: noise\n');
    process.exit(0);
    return;
  }
  await emit({ engineVersion: version });
  process.exit(0);
}

// ---------------------------------------------------------------------------
// capabilities
// ---------------------------------------------------------------------------

function wantsProtocolV2() {
  return argOf('--protocol') === 'v2';
}

function baseCapabilities(version) {
  const v3 = argOf('--protocol') === 'v3';
  const supportedProtocols = [PROTOCOL_V1, PROTOCOL_V2];
  if (v3) supportedProtocols.push(PROTOCOL_V3);
  const real = wantsProtocolV2() || v3;
  return {
    schemaVersion: CAPABILITIES_SCHEMA_VERSION,
    protocolVersion: v3 ? PROTOCOL_V3 : selectedProtocolId(),
    ...(real ? { supportedProtocols } : {}),
    engineVersion: version,
    requestSchemaVersion: REQUEST_SCHEMA_VERSION,
    runEventSchemaVersion: RUN_EVENT_SCHEMA_VERSION,
    operations: [...REQUIRED_OPERATIONS],
    capabilities: [
      ...REQUIRED_CAPABILITIES,
      ...(real ? ['run.executor.agx-claude-code'] : []),
      ...(v3 ? ['run.target-bound'] : []),
    ].sort(),
    stubScenarios: [...STUB_SCENARIOS],
    limits: {
      maxEventBytes: 1_048_576,
      maxQueuedBytes: 4_194_304,
      writerFinalizationTimeoutMs: 5000,
    },
  };
}

function applyCapabilitiesDefect(caps, field) {
  const out = JSON.parse(JSON.stringify(caps));
  switch (field) {
    case 'schemaVersion':
      out.schemaVersion = 'bogus';
      break;
    case 'protocolVersion':
      out.protocolVersion = 'bogus';
      break;
    case 'engineVersion':
      out.engineVersion = 'other-version';
      break;
    case 'requestSchemaVersion':
      out.requestSchemaVersion = 'bogus';
      break;
    case 'runEventSchemaVersion':
      out.runEventSchemaVersion = 'bogus';
      break;
    case 'operations-missing':
      out.operations = out.operations.filter((o) => o !== 'run');
      break;
    case 'supportedProtocols':
      out.supportedProtocols = [PROTOCOL_V1, PROTOCOL_V2];
      break;
    case 'target-bound':
      out.capabilities = out.capabilities.filter(
        (c) => c !== 'run.target-bound'
      );
      break;
    case 'capabilities-missing':
      out.capabilities = out.capabilities.filter((c) => c !== 'run.timeout');
      break;
    case 'scenarios-missing':
      out.stubScenarios = out.stubScenarios.filter((s) => s !== 'await-cancel');
      break;
    case 'limits-maxEventBytes':
      out.limits.maxEventBytes = 1_048_577;
      break;
    case 'limits-maxQueuedBytes':
      out.limits.maxQueuedBytes = 4_194_305;
      break;
    case 'limits-writerFinalizationTimeoutMs':
      out.limits.writerFinalizationTimeoutMs = 60_001;
      break;
    case 'duplicate-operations':
      out.operations = [...out.operations, out.operations[0]];
      break;
    case 'empty-entry':
      out.capabilities = [...out.capabilities, ''];
      break;
    case 'unknown-additive':
      out.unknownField = 'ignored';
      out.capabilities = [...out.capabilities, 'run.extra.unknown'];
      break;
    default:
      break;
  }
  return out;
}

async function handleCapabilities() {
  captureInvocation();
  installIgnoreSigterm();
  maybeSelfSignal();
  await maybeCancellableDelay('FAKE_PROVIDER_CAPABILITIES_DELAY_MS');
  const version = process.env.FAKE_PROVIDER_VERSION || '0.5.0';
  const mode = process.env.FAKE_PROVIDER_CAPABILITIES_MODE || 'ok';
  if (mode === 'empty') process.exit(1);
  if (mode === 'usage-error') {
    await writeStderr({
      code: 'USAGE_ERROR',
      message: 'unknown capabilities flag',
    });
    process.exit(2);
    return;
  }
  if (mode === 'engine-error') {
    await writeStderr({ code: 'INTERNAL', message: 'capabilities boom' });
    process.exit(1);
    return;
  }
  if (mode === 'malformed') {
    await writeAndWait(process.stdout, 'not-json\n');
    process.exit(0);
    return;
  }
  let caps = baseCapabilities(version);
  if (mode.startsWith('defect:')) {
    caps = applyCapabilitiesDefect(caps, mode.slice('defect:'.length));
  }
  await emit(caps);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// run
// ---------------------------------------------------------------------------

function nowIso() {
  return new Date().toISOString();
}

function makeEventFactory(runId) {
  let seq = 0;
  return (type, payload, overrides = {}) => ({
    schemaVersion: RUN_EVENT_SCHEMA_VERSION,
    runId: overrides.runId ?? runId,
    sequence: overrides.sequence ?? seq++,
    timestamp: nowIso(),
    type,
    ...(payload !== undefined ? { payload } : {}),
  });
}

function summaryPayload(status, extra = {}) {
  return {
    status,
    goalText: extra.goalText ?? 'fake goal',
    // FAKE_PROVIDER_COST_USD models a peer that reports spend on a stub run.
    costUsd: Number(process.env.FAKE_PROVIDER_COST_USD || '0'),
    replans: 0,
    reextractions: 0,
    actions: [],
    reason: extra.reason ?? status,
    ...(extra.terminationReason
      ? { terminationReason: extra.terminationReason }
      : {}),
  };
}

function serializeRecords(
  records,
  { crlf = false, blankLineBeforeLast = false, unterminated = false } = {}
) {
  const eol = crlf ? '\r\n' : '\n';
  const lines = records.map((r) => JSON.stringify(r));
  if (blankLineBeforeLast && lines.length > 0)
    lines.splice(lines.length - 1, 0, '');
  let text = `${lines.join(eol)}${eol}`;
  if (unterminated) text = text.slice(0, -eol.length);
  return text;
}

async function writeOut(text) {
  const chunkBytes = Number(process.env.FAKE_PROVIDER_CHUNK_BYTES || '0');
  const chunkDelayMs = Number(process.env.FAKE_PROVIDER_CHUNK_DELAY_MS || '0');
  const buf = Buffer.from(text, 'utf8');
  if (chunkBytes <= 0) {
    await writeAndWait(process.stdout, buf);
    return;
  }
  for (let offset = 0; offset < buf.length; offset += chunkBytes) {
    await writeAndWait(
      process.stdout,
      buf.subarray(offset, offset + chunkBytes)
    );
    if (chunkDelayMs > 0) await delay(chunkDelayMs);
  }
}

function selectedProtocolId() {
  return wantsProtocolV2() ? PROTOCOL_V2 : PROTOCOL_V1;
}

function writeBundleRecord(name, value) {
  const bundle = argOf('--bundle-dir');
  if (!bundle) return;
  mkdirSync(bundle, { recursive: true });
  writeFileSync(join(bundle, name), JSON.stringify(value));
}

function targetManifest() {
  const values = (key) =>
    args.flatMap((arg, index) => (arg === key ? [args[index + 1]] : []));
  return {
    schemaVersion: 'yellow-goal/target-bound-manifest/v1',
    protocolId: PROTOCOL_V3,
    engineVersion: process.env.FAKE_PROVIDER_VERSION || '0.5.0',
    targetRepository: join(process.cwd(), 'fixture-target'),
    baseSha: argOf('--base-sha'),
    requestHash: 'ab'.repeat(32),
    milestonePrompt: argOf('--prompt'),
    promptDigest: '12'.repeat(32),
    allowedPaths: values('--allowed-path'),
    requiredChecks: values('--required-check').map((check) =>
      JSON.parse(check)
    ),
    requiredChecksDigest: '34'.repeat(32),
    roMounts: values('--ro-mount'),
    maxAttempts: Number(argOf('--max-attempts')),
    model: 'fixture-model',
    permissionMode: 'acceptEdits',
    allowedTools: values('--allowed-tool'),
    disallowedTools: values('--disallowed-tool'),
    maxTurns: Number(argOf('--max-turns')),
    caps: {
      perActionUsd: Number(argOf('--per-action-usd')),
      totalUsd: Number(argOf('--total-usd')),
    },
    actionTimeoutMs: 60000,
    runWallClockMs: 120000,
    authMode: argOf('--auth-mode'),
    expiresInMinutes: 15,
    evidence: {
      bundleDir: argOf('--bundle-dir'),
      spendLedgerPath: argOf('--spend-ledger'),
    },
  };
}

async function handleManifest() {
  captureInvocation();
  const version = process.env.FAKE_PROVIDER_VERSION || '0.5.0';
  const body = {
    manifest: {
      schemaVersion: 'yellow-goal/run-manifest/v1',
      protocolId: PROTOCOL_V2,
      engineVersion: version,
      profile: {
        id: argOf('--profile') || 'config-repair',
        version: '2',
        digest: 'ab'.repeat(32),
      },
    },
    manifestHash: 'cd'.repeat(32),
    challenge: 'cdcd-cdcd',
  };
  if (args.includes('--target-bound')) {
    body.manifest = targetManifest();
    // Re-render the same request path with different content after preview.
    const bundle = body.manifest.evidence.bundleDir;
    if (basename(bundle) === 'target-bundle-wrong-turns')
      body.manifest.maxTurns++;
    if (basename(bundle) === 'target-bundle-relative-target')
      body.manifest.targetRepository = '.';
    if (basename(bundle) === 'target-bundle-relative-ledger')
      body.manifest.evidence.spendLedgerPath = 'ledger';
    if (
      basename(bundle) === 'target-bundle-changed-render' &&
      existsSync(join(bundle, 'fake-manifest.json'))
    ) {
      body.manifest.requestHash = 'ac'.repeat(32);
      body.manifestHash = 'dc'.repeat(32);
    }
    delete body.challenge;
  }
  writeBundleRecord('fake-manifest.json', { body, argv: args });
  await emit(body);
  process.exit(0);
}

function targetWorkerFailure(identity, attempts) {
  // A protocol failure can follow spend without a final attempts or cost record.
  const details =
    attempts === undefined
      ? {
          reason: 'engine-error',
          evidence: { stage: 'protocol' },
        }
      : {
          attempts,
          // The engine sums known costs even if a later cost is null.
          totalCostUsd: 0.25,
          attemptIndex: 2,
          reason: 'cost-unmetered',
          evidence: { stage: 'worker' },
        };
  return {
    payload: { ...identity, outcome: 'worker-failed', ...details },
    stderr: {
      code: 'RUN_WORKER_FAILED',
      message: details.reason,
      approvalId: identity.approvalId,
    },
  };
}

function targetSummary(mode, identity, bundleDir) {
  if (mode === 'engine-error') return targetWorkerFailure(identity);
  const failed = mode === 'worker-failed';
  const rejected = ['verification-rejected', 'exhausted'].includes(mode);
  const attempts = [
    {
      attemptIndex: 1,
      accepted: false,
      reasons: ['check failed'],
      candidatePatchBytes: 35,
      outOfScopeChangesCount: 0,
    },
  ];
  if (failed) return targetWorkerFailure(identity, attempts);
  const outOfScopeChanges =
    rejected || mode === 'verified-stripped' ? ['other.txt'] : [];
  attempts.push({
    attemptIndex: 2,
    accepted: !rejected,
    reasons: rejected ? ['check failed'] : [],
    candidatePatchBytes: 78,
    outOfScopeChangesCount: outOfScopeChanges.length,
  });
  if (mode === 'incomplete-bundle')
    return failedPublication(identity, bundleDir, attempts);
  return targetVerdict(
    {
      ...identity,
      attempts,
      totalCostUsd: 0.75,
      bundleDir,
      outOfScopeChanges,
      outOfScopeChangesCount: outOfScopeChanges.length,
    },
    rejected
  );
}

function targetVerdict(summary, rejected) {
  const { approvalId } = summary;
  if (rejected) {
    return {
      payload: {
        ...summary,
        outcome: 'verification-rejected',
        stopReason: 'max-attempts',
        reasons: ['check failed'],
      },
      stderr: {
        code: 'RUN_VERIFICATION_REJECTED',
        message: 'check failed',
        approvalId,
      },
    };
  }
  return {
    payload: {
      ...summary,
      outcome: 'verified',
      candidateCommit: 'e'.repeat(40),
      candidateBranch: `refs/heads/goal-gen/candidate/${approvalId}`,
    },
    stderr: null,
  };
}

function applyTargetStartDefect(mode, payload) {
  if (mode === 'simulation') payload.simulation = true;
  if (mode === 'wrong-target') payload.targetRepositoryHonored = false;
  if (mode === 'missing-approval') delete payload.approvalId;
  if (mode === 'wrong-hash') payload.manifestHash = 'f'.repeat(64);
  if (mode === 'wrong-limit') payload.maxAttempts = 3;
}

function failedPublication(identity, bundleDir, attempts) {
  return {
    payload: {
      ...identity,
      attempts,
      totalCostUsd: 0.75,
      outcome: 'worker-failed',
      attemptIndex: 2,
      reason: 'candidate-publish-failed',
      evidence: { stage: 'ref-update', bundleDir, bundleComplete: false },
    },
    stderr: {
      code: 'RUN_WORKER_FAILED',
      message: 'candidate publication failed',
      approvalId: identity.approvalId,
    },
  };
}

function applyTargetSummaryDefect(mode, payload) {
  if (mode === 'wrong-base') payload.baseSha = 'b'.repeat(40);
  if (mode === 'wrong-total') payload.totalCostUsd = 0.5;
  if (mode === 'false-verdict') payload.attempts[1].accepted = false;
  if (mode === 'base-as-candidate') payload.candidateCommit = payload.baseSha;
  if (mode === 'missing-commit') delete payload.candidateCommit;
  if (mode === 'missing-branch') delete payload.candidateBranch;
  if (mode === 'missing-bundle') delete payload.bundleDir;
}

function applyTargetStreamDefect(mode, records) {
  const [start, , secondSpend] = records;
  const summary = records.at(-1);
  applyTargetStartDefect(mode, start.payload);
  applyTargetSummaryDefect(mode, summary.payload);
  if (mode === 'wrong-approval') secondSpend.payload.approvalId = randomUUID();
  if (mode === 'bad-sequence') secondSpend.sequence++;
  if (mode === 'duplicate-attempt') secondSpend.payload.attemptIndex = 1;
  if (mode === 'invalid-approval') {
    for (const record of records) record.payload.approvalId = 'invalid';
    summary.payload.candidateBranch = 'refs/heads/goal-gen/candidate/invalid';
  }
  if (mode === 'missing-summary') records.pop();
}

// A rejected first attempt, followed by a second attempt. The approval
// filename selects a fixture, never an executable or a real approval.
async function handleTargetRun(mode, approvalId, event) {
  const { targetRepository, baseSha, maxAttempts, roMounts, caps, evidence } =
    targetManifest();
  const identity = {
    approvalId,
    manifestHash: 'cd'.repeat(32),
    targetRepositoryHonored: true,
    baseSha,
  };
  const start = event('run.start', {
    ...identity,
    protocolVersion: PROTOCOL_V3,
    executor: 'agx-claude-code',
    simulation: false,
    targetRepository,
    maxAttempts,
    roMounts,
    caps,
  });
  if (VIOLATION_MODES.includes(mode)) {
    if (mode === 'start-violation') start.payload.manifestHash = 'f'.repeat(64);
    return handleViolationRun(mode, start, event);
  }
  const failed = mode === 'worker-failed';
  const indices = mode === 'engine-error' ? [1] : [1, 2];
  const spends = indices.map((attemptIndex) => {
    const unmetered = failed && attemptIndex === 2;
    return event('run.spend', {
      approvalId,
      attemptIndex,
      costUsd: unmetered ? null : attemptIndex * 0.25,
      turns: 2,
      durationMs: 50,
      exitClass: unmetered ? 'cost-unmetered' : 'success',
    });
  });
  const { payload, stderr } = targetSummary(mode, identity, evidence.bundleDir);
  if (mode === 'exhausted') payload.stopReason = 'budget-exhausted';
  const records = [start, ...spends, event('run.summary', payload)];
  applyTargetStreamDefect(mode, records);
  writeBundleRecord('fake-run.json', { argv: args, events: records, stderr });
  let wire = serializeRecords(records);
  if (mode === 'malformed') wire = 'not-json\n' + wire;
  if (mode === 'truncated') wire = wire.slice(0, -8);
  await writeOut(wire);
  if (stderr) await writeStderr(stderr);
  process.exit(stderr ? 1 : 0);
}

/** Emits output the consumer must reject, then behaves like an engine that is
 *  still working. Two modes finish on their own after a valid start. The
 *  others run until SIGTERM and then need time to clean up. The first records
 *  go out in one write, so they normally arrive as one chunk;
 *  violation-then-overspend and late-unknown-status report a second spend
 *  after the validator has already rejected the first.
 *  fake-end.json proves the engine reached its own end. */
async function handleViolationRun(mode, start, event) {
  const finishesOnItsOwn = mode === 'late-violation' || mode === 'late-framing';
  const ending = raceSignalOrTimeout(finishesOnItsOwn ? 300 : 20000);
  const spend = (attemptIndex, costUsd, envelope = {}) =>
    event(
      'run.spend',
      {
        approvalId: start.payload.approvalId,
        attemptIndex,
        costUsd,
        turns: 2,
        durationMs: 50,
        exitClass: 'success',
      },
      envelope
    );
  const rejected = spend(
    1,
    mode.startsWith('over-budget') ? 1.5 : 0.25,
    mode === 'over-budget' ? {} : { sequence: 9 }
  );
  if (mode === 'late-blank-status') rejected.payload.exitClass = '\u2003';
  const unreadable = {
    'late-framing': 'not-json\n',
    'unreadable-spend': '{"type":"run.spend",oops}\n',
  };
  await writeOut(
    serializeRecords([start]) +
      (unreadable[mode] ?? serializeRecords([rejected]))
  );
  if (mode === 'violation-then-overspend' || mode === 'late-unknown-status') {
    await delay(100);
    const late = spend(2, 1.5);
    if (mode === 'late-unknown-status') late.payload.exitClass = 'success\u2800';
    await writeOut(serializeRecords([late]));
  }
  const endedBy = await ending;
  // More than a pipe buffer: blocks unless the consumer keeps reading.
  await writeOut(`${'x'.repeat(1_048_576)}\n`);
  await delay(100);
  writeBundleRecord('fake-end.json', { endedBy });
  await writeStderr({
    code: 'RUN_WORKER_FAILED',
    message: `fake end ${process.env.ANTHROPIC_API_KEY ?? ''}`,
  });
  process.exit(endedBy === 'signal' ? 1 : 0);
}

const VIOLATION_MODES = [
  'late-violation',
  'late-framing',
  'late-blank-status',
  'late-unknown-status',
  'start-violation',
  'over-budget',
  'over-budget-bad-sequence',
  'violation-then-overspend',
  'unreadable-spend',
];

async function handleRealRun() {
  captureInvocation();
  if (args.includes('--yes') || args.some((arg) => arg.startsWith('--yes='))) {
    await writeStderr({
      code: 'USAGE_ERROR',
      message: '--yes is rejected on a real run',
    });
    process.exit(2);
    return;
  }
  const approval = argOf('--approval') || '';
  const approvalBase = basename(approval);
  const mode = approvalBase.startsWith('mode-')
    ? approvalBase.slice('mode-'.length).replace(/\.json$/, '')
    : 'verified';
  const approvalId = '11111111-1111-4111-8111-111111111111';
  const bundleDir = argOf('--bundle-dir');
  const runId = process.env.FAKE_PROVIDER_RUN_ID || randomUUID();
  const event = makeEventFactory(runId);
  if (argOf('--protocol') === 'v3' && !mode.startsWith('refusal')) {
    return handleTargetRun(mode, approvalId, event);
  }
  const startPayload = {
    protocolVersion: PROTOCOL_V2,
    executor: 'agx-claude-code',
    simulation: ['simulation-true', 'start-violation'].includes(mode),
    targetRepositoryHonored: mode === 'target-honored',
    manifestHash: 'cd'.repeat(32),
    profile: {
      id: 'config-repair',
      version: '2',
      digest: 'ab'.repeat(32),
    },
    caps: { perActionUsd: 1, totalUsd: 5 },
  };
  if (mode !== 'missing-approval') startPayload.approvalId = approvalId;
  const start = () => event('run.start', startPayload);
  const spend = (extra = {}) =>
    event('run.spend', {
      approvalId,
      costUsd: 0.25,
      turns: 3,
      durationMs: 40,
      exitClass: 'success',
      ...extra,
    });
  const summary = (outcome, extra = {}) =>
    event('run.summary', {
      outcome,
      approvalId,
      targetRepositoryHonored: false,
      ...extra,
    });

  if (VIOLATION_MODES.includes(mode)) {
    return handleViolationRun(mode, start(), event);
  }

  // Mark ready for cancellation only after publishing the intended events.
  if (
    ['wait', 'wait-before-start', 'wait-after-invalid-summary'].includes(mode)
  ) {
    if (mode === 'wait') await writeOut(serializeRecords([start()]));
    if (mode === 'wait-after-invalid-summary') {
      await writeOut(
        serializeRecords([
          start(),
          spend({ exitClass: 'budget' }),
          summary('verified', { bundleDir, outOfScopeChanges: [] }),
        ])
      );
    }
    await raceSignalOrTimeout(20_000);
    await writeStderr({ code: 'RUN_CANCELLED', message: 'fake cancel' });
    process.exit(1);
  }

  let records = [];
  let stderrError = null;
  let exitCode = 0;
  if (mode === 'verification-rejected') {
    records = [
      start(),
      spend(),
      summary('verification-rejected', {
        bundleDir,
        reasons: ['mismatch'],
        outOfScopeChanges: [],
      }),
    ];
    stderrError = {
      code: 'RUN_VERIFICATION_REJECTED',
      message: 'verification rejected the candidate: mismatch',
      approvalId,
    };
    exitCode = 1;
  } else if (mode === 'worker-failed') {
    records = [
      start(),
      spend(),
      summary('worker-failed', {
        reason: 'error-result',
        evidence: { stage: 'worker' },
      }),
    ];
    stderrError = {
      code: 'RUN_WORKER_FAILED',
      message: 'worker run failed: error-result',
      approvalId,
    };
    exitCode = 1;
  } else if (mode === 'pre-spawn') {
    records = [
      start(),
      summary('worker-failed', {
        reason: 'wall-clock',
        evidence: { stage: 'before-spawn' },
      }),
    ];
    stderrError = {
      code: 'RUN_WORKER_FAILED',
      message: 'worker run failed: wall-clock',
      approvalId,
    };
    exitCode = 1;
  } else if (mode === 'refusal' || mode === 'refusal-odd-code') {
    stderrError = {
      code:
        mode === 'refusal'
          ? 'APPROVAL_MISSING'
          : `ODD ${process.env.ANTHROPIC_API_KEY}`,
      message: `approval file is missing ${process.env.ANTHROPIC_API_KEY ?? ''}`,
    };
    exitCode = Number(process.env.FAKE_PROVIDER_EXIT_CODE || '1');
  } else if (mode === 'refusal-fragment') {
    await writeOut('{"type":"run.start"');
    stderrError = {
      code: 'APPROVAL_MISSING',
      message: 'approval file is missing',
    };
    exitCode = 1;
  } else if (mode === 'refusal-usage' || mode === 'refusal-fragment-usage') {
    if (mode === 'refusal-fragment-usage') await writeOut('{"type":"run.start"');
    stderrError = { code: 'USAGE_ERROR', message: 'invalid argument' };
    exitCode = 2;
  } else if (mode === 'refusal-known') {
    stderrError = {
      code: 'APPROVAL_CONSUMED',
      message: 'approval was already consumed',
      approvalId,
    };
    exitCode = 1;
  } else if (mode === 'refusal-run-code') {
    // A run code without events is a lost stream, not a refusal.
    stderrError = { code: 'RUN_WORKER_FAILED', message: 'worker failed' };
    exitCode = 1;
  } else if (mode === 'refusal-verification-code') {
    stderrError = {
      code: 'RUN_VERIFICATION_REJECTED',
      message: 'verification rejected the candidate',
      approvalId,
    };
    exitCode = 1;
  } else if (mode === 'refusal-bad-approval' || mode === 'refusal-empty-id') {
    stderrError = {
      code: 'APPROVAL_CONSUMED',
      message: 'approval was already consumed',
      approvalId: mode === 'refusal-empty-id' ? '' : 'invalid',
    };
    exitCode = 1;
  } else if (mode === 'double-spend') {
    records = [
      start(),
      spend(),
      spend(),
      summary('verified', { bundleDir, outOfScopeChanges: [] }),
    ];
  } else {
    const overrides = {
      'verified-budget': { exitClass: 'budget' },
      'verified-unknown': { exitClass: 'success\u2800' },
      'verified-unmetered': { costUsd: null },
    }[mode];
    records = [
      start(),
      spend(overrides),
      summary('verified', { bundleDir, outOfScopeChanges: [] }),
    ];
  }
  writeBundleRecord('fake-run.json', {
    argv: args,
    events: records,
    stderr: stderrError,
  });
  if (records.length > 0) await writeOut(serializeRecords(records));
  if (stderrError) await writeStderr(stderrError);
  process.exit(exitCode);
}

async function handleRun() {
  if (args[1] === 'manifest') {
    await handleManifest();
    return;
  }
  if (args[1] === 'approve') {
    captureInvocation();
    writeBundleRecord('fake-run.json', {
      argv: args,
      events: [],
      stderr: null,
    });
    await writeStderr({
      code: 'USAGE_ERROR',
      message: 'run approve is not a consumer operation',
    });
    process.exit(2);
    return;
  }
  if (argOf('--executor') === 'agx-claude-code') {
    await handleRealRun();
    return;
  }
  captureInvocation();
  installIgnoreSigterm();
  maybeSelfSignal();
  await maybeCancellableDelay('FAKE_PROVIDER_RUN_START_DELAY_MS');

  // FAKE_PROVIDER_REPORT_SCENARIO models a peer that ignores the requested
  // scenario and reports a different one in run.start and its terminal.
  const scenario =
    process.env.FAKE_PROVIDER_REPORT_SCENARIO ||
    argOf('--stub-scenario') ||
    'success';
  const timeoutRaw = argOf('--timeout-ms');
  const timeoutMs = timeoutRaw !== undefined ? Number(timeoutRaw) : undefined;
  const runId = process.env.FAKE_PROVIDER_RUN_ID || randomUUID();
  const mode = process.env.FAKE_PROVIDER_RUN_MODE || 'ok';
  const event = makeEventFactory(runId);

  if (mode === 'no-output') {
    const stderrJson = process.env.FAKE_PROVIDER_PREFLIGHT_STDERR;
    if (stderrJson) {
      await writeAndWait(
        process.stderr,
        stderrJson.endsWith('\n') ? stderrJson : `${stderrJson}\n`
      );
    }
    process.exit(Number(process.env.FAKE_PROVIDER_EXIT_CODE || '1'));
    return;
  }

  const startEvent = () =>
    event('run.start', {
      protocolVersion: selectedProtocolId(),
      executor: 'stub',
      stubScenario: scenario,
      simulation: true,
      targetRepositoryHonored: false,
    });

  if (mode === 'ok' && scenario === 'await-cancel') {
    await writeOut(serializeRecords([startEvent(), event('stub.waiting', {})]));
    const effectiveTimeout = Number.isSafeInteger(timeoutMs) ? timeoutMs : 5000;
    const result = await raceSignalOrTimeout(effectiveTimeout);
    const terminationReason = result === 'signal' ? 'signal' : 'timeout';
    const code =
      terminationReason === 'signal' ? 'RUN_CANCELLED' : 'RUN_TIMEOUT';
    const message = `stub ${terminationReason} cancellation`;
    await writeOut(
      serializeRecords([
        event(
          'run.summary',
          summaryPayload('cancelled', { reason: message, terminationReason })
        ),
      ])
    );
    await writeAndWait(
      process.stderr,
      `${JSON.stringify({ error: { code, message } })}\n`
    );
    process.exit(1);
    return;
  }

  if (mode === 'malformed-json') {
    await writeOut(serializeRecords([startEvent()]));
    await writeOut('not-json\n');
    process.exit(1);
    return;
  }

  // Models a cancellation that lands mid-stream, before run.summary is ever
  // emitted: the stream stays incomplete, which the consumer must treat as
  // transport (not a protocol violation) when a local cause was recorded.
  if (mode === 'interrupted-before-summary') {
    await writeOut(serializeRecords([startEvent()]));
    const delayMs = Number(process.env.FAKE_PROVIDER_RUN_DELAY_MS || '5000');
    const outcome = await raceSignalOrTimeout(delayMs);
    if (outcome === 'signal') {
      process.exit(1);
      return;
    }
    await writeOut(
      serializeRecords([event('run.summary', summaryPayload('succeeded'))])
    );
    process.exit(0);
    return;
  }

  let records;
  let stderrText = '';
  let exitCode = 0;
  let serializeOpts = {};

  switch (mode) {
    case 'ok': {
      if (scenario === 'failed') {
        records = [
          startEvent(),
          event(
            'run.summary',
            summaryPayload('failed', { reason: 'deterministic stub failure' })
          ),
        ];
        stderrText = `${JSON.stringify({ error: { code: 'RUN_FAILED', message: 'deterministic stub failure' } })}\n`;
        exitCode = 1;
      } else if (scenario === 'budget-exhausted') {
        records = [
          startEvent(),
          event(
            'run.summary',
            summaryPayload('budget-exhausted', { reason: 'budget exhausted' })
          ),
        ];
        stderrText = `${JSON.stringify({ error: { code: 'RUN_BUDGET_EXHAUSTED', message: 'budget exhausted' } })}\n`;
        exitCode = 1;
      } else {
        records = [
          startEvent(),
          event('run.summary', summaryPayload('succeeded')),
        ];
      }
      break;
    }
    case 'gate-required': {
      const kind = process.env.FAKE_PROVIDER_GATE_KIND || 'dod';
      records = [
        startEvent(),
        event('gate.required', { kind }),
        event(
          'run.summary',
          summaryPayload('cancelled', {
            reason: 'gate required',
            terminationReason: 'gate-required',
          })
        ),
      ];
      stderrText = `${JSON.stringify({ error: { code: 'RUN_GATE_REQUIRED', message: 'gate required' } })}\n`;
      exitCode = 1;
      break;
    }
    case 'wrong-schema-version': {
      const start = startEvent();
      start.schemaVersion = 'bogus/v0';
      records = [start, event('run.summary', summaryPayload('succeeded'))];
      break;
    }
    case 'missing-start': {
      records = [event('run.summary', summaryPayload('succeeded'))];
      break;
    }
    case 'duplicate-start': {
      records = [
        startEvent(),
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
      ];
      break;
    }
    case 'event-after-summary': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
        event('stub.trailing', {}),
      ];
      break;
    }
    case 'duplicate-summary': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
        event('run.summary', summaryPayload('succeeded')),
      ];
      break;
    }
    case 'sequence-gap': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded'), { sequence: 5 }),
      ];
      break;
    }
    case 'sequence-duplicate': {
      const start = startEvent();
      records = [
        start,
        event('run.summary', summaryPayload('succeeded'), {
          sequence: start.sequence,
        }),
      ];
      break;
    }
    case 'runid-change': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded'), {
          runId: randomUUID(),
        }),
      ];
      break;
    }
    case 'unterminated': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
      ];
      serializeOpts = { unterminated: true };
      break;
    }
    case 'blank-line': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
      ];
      serializeOpts = { blankLineBeforeLast: true };
      break;
    }
    case 'crlf': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
      ];
      serializeOpts = { crlf: true };
      break;
    }
    case 'oversized-record': {
      const padBytes = Number(process.env.FAKE_PROVIDER_PAD_BYTES || '2000000');
      records = [
        startEvent(),
        event(
          'run.summary',
          summaryPayload('succeeded', { goalText: 'x'.repeat(padBytes) })
        ),
      ];
      break;
    }
    case 'stderr-mismatch': {
      records = [
        startEvent(),
        event(
          'run.summary',
          summaryPayload('failed', { reason: 'stub failure' })
        ),
      ];
      stderrText = `${JSON.stringify({ error: { code: 'RUN_BUDGET_EXHAUSTED', message: 'stub failure' } })}\n`;
      exitCode = 1;
      break;
    }
    case 'stderr-multiline': {
      records = [
        startEvent(),
        event(
          'run.summary',
          summaryPayload('failed', { reason: 'stub failure' })
        ),
      ];
      const line = JSON.stringify({
        error: { code: 'RUN_FAILED', message: 'stub failure' },
      });
      stderrText = `${line}\n${line}\n`;
      exitCode = 1;
      break;
    }
    case 'stderr-empty-on-failure': {
      records = [
        startEvent(),
        event(
          'run.summary',
          summaryPayload('failed', { reason: 'stub failure' })
        ),
      ];
      exitCode = 1;
      break;
    }
    case 'exit-code-mismatch': {
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
      ];
      exitCode = 1;
      break;
    }
    case 'premature-exit': {
      records = [startEvent()];
      exitCode = 1;
      break;
    }
    default:
      records = [
        startEvent(),
        event('run.summary', summaryPayload('succeeded')),
      ];
  }

  if (records.length > 0)
    await writeOut(serializeRecords(records, serializeOpts));
  if (stderrText) await writeAndWait(process.stderr, stderrText);
  // The terminal record (if any) is already fully written above; a
  // cooperative SIGTERM arriving during this optional hold does not change
  // the outcome that was already committed to stdout/stderr, so exit with
  // the same planned code either way. This models "terminal streamed, then
  // a delayed close, then a race with cancellation" tests.
  await maybeCancellableRunDelay();
  process.exit(exitCode);
}

// ---------------------------------------------------------------------------

// FAKE_PROVIDER_LEAK_VERB makes one step fail with the forwarded API key in
// its error message.
if (
  process.env.FAKE_PROVIDER_LEAK_VERB ===
  args.slice(0, 2).join(' ').replace(/ --.*/, '')
) {
  await writeStderr({
    code: 'INTERNAL',
    message: `rejected ${process.env.ANTHROPIC_API_KEY}`,
  });
  process.exit(1);
}

switch (args[0]) {
  case 'version':
    handleVersion();
    break;
  case 'capabilities':
    handleCapabilities();
    break;
  case 'run':
    handleRun();
    break;
  default:
    await writeStderr({
      code: 'USAGE_ERROR',
      message: `unknown fake provider verb ${args[0] ?? ''}`,
    });
    process.exit(2);
}
