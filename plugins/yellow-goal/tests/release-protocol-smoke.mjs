// Explicit released-artifact Provider Protocol v2 smoke through the consumer
// CLI. Not discovered by the fake-only unit suite. Exercises offline v3 manifest rendering and the fixed
// `run-stub` operation against the installed public engine: every scenario,
// the noninteractive DoD gate, the engine timeout and a consumer-forwarded
// SIGTERM. A failing `claude`/`codex` trap sits first on PATH and the scratch
// target's sentinel, HEAD, tree and status are snapshotted before and after.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PINNED_ENGINE_VERSION } from '../dist/pin.js';
import { validateTargetManifest } from '../dist/target-manifest.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');
const bin = process.env.GOAL_GEN_BIN;
assert.ok(
  bin && path.isAbsolute(bin),
  'GOAL_GEN_BIN must be the absolute installed release executable'
);
const scratch = mkdtempSync(path.join(tmpdir(), 'goal-release-protocol-'));
const trapDir = path.join(scratch, 'provider-trap-bin');
const trapMarker = path.join(scratch, 'provider-invoked');
mkdirSync(trapDir);
for (const name of ['claude', 'codex']) {
  const trap = path.join(trapDir, name);
  writeFileSync(
    trap,
    `#!/bin/sh\nprintf attempted > '${trapMarker}'\nexit 97\n`
  );
  chmodSync(trap, 0o755);
}
const env = {
  PATH: `${trapDir}${path.delimiter}${process.env.PATH ?? ''}`,
  HOME: path.join(scratch, 'home'),
  TMPDIR: path.join(scratch, 'tmp'),
  GOAL_GEN_BIN: bin,
  NODE_OPTIONS: '',
};
mkdirSync(env.HOME);
mkdirSync(env.TMPDIR);
let checks = 0;

function invoke(executable, args, extra = {}) {
  const result = spawnSync(executable, args, {
    env: { ...env, ...extra },
    encoding: 'utf8',
    timeout: 60_000,
    killSignal: 'SIGKILL',
    shell: false,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  checks++;
  return result;
}
function json(text) {
  assert.equal(text.trim().split(/\r?\n/).length, 1, text);
  return JSON.parse(text);
}
function git(target, args) {
  const result = invoke('git', ['-C', target, ...args]);
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
function snapshot(target, sentinel) {
  return {
    head: git(target, ['rev-parse', 'HEAD']).trim(),
    tree: git(target, ['write-tree']).trim(),
    status: git(target, ['status', '--porcelain=v1']),
    sentinel: readFileSync(sentinel, 'utf8'),
  };
}
function runStub(args) {
  const result = invoke(process.execPath, [cli, 'run-stub', ...args]);
  return { result, body: json(result.stdout) };
}
function expectFailure(args, code, extra = {}) {
  const { result, body } = runStub(args);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(body.ok, false);
  assert.equal(body.operation, 'run-stub');
  assert.equal(body.error.code, code, JSON.stringify(body.error));
  for (const [key, value] of Object.entries(extra)) {
    assert.equal(body.error[key], value, `${key} on ${code}`);
  }
  assert.match(result.stderr, new RegExp(`^${code}:`));
  return body;
}

try {
  const target = path.join(scratch, 'target');
  mkdirSync(target);
  const sentinel = path.join(target, 'protocol-smoke-sentinel.txt');
  writeFileSync(sentinel, 'public target remains unchanged\n');
  assert.equal(invoke('git', ['-C', target, 'init', '-q']).status, 0);
  git(target, ['add', 'protocol-smoke-sentinel.txt']);
  git(target, [
    '-c',
    'user.name=smoke',
    '-c',
    'user.email=smoke@invalid',
    'commit',
    '-q',
    '-m',
    'fixture',
  ]);
  const before = snapshot(target, sentinel);

  // Canonical request via the read-only bridge, then the same stub-only
  // consent fields the engine's own installed smoke applies.
  const request = path.join(scratch, 'request.json');
  const created = invoke(process.execPath, [
    cli,
    'request',
    'create',
    '--repo',
    target,
    '--goal',
    'protocol smoke',
    '--output',
    request,
  ]);
  assert.equal(created.status, 0, created.stderr);
  const packet = JSON.parse(readFileSync(request, 'utf8'));
  packet.mode = 'approved-implementation';
  packet.constraints = {
    ...(packet.constraints ?? {}),
    readOnlyTarget: false,
    allowTargetEdits: true,
  };
  packet.orchestration = {
    ...(packet.orchestration ?? {}),
    permissionProfile: 'implement',
    execution: { autoConfirmDod: true },
  };
  writeFileSync(request, `${JSON.stringify(packet)}\n`);
  const validated = invoke(process.execPath, [
    cli,
    'request',
    'validate',
    request,
  ]);
  assert.equal(validated.status, 0, validated.stderr);

  // Offline rendering has no approval path or executor. Never start a v3 worker.
  const expected = {
    baseSha: before.head, prompt: 'Check the fixture', maxAttempts: 2, maxTurns: '3',
    allowedPaths: ['src/**'], roMounts: [], allowedTools: ['Read(./**)'],
    requiredChecks: [JSON.stringify({ id: 'fixture', command: 'true', cwd: '.' })],
    bundleDir: path.join(scratch, 'bundle'), spendLedger: path.join(scratch, 'ledger'),
    perActionUsd: '0.5', totalUsd: '1', authMode: 'subscription',
  };
  const flags = [
    '--base-sha', expected.baseSha,
    '--prompt', expected.prompt, '--allowed-path', expected.allowedPaths[0],
    '--required-check', expected.requiredChecks[0],
    '--max-attempts', String(expected.maxAttempts), '--max-turns', expected.maxTurns,
    '--per-action-usd', expected.perActionUsd, '--total-usd', expected.totalUsd,
    '--auth-mode', expected.authMode, '--allowed-tool', expected.allowedTools[0],
    '--bundle-dir', expected.bundleDir,
    '--spend-ledger', expected.spendLedger,
  ];
  const rendered = invoke(bin, [
    'run', 'manifest', '--target-bound', ...flags, '--json', '--', request,
  ]);
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.equal(rendered.stderr, '');
  validateTargetManifest(json(rendered.stdout), expected);
  // Exercise the actual bridge without creating an approval or a worker.
  const missing = path.join(scratch, 'no-approval');
  const preview = invoke(process.execPath, [
    cli, 'run-target-bound', '--preview', '--approval', missing, ...flags, '--', request,
  ]);
  assert.equal(preview.status, 0, preview.stderr || preview.stdout);
  const result = json(preview.stdout);
  assert.equal(result.outcome, 'preview');
  assert.equal(result.eventCount, 0);
  assert.deepEqual(result.manifest, json(rendered.stdout));
  assert.equal(existsSync(missing), false);
  assert.equal(existsSync(expected.bundleDir), false);
  assert.equal(existsSync(expected.spendLedger), false);

  // success
  {
    const { result, body } = runStub([
      request,
      '--scenario',
      'success',
      '--yes',
    ]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.equal(body.ok, true);
    assert.equal(body.operation, 'run-stub');
    assert.equal(body.engineVersion, PINNED_ENGINE_VERSION);
    assert.equal(body.protocolVersion, 'yellow-goal/provider-protocol/v2');
    assert.ok(typeof body.runId === 'string' && body.runId.length > 0);
    assert.ok(Number.isSafeInteger(body.eventCount) && body.eventCount > 1);
    assert.equal(body.summary.status, 'succeeded');
    assert.equal(body.summary.costUsd, 0);
    assert.ok(!('events' in body));
  }
  // deterministic failures
  expectFailure([request, '--scenario', 'failed', '--yes'], 'GOAL_RUN_FAILED', {
    terminalStatus: 'failed',
  });
  expectFailure(
    [request, '--scenario', 'budget-exhausted', '--yes'],
    'GOAL_RUN_BUDGET_EXHAUSTED',
    { terminalStatus: 'budget-exhausted' }
  );
  // noninteractive DoD gate: no --yes and autoConfirmDod false
  const gated = path.join(scratch, 'gated.json');
  writeFileSync(
    gated,
    `${JSON.stringify({
      ...packet,
      orchestration: {
        ...packet.orchestration,
        execution: { autoConfirmDod: false },
      },
    })}\n`
  );
  expectFailure([gated, '--scenario', 'success'], 'GOAL_RUN_GATE_REQUIRED', {
    terminalStatus: 'cancelled',
    terminationReason: 'gate-required',
    gateKind: 'dod',
  });
  // engine timeout
  expectFailure(
    [request, '--scenario', 'await-cancel', '--timeout-ms', '5', '--yes'],
    'GOAL_RUN_ENGINE_TIMEOUT',
    { terminalStatus: 'cancelled', terminationReason: 'timeout' }
  );
  // consumer-forwarded SIGTERM through the CLI
  {
    const child = spawn(
      process.execPath,
      [
        cli,
        'run-stub',
        request,
        '--scenario',
        'await-cancel',
        '--timeout-ms',
        '30000',
        '--yes',
      ],
      { env, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    // Allow all three cold engine starts on loaded runners. A signal during
    // discovery exercises no forwarding and produces no runId.
    const cancel = setTimeout(() => child.kill('SIGTERM'), 10_000);
    const exit = await new Promise((resolve, reject) => {
      // Bounded like every invoke(): a stalled consumer or engine must fail
      // the gate, never hang it.
      const watchdog = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('forwarded-SIGTERM smoke did not close within 60s'));
      }, 60_000);
      child.once('close', (code, signal) => {
        clearTimeout(cancel);
        clearTimeout(watchdog);
        resolve({ code, signal });
      });
    });
    checks++;
    assert.equal(
      exit.signal,
      null,
      'consumer must exit normally after forwarding'
    );
    assert.equal(exit.code, 1, stderr);
    const body = json(stdout);
    assert.equal(body.ok, false);
    assert.equal(
      body.error.code,
      'GOAL_RUN_CANCELLED',
      JSON.stringify(body.error)
    );
    assert.equal(body.error.localCause, 'caller-cancelled');
    assert.ok(
      typeof body.error.runId === 'string' && body.error.runId.length > 0
    );
  }
  // fixed authority: no executor/protocol selectors
  for (const args of [
    [request, '--executor', 'claude-code'],
    [request, '--protocol', 'v1'],
    [request, '--scenario', 'nope'],
    [request, '--scenario', 'await-cancel'],
    [],
  ]) {
    const usage = invoke(process.execPath, [cli, 'run-stub', ...args]);
    assert.equal(usage.status, 2, usage.stderr);
    assert.equal(json(usage.stdout).error.code, 'GOAL_INVALID_INPUT');
  }

  assert.deepEqual(snapshot(target, sentinel), before, 'target changed');
  assert.throws(() => readFileSync(trapMarker), 'a real provider was invoked');
  process.stdout.write(
    `release protocol smoke passed: ${checks} invocations; stub-only run-stub through the public asset, no provider invocation, target unchanged\n`
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
