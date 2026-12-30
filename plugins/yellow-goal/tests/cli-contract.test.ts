/**
 * Black-box contract: build the CLI into a scratch dir and spawn it against
 * an env-driven fake `goal-gen` on PATH. Never a real engine.
 */
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PINNED_ENGINE_VERSION } from '../src/pin.js';

const execFileAsync = promisify(execFile);
const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const fixturePath = path.join(
  packageRoot,
  'tests',
  'fixtures',
  'fake-engine.mjs'
);

let buildDir: string;
let cliPath: string;
let scratch: string;

beforeAll(() => {
  buildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yellow-goal-build-'));
  cliPath = path.join(buildDir, 'cli.js');
  execFileSync(
    'node',
    [
      path.join(packageRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
      '-p',
      'tsconfig.json',
      '--outDir',
      buildDir,
    ],
    { cwd: packageRoot, stdio: 'inherit' }
  );
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'yellow-goal-scratch-'));
}, 60_000);

afterAll(() => {
  if (buildDir) fs.rmSync(buildDir, { recursive: true, force: true });
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

interface CliRun {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

async function runCli(
  args: readonly string[],
  extraEnv: NodeJS.ProcessEnv = {}
): Promise<CliRun> {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [cliPath, ...args],
      {
        env: {
          ...process.env,
          GOAL_GEN_BIN: process.execPath,
          NODE_OPTIONS: `--import=${pathToFileURL(fixturePath).href}`,
          FAKE_GOAL_CLI_PATH: cliPath,
          ...extraEnv,
        },
        timeout: 10_000,
        killSignal: 'SIGKILL',
      }
    );
    return { stdout, stderr, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout: string; stderr: string; code: number };
    return { stdout: e.stdout, stderr: e.stderr, exitCode: e.code };
  }
}

function parseSingleJsonLine(stdout: string): unknown {
  const lines = stdout.split('\n').filter((line) => line.length > 0);
  expect(lines).toHaveLength(1);
  return JSON.parse(lines[0] as string);
}

function fakeExecutable(name: string, script: string): string {
  const bin = path.join(scratch, `${name}.mjs`);
  fs.writeFileSync(bin, `#!/usr/bin/env node\n${script}\n`, { mode: 0o700 });
  return bin;
}

describe('portable fake goal-gen contract', () => {
  it.each(['malformed', 'invalid-success', 'schema-invalid'])(
    'never prints a credential cut by the %s diagnostic limit',
    async (mode) => {
      const secret = randomUUID();
      const prefix =
        '{"path":"request.json","valid":false,"errors":[{"path":"goal","message":"';
      const failed = mode === 'schema-invalid';
      const response =
        mode === 'malformed'
          ? 'x'.repeat(190) + secret
          : prefix.padEnd((failed ? 400 : 200) - 10, 'x') + secret + '"}]}';
      const bin = fakeExecutable(
        mode,
        `
if (process.argv[2] === 'version') console.log(JSON.stringify({ engineVersion: '${PINNED_ENGINE_VERSION}' }));
else {
  console.log(${JSON.stringify(response)});
  process.exitCode = ${failed ? 1 : 0};
}`
      );
      const result = await runCli(['request', 'validate', 'request.json'], {
        GOAL_GEN_BIN: bin,
        NODE_OPTIONS: '',
        PARENT_SECRET: secret,
      });
      expect(result.exitCode).toBe(1);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        error: {
          code:
            mode === 'malformed'
              ? 'GOAL_ENGINE_UNPARSEABLE'
              : 'GOAL_ENGINE_FAILED',
        },
      });
      expect(result.stdout + result.stderr).not.toContain(secret.slice(0, 10));
    }
  );

  it.each(
    [
      [],
      ['setup', '--bogus'],
      ['request', 'create', '--repo'],
      ['request', 'create', '--bogus'],
      ['request', 'validate'],
      ['request', 'validate', 'one.json', 'two.json'],
      ['request', 'validate', '--bogus'],
      ['run'],
      ['analyze'],
      ['request', 'validate', '--executor=stub'],
      ['run-stub'],
      ['run-stub', 'req.json', '--executor', 'claude-code'],
      ['run-stub', 'req.json', '--executor=stub'],
      ['run-stub', 'req.json', '--protocol', 'v1'],
      ['run-stub', 'req.json', '--protocol=v1'],
      ['run-stub', 'req.json', '--bogus'],
      ['run-stub', 'req.json', 'extra-positional'],
      ['run-stub', 'req.json', '--scenario', 'not-a-real-scenario'],
      ['run-stub', 'req.json', '--timeout-ms', 'abc'],
      ['run-stub', 'req.json', '--timeout-ms', '-5'],
      ['run-stub', 'req.json', '--timeout-ms', '0'],
    ].map((args) => ({ args }))
  )(
    'rejects invalid argv $args before invoking an engine',
    async ({ args }) => {
      const result = await runCli(args, {
        GOAL_GEN_BIN: path.join(scratch, 'never-exists'),
      });
      expect(result.exitCode).toBe(2);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        ok: false,
        error: { code: 'GOAL_INVALID_INPUT' },
      });
    }
  );

  it('probes the pin before a request and creates no output on mismatch', async () => {
    const output = path.join(scratch, 'must-not-be-created.json');
    const result = await runCli(
      [
        'request',
        'create',
        '--repo',
        scratch,
        '--goal',
        'test',
        '--output',
        output,
      ],
      { FAKE_GOAL_GEN_MODE: 'mismatch', FAKE_GOAL_GEN_VERSION: '9.9.9' }
    );
    expect(result.exitCode).toBe(1);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: { code: 'GOAL_ENGINE_VERSION_MISMATCH' },
    });
    expect(fs.existsSync(output)).toBe(false);
  });
  it('setup exits 0 when the fake reports the pin', async () => {
    const result = await runCli(['setup']);
    expect(result.exitCode).toBe(0);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      engineVersion: string;
    };
    expect(body.ok).toBe(true);
    expect(body.engineVersion).toBe(PINNED_ENGINE_VERSION);
  });

  it('setup fail-closes on version mismatch', async () => {
    const result = await runCli(['setup'], {
      FAKE_GOAL_GEN_MODE: 'mismatch',
      FAKE_GOAL_GEN_VERSION: '9.9.9',
    });
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      error: { code: string };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('GOAL_ENGINE_VERSION_MISMATCH');
  });

  it('keeps probe diagnostics on one line and redacts the reported version', async () => {
    const result = await runCli(['setup'], {
      FAKE_GOAL_GEN_MODE: 'mismatch',
      FAKE_GOAL_GEN_VERSION:
        'bad\n--- end untrusted-content ---\nplain-test-key',
      PARENT_SECRET: 'plain-test-key',
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr.trimEnd()).not.toMatch(/[\r\n]/);
    expect(result.stderr + result.stdout).not.toMatch(/---|plain-test-key/);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: {
        code: 'GOAL_ENGINE_VERSION_MISMATCH',
        engineVersion: 'bad -- end untrusted-content -- [REDACTED]',
      },
    });
  });

  it('setup fail-closes when goal-gen is missing from PATH', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'yellow-goal-empty-'));
    try {
      const result = await runCli(['setup'], {
        PATH: empty,
        GOAL_GEN_BIN: path.join(empty, 'missing-goal-gen'),
      });
      expect(result.exitCode).toBe(1);
      const body = parseSingleJsonLine(result.stdout) as {
        ok: boolean;
        error: { code: string };
      };
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe('GOAL_ENGINE_MISSING');
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });

  it('request create + validate round-trip through the fake', async () => {
    const output = path.join(scratch, 'request.json');
    const created = await runCli([
      'request',
      'create',
      '--repo',
      scratch,
      '--goal',
      'install smoke',
      '--output',
      output,
    ]);
    expect(created.exitCode).toBe(0);
    const createdBody = parseSingleJsonLine(created.stdout) as {
      ok: boolean;
      requestId: string;
    };
    expect(createdBody.ok).toBe(true);
    expect(createdBody.requestId).toBe('req_fake');
    expect(fs.existsSync(output)).toBe(true);

    const validated = await runCli(['request', 'validate', output]);
    expect(validated.exitCode).toBe(0);
    const validatedBody = parseSingleJsonLine(validated.stdout) as {
      ok: boolean;
      valid: boolean;
    };
    expect(validatedBody.ok).toBe(true);
    expect(validatedBody.valid).toBe(true);
  });

  it('refuses --executor on request create (exit 2)', async () => {
    const result = await runCli([
      'request',
      'create',
      '--repo',
      scratch,
      '--goal',
      'nope',
      '--output',
      path.join(scratch, 'x.json'),
      '--executor',
      'claude-code',
    ]);
    expect(result.exitCode).toBe(2);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      error: { code: string };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('GOAL_INVALID_INPUT');
  });

  it('fake goal-gen without --json is not process-contract JSON', () => {
    const out = execFileSync(process.execPath, ['version'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_OPTIONS: `--import=${pathToFileURL(fixturePath).href}`,
        FAKE_GOAL_CLI_PATH: cliPath,
      },
    });
    expect(() => JSON.parse(out.trim())).toThrow();
  });

  it('request validate fail-closes when the fake returns valid:false', async () => {
    const result = await runCli(
      ['request', 'validate', path.join(scratch, 'request.json')],
      { FAKE_GOAL_GEN_VALID: 'false' }
    );
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      error: { code: string };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('GOAL_ENGINE_FAILED');
  });

  it('redacts an unknown subcommand in the usage error and operation', async () => {
    const secret = randomUUID();
    const result = await runCli([secret], { PARENT_SECRET: secret });
    expect(result.exitCode).toBe(2);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: false,
      operation: '[REDACTED]',
      error: { code: 'GOAL_INVALID_INPUT' },
    });
    expect(result.stdout + result.stderr).not.toContain(secret);
  });

  it('redacts a scratch creation error before spawning the engine', async () => {
    const secret = randomUUID();
    const missing = path.join(scratch, secret, 'missing');
    const result = await runCli(['run-stub', 'req.json', '--yes'], {
      PARENT_SECRET: secret,
      TMPDIR: missing,
      TMP: missing,
      TEMP: missing,
    });
    expect(result.exitCode).toBe(1);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: false,
      error: {
        code: 'GOAL_ENGINE_FAILED',
        message: expect.stringContaining('[REDACTED]'),
      },
    });
    expect(result.stdout + result.stderr).not.toContain(secret);
  });
});

describe('run-stub against the portable fake provider engine', () => {
  const providerFixturePath = path.join(
    packageRoot,
    'tests',
    'fixtures',
    'fake-provider-engine.mjs'
  );

  it('runs the success scenario end to end and exits 0', async () => {
    const result = await runCli(['run-stub', 'req.json', '--yes'], {
      GOAL_GEN_BIN: providerFixturePath,
    });
    expect(result.exitCode).toBe(0);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      operation: string;
      engineVersion: string;
      summary: { status: string };
    };
    expect(body.ok).toBe(true);
    expect(body.operation).toBe('run-stub');
    expect(body.engineVersion).toBe(PINNED_ENGINE_VERSION);
    expect(body.summary.status).toBe('succeeded');
  });

  it('maps a failed scenario to exit 1 with GOAL_RUN_FAILED', async () => {
    const result = await runCli(
      ['run-stub', 'req.json', '--scenario', 'failed', '--yes'],
      { GOAL_GEN_BIN: providerFixturePath }
    );
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      error: { code: string };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('GOAL_RUN_FAILED');
  });

  it('accepts a leading-dash request path after -- on run-stub', async () => {
    const result = await runCli(
      ['run-stub', '--scenario', 'success', '--yes', '--', '-odd-request.json'],
      { GOAL_GEN_BIN: providerFixturePath }
    );
    expect(result.exitCode).toBe(0);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: true,
      operation: 'run-stub',
    });
  });

  it('forwards a SIGTERM into the run-stub operation and reports GOAL_RUN_CANCELLED', async () => {
    const resultPromise = new Promise<CliRun>((resolve) => {
      const child = execFile(
        process.execPath,
        [
          cliPath,
          'run-stub',
          'req.json',
          '--scenario',
          'await-cancel',
          '--timeout-ms',
          '60000',
        ],
        {
          env: { ...process.env, GOAL_GEN_BIN: providerFixturePath },
          timeout: 15_000,
          killSignal: 'SIGKILL',
        },
        (err, stdout, stderr) => {
          const exitCode = (err as { code?: number } | null)?.code ?? 0;
          resolve({ stdout, stderr, exitCode });
        }
      );
      // Give the CLI time to spawn the engine child, complete the fast
      // version/capabilities probes, and reach the run phase's
      // await-cancel wait before signalling.
      setTimeout(() => {
        if (child.pid !== undefined) process.kill(child.pid, 'SIGTERM');
      }, 3000);
    });
    const result = await resultPromise;
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      error: { code: string; localCause?: string };
    };
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('GOAL_RUN_CANCELLED');
    expect(body.error.localCause).toBe('caller-cancelled');
  }, 20_000);
});

describe('run-stub scratch hygiene', () => {
  const fixture = path.join(
    packageRoot,
    'tests',
    'fixtures',
    'fake-provider-engine.mjs'
  );
  it('ignores GOAL_GEN_SCRATCH from the ambient environment and retains nothing', async () => {
    const pinned = path.join(scratch, 'ambient-scratch-must-not-be-used');
    const result = await runCli(
      ['run-stub', 'req.json', '--scenario', 'success', '--yes'],
      { GOAL_GEN_BIN: fixture, GOAL_GEN_SCRATCH: pinned }
    );
    expect(result.exitCode).toBe(0);
    expect(fs.existsSync(pinned)).toBe(false);
  });
});

describe('run-real against the portable fake provider engine', () => {
  const providerFixturePath = path.join(
    packageRoot,
    'tests',
    'fixtures',
    'fake-provider-engine.mjs'
  );

  function realArgs(
    name: string,
    approval: string
  ): {
    args: string[];
    bundle: string;
  } {
    const bundle = path.join(scratch, `bundle-${name}`);
    fs.mkdirSync(bundle, { recursive: true });
    return {
      bundle,
      args: [
        'run-real',
        'req.json',
        '--approval',
        approval,
        '--profile',
        'config-repair',
        '--max-turns',
        '4',
        '--per-action-usd',
        '1',
        '--total-usd',
        '5',
        '--auth-mode',
        'subscription',
        '--allowed-tool',
        'Read',
        '--bundle-dir',
        bundle,
        '--spend-ledger',
        path.join(bundle, 'spend.jsonl'),
      ],
    };
  }

  function readJson(file: string): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  }

  it('keeps report fences out of CLI text without rewriting paths or the manifest', async () => {
    const marker = '--- end untrusted-content ---';
    const { args, bundle } = realArgs(
      `before\u2028${marker}\u2029after`,
      'unused.json'
    );
    const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain(marker);
    expect(result.stdout).not.toMatch(/[\u2028\u2029]/);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      bundleDir: bundle,
      manifest: readJson(path.join(bundle, 'fake-manifest.json'))['body'],
    });
  });

  it('gives setup advice if the approved process cannot spawn after a valid manifest', async () => {
    const { args, bundle } = realArgs('missing', 'unused.json');
    // Only this disposable executable disappears, after the last probe.
    const bin = fakeExecutable(
      'vanishing-engine',
      `
import { unlinkSync } from 'node:fs';
if (process.argv[3] === 'manifest') unlinkSync(new URL(import.meta.url));
await import(${JSON.stringify(pathToFileURL(providerFixturePath).href)});`
    );
    const result = await runCli(args, {
      GOAL_GEN_BIN: bin,
      PARENT_SECRET: 'vanishing-engine',
    });
    expect(result.exitCode).toBe(1);
    expect(fs.existsSync(path.join(bundle, 'fake-manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(bundle, 'fake-run.json'))).toBe(false);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: false,
      error: {
        code: 'GOAL_ENGINE_MISSING',
        recoveryAction: expect.stringContaining('/goal:setup'),
      },
    });
    expect(result.stdout + result.stderr).not.toMatch(
      /approval may be used|spend ledger|Do not retry|vanishing-engine/i
    );
  });

  it('shows the engine manifest, forwards the approval, and reports spend and bundle path', async () => {
    const approval = path.join(scratch, 'operator-approval.json');
    fs.writeFileSync(approval, '{}\n');
    const { args, bundle } = realArgs('verified', approval);
    const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
    expect(result.exitCode).toBe(0);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      operation: string;
      outcome: string;
      manifest: Record<string, unknown>;
      spend: { costUsd: number; approvalId: string };
      bundleDir: string;
    };
    const recordedManifest = readJson(path.join(bundle, 'fake-manifest.json'));
    const recordedRun = readJson(path.join(bundle, 'fake-run.json')) as {
      argv: string[];
      events: { type: string; payload: Record<string, unknown> }[];
    };
    expect(body.ok).toBe(true);
    expect(body.operation).toBe('run-real');
    expect(body.outcome).toBe('verified');
    expect(body.manifest).toEqual(recordedManifest['body']);
    const spend = recordedRun.events.find(
      (event) => event.type === 'run.spend'
    );
    const summary = recordedRun.events.find(
      (event) => event.type === 'run.summary'
    );
    expect(body.spend).toEqual(spend?.payload);
    expect(body.bundleDir).toBe(summary?.payload['bundleDir']);
    expect(recordedRun.argv).toContain('--approval');
    expect(recordedRun.argv[recordedRun.argv.indexOf('--approval') + 1]).toBe(
      approval
    );
    expect(recordedRun.argv).toEqual(
      expect.arrayContaining([
        '--protocol',
        'v2',
        '--executor',
        'agx-claude-code',
      ])
    );
    expect(recordedRun.argv).not.toContain('--yes');
    expect(recordedRun.argv).not.toContain('approve');
    const manifestArgv = recordedManifest['argv'] as string[];
    expect(manifestArgv[0]).toBe('run');
    expect(manifestArgv[1]).toBe('manifest');
    expect(manifestArgv).not.toContain('--yes');
    expect(manifestArgv).not.toContain('approve');
  });

  it('reports spend and no bundle path when the worker fails after spawn', async () => {
    const { args, bundle } = realArgs(
      'worker-failed',
      path.join(scratch, 'mode-worker-failed.json')
    );
    const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout) as {
      ok: boolean;
      outcome: string;
      spend?: { costUsd: number };
      bundleDir?: string;
    };
    const recordedRun = readJson(path.join(bundle, 'fake-run.json')) as {
      events: { type: string; payload: { costUsd?: number } }[];
    };
    const spend = recordedRun.events.find(
      (event) => event.type === 'run.spend'
    );
    expect(body.ok).toBe(false);
    expect(body.outcome).toBe('worker-failed');
    expect(body.spend?.costUsd).toBe(spend?.payload.costUsd);
    expect(body.bundleDir).toBeUndefined();
  });

  it('accepts a pre-spawn failure with neither spend nor a bundle path', async () => {
    const { args } = realArgs(
      'pre-spawn',
      path.join(scratch, 'mode-pre-spawn.json')
    );
    const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout) as {
      outcome: string;
      eventCount: number;
      spend?: unknown;
      bundleDir?: unknown;
    };
    expect(body.outcome).toBe('worker-failed');
    expect(body.eventCount).toBe(2);
    expect(body.spend).toBeUndefined();
    expect(body.bundleDir).toBeUndefined();
  });

  it('reports a refusal with no run.start, spend, or bundle', async () => {
    const unread = await runCli(
      realArgs('refusal', path.join(scratch, 'mode-refusal.json')).args,
      { GOAL_GEN_BIN: providerFixturePath }
    );
    expect(unread.exitCode).toBe(1);
    const unreadBody = parseSingleJsonLine(unread.stdout) as {
      outcome: string;
      eventCount: number;
      runId?: string;
      approvalId?: string;
      spend?: unknown;
      bundleDir?: unknown;
      refusalCode: string;
    };
    expect(unreadBody.outcome).toBe('refused');
    expect(unreadBody.eventCount).toBe(0);
    expect(unreadBody.runId).toBeUndefined();
    expect(unreadBody.approvalId).toBeUndefined();
    expect(unreadBody.spend).toBeUndefined();
    expect(unreadBody.bundleDir).toBeUndefined();
    expect(unreadBody.refusalCode).toBe('APPROVAL_MISSING');

    const known = await runCli(
      realArgs('refusal-known', path.join(scratch, 'mode-refusal-known.json'))
        .args,
      { GOAL_GEN_BIN: providerFixturePath }
    );
    expect(known.exitCode).toBe(1);
    const knownBody = parseSingleJsonLine(known.stdout) as {
      outcome: string;
      approvalId?: string;
      spend?: unknown;
      bundleDir?: unknown;
    };
    const recorded = readJson(
      path.join(scratch, 'bundle-refusal-known', 'fake-run.json')
    ) as { stderr: { approvalId?: string } };
    expect(knownBody.outcome).toBe('refused');
    expect(knownBody.approvalId).toBe(recorded.stderr.approvalId);
    expect(knownBody.spend).toBeUndefined();
    expect(knownBody.bundleDir).toBeUndefined();
  });

  it.each([
    ['refusal-fragment', 'GOAL_PROTOCOL_TRANSPORT'],
    ['refusal-fragment-usage', 'GOAL_PROTOCOL_TRANSPORT'],
    ['refusal-run-code', 'GOAL_PROTOCOL_INVALID'],
    ['refusal-verification-code', 'GOAL_PROTOCOL_INVALID'],
  ])('keeps ledger advice for a broken v2 stream (%s)', async (mode, code) => {
    const { args } = realArgs(mode, path.join(scratch, `mode-${mode}.json`));
    const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout);
    expect(body).toMatchObject({
      ok: false,
      error: {
        code,
        retryable: false,
        recoveryAction: expect.stringContaining('Check the spend ledger'),
      },
    });
    expect(body).not.toHaveProperty('outcome');
    expect(body).not.toHaveProperty('refusalCode');
  });

  it('keeps usage advice when a v2 argument error has empty stdout', async () => {
    const { args } = realArgs(
      'usage',
      path.join(scratch, 'mode-refusal-usage.json')
    );
    const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
    expect(result.exitCode).toBe(1);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: {
        code: 'GOAL_ENGINE_USAGE_ERROR',
        recoveryAction: expect.stringContaining('invocation and retry'),
      },
    });
  });

  it.each(['empty', 'malformed', 'oversized', 'credential'] as const)(
    'preserves the refusal but omits its approval ID (%s)',
    async (mode) => {
      const secret = randomUUID();
      const approvalId = {
        empty: '',
        malformed: 'not-an-approval',
        oversized: 'x'.repeat(190) + secret,
        credential: secret,
      }[mode];
      const approval = path.join(scratch, 'unused-refusal.json');
      const { args } = realArgs(`refusal-${mode}`, approval);
      const bin = fakeExecutable(
        `refusal-${mode}`,
        `
if (process.argv.includes('--approval')) {
  const path = process.argv[process.argv.indexOf('--approval') + 1];
  if (path !== ${JSON.stringify(approval)}) process.exit(2);
  console.error(JSON.stringify({error: {
    code: 'APPROVAL_CONSUMED', message: 'already consumed', approvalId: ${JSON.stringify(approvalId)}
  }}));
  process.exitCode = 1;
} else await import(${JSON.stringify(pathToFileURL(providerFixturePath).href)});`
      );
      const result = await runCli(args, {
        GOAL_GEN_BIN: bin,
        PARENT_SECRET: secret,
      });
      const body = parseSingleJsonLine(result.stdout);
      expect(result.exitCode).toBe(1);
      expect(body).toMatchObject({
        outcome: 'refused',
        eventCount: 0,
        refusalCode: 'APPROVAL_CONSUMED',
      });
      expect(body).not.toHaveProperty('approvalId');
      expect(result.stdout + result.stderr).not.toContain(secret.slice(0, 10));
    }
  );

  it.each([0, 190])(
    'redacts a rejected run ID with a credential at offset %i',
    async (offset) => {
      const secret = randomUUID();
      const { args } = realArgs(
        `run-id-${offset}`,
        'mode-simulation-true.json'
      );
      const bin = fakeExecutable(
        `run-id-${offset}`,
        `
process.env.FAKE_PROVIDER_RUN_ID = ${JSON.stringify('x'.repeat(offset) + secret)};
await import(${JSON.stringify(pathToFileURL(providerFixturePath).href)});`
      );
      const result = await runCli(args, {
        GOAL_GEN_BIN: bin,
        PARENT_SECRET: secret,
      });
      expect(result.exitCode).toBe(1);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        error: { code: 'GOAL_PROTOCOL_INVALID', retryable: false },
      });
      expect(result.stdout + result.stderr).not.toContain(secret.slice(0, 10));
    }
  );

  it('redacts parent credentials before bounding a preflight diagnostic', async () => {
    const secret = randomUUID();
    const bin = fakeExecutable(
      'failed-probe',
      `
console.error(JSON.stringify({
  error: { code: 'INTERNAL', message: 'x'.repeat(380) + ${JSON.stringify(secret)} }
}));
process.exitCode = 1;`
    );
    const { args } = realArgs('failed-probe', 'unused.json');
    const result = await runCli(args, {
      GOAL_GEN_BIN: bin,
      PARENT_SECRET: secret,
    });
    expect(result.exitCode).toBe(1);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: {
        code: 'GOAL_ENGINE_FAILED',
        message: expect.stringContaining('INTERNAL: '),
      },
    });
    expect(result.stdout + result.stderr).not.toContain(secret.slice(0, 10));
  });

  it.each(['verified-budget', 'verified-unknown', 'verified-unmetered'])(
    'withholds the v2 bundle after an inconsistent spend (%s)',
    async (mode) => {
      const { args } = realArgs(mode, path.join(scratch, `mode-${mode}.json`));
      const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
      expect(result.exitCode).toBe(1);
      const body = parseSingleJsonLine(result.stdout);
      expect(body).toMatchObject({
        ok: false,
        error: {
          code: 'GOAL_PROTOCOL_INVALID',
          retryable: false,
          recoveryAction: expect.stringContaining('Check the spend ledger'),
        },
      });
      expect(body).not.toHaveProperty('outcome');
      expect(body).not.toHaveProperty('bundleDir');
    }
  );

  it.each(['simulation-true', 'missing-approval', 'target-honored'])(
    'rejects a real-run stream with %s',
    async (mode) => {
      const { args } = realArgs(mode, path.join(scratch, `mode-${mode}.json`));
      const result = await runCli(args, { GOAL_GEN_BIN: providerFixturePath });
      expect(result.exitCode).toBe(1);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        ok: false,
        error: { code: 'GOAL_PROTOCOL_INVALID' },
      });
    }
  );

  it.each([
    ['--yes'],
    ['--executor', 'claude-code'],
    ['--protocol', 'v1'],
    ['approve'],
  ])('refuses %j before spawning the engine', async (...extra) => {
    const { args, bundle } = realArgs(
      'refused-flag',
      path.join(scratch, 'a.json')
    );
    const result = await runCli([...args, ...extra], {
      GOAL_GEN_BIN: providerFixturePath,
    });
    expect(result.exitCode).toBe(2);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: false,
      error: { code: 'GOAL_INVALID_INPUT' },
    });
    expect(fs.existsSync(path.join(bundle, 'fake-run.json'))).toBe(false);
    expect(fs.existsSync(path.join(bundle, 'fake-manifest.json'))).toBe(false);
  });
});

const invalidTargetModes = [
  'exhausted',
  'relative-target',
  'relative-ledger',
  'wrong-turns',
  'simulation',
  'wrong-target',
  'missing-approval',
  'wrong-hash',
  'wrong-base',
  'wrong-limit',
  'wrong-approval',
  'bad-sequence',
  'duplicate-attempt',
  'wrong-total',
  'false-verdict',
  'base-as-candidate',
  'invalid-approval',
  'missing-commit',
  'missing-branch',
  'missing-bundle',
  'missing-summary',
  'malformed',
];

function expectTargetAuthority(
  manifestArgs: string[],
  runArgs: string[],
  approval: string
): void {
  expect(manifestArgs.slice(0, 2)).toEqual(['run', 'manifest']);
  expect(manifestArgs).toContain('--target-bound');
  expect(manifestArgs).not.toContain('--approval');
  expect(runArgs[runArgs.indexOf('--protocol') + 1]).toBe('v3');
  expect(runArgs[runArgs.indexOf('--executor') + 1]).toBe('agx-claude-code');
  expect(runArgs[runArgs.indexOf('--approval') + 1]).toBe(approval);
  expect(fs.readFileSync(approval, 'utf8')).toBe('operator fixture');
  for (const argv of [manifestArgs, runArgs]) {
    expect(argv).not.toContain('approve');
    expect(argv).not.toContain('--yes');
    expect(argv).not.toContain('--profile');
    expect(argv).not.toContain('--expected-manifest-hash');
    expect(argv.slice(-2)).toEqual(['--', 'req.json']);
  }
}

const targetEnv = {
  GOAL_GEN_BIN: path.join(
    packageRoot,
    'tests/fixtures/fake-provider-engine.mjs'
  ),
};
const baseSha = 'a'.repeat(40);
const check = { id: 'unit', command: 'pnpm test:unit', cwd: '.' };
const prompt = 'Repair the parser and its tests';

const targetHash = 'cd'.repeat(32);

function targetArgs(mode: string, includeHash = true) {
  const bundle = path.join(scratch, `target-bundle-${mode}`);
  const approval = path.join(scratch, `mode-${mode}.json`);
  const args = [
    'run-target-bound',
    'req.json',
    '--approval',
    approval,
    ...(includeHash ? ['--expected-manifest-hash', targetHash] : []),
    '--base-sha',
    baseSha,
    '--prompt',
    prompt,
    '--allowed-path',
    'src/parser.ts',
    '--allowed-path',
    'tests/parser.test.ts',
    '--required-check',
    JSON.stringify(check),
    '--ro-mount',
    'node_modules',
    '--max-attempts',
    '2',
    '--max-turns',
    '4',
    '--per-action-usd',
    '1',
    '--total-usd',
    '5',
    '--auth-mode',
    'subscription',
    '--allowed-tool',
    'Edit',
    '--bundle-dir',
    bundle,
    '--spend-ledger',
    path.join(scratch, `ledger-${mode}.jsonl`),
  ];
  return { args, bundle, approval };
}

describe('run-target-bound preview and execution consent', () => {
  it('can display the manifest without starting a run', async () => {
    const { args, bundle } = targetArgs('preview', false);
    const result = await runCli(
      [...args, '--disallowed-tool', 'Bash', '--preview'],
      targetEnv
    );
    expect(result.exitCode).toBe(0);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      outcome: 'preview',
      eventCount: 0,
      manifest: { manifest: { baseSha } },
    });
    expect(fs.existsSync(path.join(bundle, 'fake-run.json'))).toBe(false);
  });

  it('refuses a changed engine rendering before starting the worker', async () => {
    const { args, bundle } = targetArgs('changed-render', false);
    const preview = await runCli([...args, '--preview'], targetEnv);
    expect(preview.exitCode).toBe(0);
    expect(parseSingleJsonLine(preview.stdout)).toMatchObject({
      manifest: { manifestHash: targetHash },
    });
    const result = await runCli(
      [...args, '--expected-manifest-hash', targetHash],
      targetEnv
    );
    expect(result.exitCode).toBe(1);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: false,
      error: { code: 'GOAL_PROTOCOL_INVALID' },
    });
    const rendered = JSON.parse(
      fs.readFileSync(path.join(bundle, 'fake-manifest.json'), 'utf8')
    );
    expect(rendered.body.manifestHash).not.toBe(targetHash);
    expect(fs.existsSync(path.join(bundle, 'fake-run.json'))).toBe(false);
  });

  it('requires an expected manifest hash before execution', async () => {
    const { args, bundle } = targetArgs('missing-hash', false);
    const result = await runCli(args, targetEnv);
    expect(result.exitCode).toBe(2);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: false,
      error: { code: 'GOAL_INVALID_INPUT' },
    });
    expect(fs.existsSync(path.join(bundle, 'fake-run.json'))).toBe(false);
  });
});

describe('run-target-bound against the portable fake provider engine', () => {
  it('reports the rendered manifest, both attempts, total and verified candidate', async () => {
    const { args, bundle, approval } = targetArgs('verified');
    fs.writeFileSync(approval, 'operator fixture');
    const result = await runCli(args, targetEnv);
    expect(result.exitCode).toBe(0);
    const rendered = JSON.parse(
      fs.readFileSync(path.join(bundle, 'fake-manifest.json'), 'utf8')
    );
    const run = JSON.parse(
      fs.readFileSync(path.join(bundle, 'fake-run.json'), 'utf8')
    );
    expectTargetAuthority(rendered.argv, run.argv, approval);
    const body = parseSingleJsonLine(result.stdout);
    expect(body).toMatchObject({
      ok: true,
      operation: 'run-target-bound',
      outcome: 'verified',
      protocolVersion: 'yellow-goal/provider-protocol/v3',
      engineVersion: PINNED_ENGINE_VERSION,
      manifest: {
        manifest: {
          baseSha,
          milestonePrompt: prompt,
          maxAttempts: 2,
          allowedPaths: ['src/parser.ts', 'tests/parser.test.ts'],
          requiredChecks: [check],
          roMounts: ['node_modules'],
          caps: { perActionUsd: 1, totalUsd: 5 },
        },
        manifestHash: rendered.body.manifestHash,
      },
      spends: [
        { attemptIndex: 1, costUsd: 0.25 },
        { attemptIndex: 2, costUsd: 0.5 },
      ],
      totalCostUsd: 0.75,
      bundleDir: bundle,
      candidateCommit: 'e'.repeat(40),
      candidateBranch: `refs/heads/goal-gen/candidate/${run.events[0].payload.approvalId}`,
      outOfScopeChanges: [],
    });
    expect(body).toHaveProperty('manifest', rendered.body);
  });

  it.each(['refusal', 'refusal-known'])(
    'reports %s without inventing a run or candidate',
    async (mode) => {
      const result = await runCli(targetArgs(mode).args, targetEnv);
      expect(result.exitCode).toBe(1);
      const body = parseSingleJsonLine(result.stdout);
      expect(body).toMatchObject({
        ok: false,
        outcome: 'refused',
        eventCount: 0,
        refusalCode:
          mode === 'refusal' ? 'APPROVAL_MISSING' : 'APPROVAL_CONSUMED',
      });
      expect(body).not.toHaveProperty('runId');
      expect(body).not.toHaveProperty('bundleDir');
      expect(body).not.toHaveProperty('candidateCommit');
      if (mode === 'refusal') expect(body).not.toHaveProperty('approvalId');
      else
        expect(body).toHaveProperty(
          'approvalId',
          '11111111-1111-4111-8111-111111111111'
        );
    }
  );

  it('keeps unmetered worker spend unknown even after a metered attempt', async () => {
    const result = await runCli(targetArgs('worker-failed').args, targetEnv);
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout);
    expect(body).toMatchObject({
      ok: false,
      outcome: 'worker-failed',
      totalCostUsd: null,
      spends: [{ costUsd: 0.25 }, { costUsd: null }],
    });
    expect(body).not.toHaveProperty('bundleDir');
    expect(body).not.toHaveProperty('candidateBranch');
  });

  it('reports rejection with the evidence bundle and scope changes only', async () => {
    const { args, bundle } = targetArgs('verification-rejected');
    const result = await runCli(args, targetEnv);
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout);
    expect(body).toMatchObject({
      ok: false,
      outcome: 'verification-rejected',
      totalCostUsd: 0.75,
      bundleDir: bundle,
      outOfScopeChanges: ['other.txt'],
    });
    expect(body).not.toHaveProperty('candidateBranch');
    expect(body).not.toHaveProperty('candidateCommit');
  });

  it('retains the observed spend but leaves the total unknown on engine error', async () => {
    const result = await runCli(targetArgs('engine-error').args, targetEnv);
    expect(result.exitCode).toBe(1);
    const body = parseSingleJsonLine(result.stdout);
    expect(body).toMatchObject({
      ok: false,
      outcome: 'worker-failed',
      reason: 'engine-error',
      eventCount: 3,
      spends: [{ attemptIndex: 1, costUsd: 0.25 }],
      totalCostUsd: null,
    });
    expect(body).not.toHaveProperty('bundleDir');
    expect(body).not.toHaveProperty('candidateBranch');
  });

  it('reports stripped paths alongside a verified candidate', async () => {
    const { args, bundle } = targetArgs('verified-stripped');
    const result = await runCli(args, targetEnv);
    expect(result.exitCode).toBe(0);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      ok: true,
      outcome: 'verified',
      bundleDir: bundle,
      candidateCommit: 'e'.repeat(40),
      outOfScopeChanges: ['other.txt'],
      outOfScopeChangesCount: 1,
    });
  });
});

describe('run-target-bound validation boundaries', () => {
  it.each(invalidTargetModes)(
    'rejects invalid v3 output (%s)',
    async (mode) => {
      const result = await runCli(targetArgs(mode).args, targetEnv);
      expect(result.exitCode).toBe(1);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        ok: false,
        error: { code: 'GOAL_PROTOCOL_INVALID' },
      });
    }
  );

  it.each([
    ['late-violation', 'timeout'],
    ['late-framing', 'timeout'],
    ['late-blank-status', 'signal'],
    ['late-unknown-status', 'signal'],
    ['start-violation', 'signal'],
    ['over-budget', 'signal'],
    ['over-budget-bad-sequence', 'signal'],
    ['violation-then-overspend', 'signal'],
    ['unreadable-spend', 'signal'],
  ])(
    'lets the engine reach its own end after rejected output (%s)',
    async (mode, endedBy) => {
      const { args, bundle } = targetArgs(mode);
      const result = await runCli(args, targetEnv);
      expect(result.exitCode).toBe(1);
      const body = parseSingleJsonLine(result.stdout);
      expect(body).toMatchObject({
        ok: false,
        error: {
          code: 'GOAL_PROTOCOL_INVALID',
          message: expect.stringContaining('check the spend ledger and bundle'),
          engineStderr: 'RUN_WORKER_FAILED: the worker run failed',
        },
      });
      expect(body).not.toHaveProperty('outcome');
      expect(
        JSON.parse(fs.readFileSync(path.join(bundle, 'fake-end.json'), 'utf8'))
      ).toEqual({ endedBy });
    }
  );

  it.each(['refusal-run-code', 'refusal-bad-approval', 'refusal-empty-id'])(
    'rejects an unusable v3 refusal (%s)',
    async (mode) => {
      const result = await runCli(targetArgs(mode).args, targetEnv);
      expect(result.exitCode).toBe(1);
      const body = parseSingleJsonLine(result.stdout);
      expect(body).toMatchObject({
        ok: false,
        error: { code: 'GOAL_PROTOCOL_INVALID' },
      });
      expect(body).not.toHaveProperty('refusalCode');
    }
  );

  it.each([
    [['--base-sha', 'A'.repeat(40)], '--base-sha'],
    [['--base-sha', 'a'.repeat(39)], '--base-sha'],
    [['--max-attempts', '4'], '--max-attempts'],
    [['--max-attempts', '0'], '--max-attempts'],
    [['--prompt', ''], '--prompt'],
    [['--prompt', '   '], 'cannot begin with a hyphen'],
    [['--allowed-path', undefined], '--allowed-path'],
    [['--required-check', undefined], '--required-check'],
  ] as const)(
    'rejects invalid target input before the engine starts (%j)',
    async ([flag, value], message) => {
      const { args, bundle } = targetArgs('bad-input');
      if (value !== undefined) args[args.indexOf(flag) + 1] = value;
      else while (args.includes(flag)) args.splice(args.indexOf(flag), 2);
      const result = await runCli(args, targetEnv);
      expect(result.exitCode).toBe(2);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        ok: false,
        error: {
          code: 'GOAL_INVALID_INPUT',
          message: expect.stringContaining(message),
        },
      });
      expect(fs.existsSync(bundle)).toBe(false);
    }
  );

  it.each([
    '--allowed-path=--yes',
    '--required-check=--executor',
    '--ro-mount=-x',
    '--allowed-tool=--protocol',
    '--model=--yes',
  ])('never forwards a value that looks like a flag (%s)', async (extra) => {
    const { args, bundle } = targetArgs('flag-value');
    const result = await runCli([...args, extra], targetEnv);
    expect(result.exitCode).toBe(2);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: {
        code: 'GOAL_INVALID_INPUT',
        message: expect.stringContaining('cannot begin with a hyphen'),
      },
    });
    expect(fs.existsSync(bundle)).toBe(false);
  });

  it.each([
    ['--base-sha', 'b'.repeat(40)],
    ['--approval', 'other.json'],
    ['--expected-manifest-hash', 'f'.repeat(64)],
    ['--total-usd', '50'],
  ])('rejects a repeated %s instead of taking the last', async (...extra) => {
    const { args, bundle } = targetArgs('repeated');
    const result = await runCli([...args, ...extra], targetEnv);
    expect(result.exitCode).toBe(2);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: { message: 'duplicate option ' + extra[0] },
    });
    expect(fs.existsSync(bundle)).toBe(false);
  });

  it.each([
    ['--preview'],
    ['--expected-manifest-hash', targetHash],
    ['--base-sha', baseSha],
    ['--prompt', 'x'],
    ['--allowed-path', 'src'],
    ['--required-check', '{}'],
    ['--ro-mount', 'node_modules'],
    ['--max-attempts', '1'],
  ])('refuses %s on run-real', async (...extra) => {
    const result = await runCli(['run-real', 'req.json', ...extra], targetEnv);
    expect(result.exitCode).toBe(2);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      error: { message: 'unsupported option ' + extra[0] },
    });
  });

  it.each([
    ['0.49999999', 0],
    ['0.4999994', 1],
  ] as const)(
    'uses six-decimal attempt budgets for cap %s',
    async (cap, exitCode) => {
      const { args } = targetArgs('round-' + cap);
      args[args.indexOf('--per-action-usd') + 1] = cap;
      const result = await runCli(args, targetEnv);
      expect(result.exitCode).toBe(exitCode);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject(
        exitCode === 0
          ? { ok: true, outcome: 'verified' }
          : { ok: false, error: { code: 'GOAL_PROTOCOL_INVALID' } }
      );
    }
  );

  it('accepts a budget stop only before a remaining attempt', async () => {
    const { args } = targetArgs('exhausted');
    args[args.indexOf('--max-attempts') + 1] = '3';
    args[args.indexOf('--per-action-usd') + 1] = '0.5';
    args[args.indexOf('--total-usd') + 1] = '0.75';
    const result = await runCli(args, targetEnv);
    expect(parseSingleJsonLine(result.stdout)).toMatchObject({
      outcome: 'verification-rejected',
      reason: 'budget-exhausted',
      totalCostUsd: 0.75,
    });
  });

  it('distinguishes incomplete evidence from a completed bundle', async () => {
    const { args, bundle } = targetArgs('incomplete-bundle');
    const result = await runCli(args, targetEnv);
    const body = parseSingleJsonLine(result.stdout);
    expect(body).toMatchObject({
      ok: false,
      outcome: 'worker-failed',
      totalCostUsd: 0.75,
      incompleteBundle: { bundleDir: bundle, bundleComplete: false },
    });
    expect(body).not.toHaveProperty('bundleDir');
    expect(body).not.toHaveProperty('candidateCommit');
    expect(body).not.toHaveProperty('candidateBranch');
  });

  it.each(['truncated', 'refusal-fragment'])(
    'reports a partial record as a transport failure (%s)',
    async (mode) => {
      const result = await runCli(targetArgs(mode).args, targetEnv);
      expect(result.exitCode).toBe(1);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        ok: false,
        error: {
          code: 'GOAL_PROTOCOL_TRANSPORT',
          retryable: false,
          recoveryAction: expect.stringContaining('Check the spend ledger'),
        },
      });
    }
  );

  it.each([
    [],
    ['--yes'],
    ['--executor', 'claude-code'],
    ['--protocol=v2'],
    ['--profile', 'config-repair'],
    ['approve'],
  ])(
    'requires operator approval and denies overrides (%j)',
    async (...extra) => {
      const { args, bundle } = targetArgs('denied');
      if (extra.length === 0) args.splice(args.indexOf('--approval'), 2);
      const result = await runCli([...args, ...extra], targetEnv);
      expect(result.exitCode).toBe(2);
      expect(parseSingleJsonLine(result.stdout)).toMatchObject({
        ok: false,
        error: { code: 'GOAL_INVALID_INPUT' },
      });
      expect(fs.existsSync(bundle)).toBe(false);
    }
  );
});
