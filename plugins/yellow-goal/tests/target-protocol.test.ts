import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PINNED_ENGINE_VERSION } from '../src/pin.js';
import {
  PROTOCOL_V3,
  RUN_EVENT_SCHEMA_VERSION,
} from '../src/provider-protocol.js';
import { validateTargetManifest } from '../src/target-manifest.js';
import { TargetRunStreamValidator } from '../src/target-protocol.js';

const check = { id: 'build', command: 'pnpm build', cwd: '.' };
const expected = {
  baseSha: 'a'.repeat(40),
  authMode: 'subscription',
  prompt: 'Build',
  maxTurns: '2',
  maxAttempts: 1,
  totalUsd: '1',
  perActionUsd: '1',
  allowedTools: ['Edit'],
  disallowedTools: ['Bash'],
  allowedPaths: ['./src/', 'tests', 'src'],
  roMounts: ['node_modules/'],
  requiredChecks: [JSON.stringify({ ...check, cwd: './' })],
  bundleDir: 'bundle',
  spendLedger: 'ledger',
};
const manifest = {
  schemaVersion: 'yellow-goal/target-bound-manifest/v1',
  engineVersion: PINNED_ENGINE_VERSION,
  protocolId: PROTOCOL_V3,
  authMode: expected.authMode,
  milestonePrompt: expected.prompt,
  baseSha: expected.baseSha,
  targetRepository: resolve('target'),
  maxTurns: 2,
  maxAttempts: 1,
  allowedTools: ['Edit'],
  disallowedTools: ['Bash'],
  allowedPaths: ['tests', 'src'],
  requiredChecks: [check],
  roMounts: ['node_modules'],
  evidence: {
    bundleDir: resolve('bundle'),
    spendLedgerPath: resolve('ledger'),
  },
  caps: { perActionUsd: 1, totalUsd: 1 },
};
const body = { manifestHash: 'b'.repeat(64), manifest };

describe('target manifest scope', () => {
  it('compares normalized path sets and check working directories', () => {
    expect(validateTargetManifest(body, expected).bundleDir).toBe(
      resolve('bundle')
    );
  });

  it.each([
    { allowedPaths: ['src', 'other'] },
    { allowedTools: ['Write'] },
    { disallowedTools: [] },
    { roMounts: [] },
    { requiredChecks: [{ ...check, command: 'true' }] },
    { evidence: { ...manifest.evidence, bundleDir: resolve('elsewhere') } },
    {
      evidence: { ...manifest.evidence, spendLedgerPath: resolve('elsewhere') },
    },
  ])('rejects a different rendered scope or destination %j', (change) => {
    const rendered = { ...body, manifest: { ...manifest, ...change } };
    expect(() => validateTargetManifest(rendered, expected)).toThrow();
  });
});

it('cannot report success from a start event alone', () => {
  const { bundleDir: _bundle, ...start } = validateTargetManifest(
    body,
    expected
  );
  const validator = new TargetRunStreamValidator({
    ...start,
    bundleDir: manifest.evidence.bundleDir,
  });
  validator.accept({
    schemaVersion: RUN_EVENT_SCHEMA_VERSION,
    runId: 'example',
    sequence: 0,
    timestamp: '2026-12-12T00:00:00Z',
    type: 'run.start',
    payload: {
      ...start,
      approvalId: '11111111-1111-4111-8111-111111111111',
      executor: 'agx-claude-code',
      protocolVersion: PROTOCOL_V3,
      simulation: false,
      targetRepositoryHonored: true,
    },
  });
  expect(validator.snapshot.summary).toBeUndefined();
  expect(() => validator.finish()).toThrow('incomplete target-bound stream');
});
