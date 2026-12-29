import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PINNED_ENGINE_VERSION } from '../src/pin.js';
import {
  JsonLinesFramer,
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

type Json = Record<string, unknown>;

describe('TargetRunStreamValidator', () => {
  const approvalId = '11111111-1111-4111-8111-111111111111';
  const candidateBranch = `refs/heads/goal-gen/candidate/${approvalId}`;
  const target = {
    manifestHash: 'b'.repeat(64),
    targetRepository: resolve('target'),
    baseSha: 'a'.repeat(40),
    maxAttempts: 3,
    roMounts: ['node_modules'],
    bundleDir: resolve('bundle'),
    caps: { perActionUsd: 1, totalUsd: 2 },
  };
  const { bundleDir, ...startTarget } = target;
  const identity = {
    approvalId,
    targetRepositoryHonored: true,
    baseSha: target.baseSha,
    manifestHash: target.manifestHash,
  };

  const start = (change: Json = {}): Json => ({
    ...startTarget,
    approvalId,
    executor: 'agx-claude-code',
    protocolVersion: PROTOCOL_V3,
    simulation: false,
    targetRepositoryHonored: true,
    ...change,
  });
  const spend = (attemptIndex: number, change: Json = {}): Json => ({
    approvalId,
    attemptIndex,
    costUsd: 0.5,
    turns: 2,
    durationMs: 10,
    exitClass: 'success',
    ...change,
  });
  const attempt = (attemptIndex: number, accepted: boolean, n = 0): Json => ({
    attemptIndex,
    accepted,
    reasons: accepted ? [] : ['check failed'],
    candidatePatchBytes: 10,
    outOfScopeChangesCount: n,
  });
  const scope = { outOfScopeChanges: [], outOfScopeChangesCount: 0 };
  const verified = (change: Json = {}): Json => ({
    ...identity,
    ...scope,
    outcome: 'verified',
    attempts: [attempt(1, true)],
    totalCostUsd: 0.5,
    bundleDir,
    candidateCommit: 'e'.repeat(40),
    candidateBranch,
    ...change,
  });
  const rejected = (attempts: number, change: Json = {}): Json => ({
    ...identity,
    ...scope,
    outcome: 'verification-rejected',
    attempts: Array.from({ length: attempts }, (_, i) => attempt(i + 1, false)),
    totalCostUsd: attempts * 0.5,
    bundleDir,
    reasons: ['check failed'],
    stopReason: 'max-attempts',
    ...change,
  });
  const failed = (change: Json = {}): Json => ({
    ...identity,
    outcome: 'worker-failed',
    attempts: [],
    attemptIndex: 1,
    totalCostUsd: 0.5,
    reason: 'wall-clock',
    evidence: { stage: 'worker' },
    ...change,
  });

  const event = (
    sequence: number,
    type: string,
    payload: unknown,
    change: Json = {}
  ): Json => ({
    schemaVersion: RUN_EVENT_SCHEMA_VERSION,
    runId: 'example',
    sequence,
    timestamp: '2026-12-12T00:00:00Z',
    type,
    payload,
    ...change,
  });

  /** Accepts run.start, the spends, then an optional summary. */
  function stream(spends: Json[], summary?: Json): TargetRunStreamValidator {
    const validator = new TargetRunStreamValidator(target);
    validator.accept(event(0, 'run.start', start()));
    spends.forEach((p, i) => validator.accept(event(i + 1, 'run.spend', p)));
    if (summary)
      validator.accept(event(spends.length + 1, 'run.summary', summary));
    return validator;
  }

  it('cannot report success from a start event alone', () => {
    const validator = stream([]);
    expect(validator.started).toBe(true);
    expect(validator.snapshot.summary).toBeUndefined();
    expect(() => validator.finish()).toThrow('incomplete target-bound stream');
  });

  it.each([
    ['schemaVersion', event(0, 'run.start', start(), { schemaVersion: 'v0' })],
    ['sequence', event(1, 'run.start', start())],
    ['timestamp', event(0, 'run.start', start(), { timestamp: 'today' })],
    ['payload', event(0, 'run.start', undefined)],
    ['runId', event(0, 'run.start', start(), { runId: '' })],
    ['first type', event(0, 'run.spend', start())],
    ['missing field', event(0, 'run.start', start({ caps: undefined }))],
    ['caps', event(0, 'run.start', start({ caps: { totalUsd: 2 } }))],
    ['mounts', event(0, 'run.start', start({ roMounts: [] }))],
    ['executor', event(0, 'run.start', start({ executor: 'claude-code' }))],
    ['early bundle', event(0, 'run.start', start({ bundleDir }))],
    ['not an object', null],
  ])('does not start on a bad first event (%s)', (_name, record) => {
    const validator = new TargetRunStreamValidator(target);
    expect(() => validator.accept(record)).toThrow();
    expect(validator.started).toBe(false);
    expect(validator.snapshot.eventCount).toBe(0);
  });

  it('requires every field of a complete start', () => {
    const { caps: _caps, ...partial } = start();
    const validator = new TargetRunStreamValidator(target);
    expect(() => validator.accept(event(0, 'run.start', partial))).toThrow(
      'expected a complete v3 run.start'
    );
  });

  it('rejects a changed run, an unknown event and anything after the summary', () => {
    expect(() =>
      stream([]).accept(
        event(1, 'run.spend', spend(1), { runId: 'another-run' })
      )
    ).toThrow('out-of-order');
    expect(() =>
      stream([]).accept(event(1, 'run.progress', { approvalId }))
    ).toThrow('unexpected v3 event');
    expect(() => stream([]).accept(event(1, 'run.start', start()))).toThrow(
      'unexpected v3 event'
    );
    expect(() =>
      stream([spend(1)], verified()).accept(event(3, 'run.spend', spend(2)))
    ).toThrow('out-of-order');
  });

  it.each<[string, Json[]]>([
    ['skipped attempt', [spend(2)]],
    ['more than max attempts', [1, 2, 3, 4].map((i) => spend(i))],
    ['negative cost', [spend(1, { costUsd: -1 })]],
    ['fractional turns', [spend(1, { turns: 1.5 })]],
    ['missing duration', [spend(1, { durationMs: null })]],
    ['missing exit class', [spend(1, { exitClass: '' })]],
    ['NEXT LINE alone', [spend(1, { exitClass: '\u0085' })]],
    ['blank exit class', [spend(1, { exitClass: '\u0085 \ufeff' })]],
    ['control exit class', [spend(1, { exitClass: '\0' })]],
    ['zero-width exit class', [spend(1, { exitClass: '\u200b' })]],
    ['padded success', [spend(1, { exitClass: ' success' })]],
    ['hidden suffix', [spend(1, { exitClass: 'success\u200b' })]],
    ['unknown failure', [spend(1, { exitClass: 'over-budget' })]],
    ['spend after a failure', [spend(1, { exitClass: 'timeout' }), spend(2)]],
    ['unmetered success', [spend(1, { costUsd: null })]],
    ['over the action cap', [spend(1, { costUsd: 1.01 })]],
    [
      'over the remaining total',
      [
        spend(1, { costUsd: 0.9 }),
        spend(2, { costUsd: 0.9 }),
        spend(3, { costUsd: 0.3 }),
      ],
    ],
    [
      'attempt with no budget left',
      [
        spend(1, { costUsd: 1 }),
        spend(2, { costUsd: 1 }),
        spend(3, { costUsd: 0 }),
      ],
    ],
  ])('rejects spend: %s', (_name, spends) => {
    expect(() => stream(spends)).toThrow();
  });

  it.each(['success\u2800', 'success\\u2800', '\u0085', '\\u0085'])(
    'rejects an in-sequence spend with invalid wire status %j',
    (wireStatus) => {
      const validator = stream([]);
      const framer = new JsonLinesFramer({
        maxRecordBytes: 1024,
        maxTotalBytes: 1024,
      });
      const record = event(1, 'run.spend', spend(1, { costUsd: 1.01 }));
      const wire = JSON.stringify(record).replace('success', wireStatus) + '\n';
      const records = [...Buffer.from(wire)].flatMap((byte) =>
        framer.push(Buffer.from([byte]))
      );
      expect(records).toHaveLength(1);
      expect(() => validator.accept(records[0])).toThrow(
        'invalid v3 per-attempt spend'
      );
      expect(validator.snapshot.eventCount).toBe(1);
    }
  );

  it('accepts an over-cap cost on a failed attempt and reports it', () => {
    const validator = stream(
      [spend(1, { costUsd: 1.5, exitClass: 'wall-clock' })],
      failed({ totalCostUsd: 1.5 })
    );
    expect(validator.snapshot.summary).toMatchObject({
      outcome: 'worker-failed',
      reason: 'wall-clock',
      totalCostUsd: 1.5,
    });
  });

  it('reports a verified candidate', () => {
    const validator = stream([spend(1)], verified());
    expect(() => validator.finish()).not.toThrow();
    expect(validator.snapshot).toMatchObject({
      runId: 'example',
      eventCount: 3,
      summary: {
        outcome: 'verified',
        candidateCommit: 'e'.repeat(40),
        candidateBranch,
        bundleDir,
      },
    });
  });

  it.each<[string, Json]>([
    ['wrong branch', { candidateBranch: 'refs/heads/main' }],
    ['short commit', { candidateCommit: 'e'.repeat(39) }],
    ['stop reason', { stopReason: 'max-attempts' }],
    ['failure reason', { reason: 'x' }],
    ['unknown outcome', { outcome: 'done' }],
    ['bundlePath alias', { bundlePath: bundleDir }],
    ['other bundle', { bundleDir: resolve('elsewhere') }],
    ['no attempts', { attempts: [] }],
    ['extra attempts', { attempts: [attempt(1, false), attempt(2, true)] }],
    ['misnumbered attempt', { attempts: [attempt(2, true)] }],
    ['scope count mismatch', { outOfScopeChangesCount: 1 }],
    ['scope list missing', { outOfScopeChanges: undefined }],
    ['false truncation', { outOfScopeChangesTruncated: true }],
    ['wrong total', { totalCostUsd: 0.4 }],
  ])('rejects a verified summary: %s', (_name, change) => {
    expect(() => stream([spend(1)], verified(change))).toThrow();
  });

  it('requires the truncation flag past 200 out-of-scope paths', () => {
    const wide = {
      attempts: [attempt(1, true, 201)],
      outOfScopeChanges: Array.from({ length: 200 }, (_, i) => `f${i}`),
      outOfScopeChangesCount: 201,
    };
    expect(() => stream([spend(1)], verified(wide))).toThrow('scope evidence');
    const validator = stream(
      [spend(1)],
      verified({ ...wide, outOfScopeChangesTruncated: true })
    );
    expect(validator.snapshot.summary).toMatchObject({
      outOfScopeChangesCount: 201,
      outOfScopeChangesTruncated: true,
    });
  });

  const spends = (n: number, costUsd = 0.5): Json[] =>
    Array.from({ length: n }, (_, i) => spend(i + 1, { costUsd }));

  it.each<[string, Json[], Json]>([
    ['max-attempts', spends(3), rejected(3)],
    ['loop-detected', spends(2), rejected(2, { stopReason: 'loop-detected' })],
    [
      'budget-exhausted',
      spends(2, 1),
      rejected(2, { stopReason: 'budget-exhausted', totalCostUsd: 2 }),
    ],
  ])('reports a rejection stopped by %s', (reason, spent, summary) => {
    expect(stream(spent, summary).snapshot.summary).toMatchObject({
      outcome: 'verification-rejected',
      reason,
    });
  });

  it.each<[string, Json[], Json]>([
    ['max-attempts too early', spends(2), rejected(2)],
    [
      'loop on one attempt',
      spends(1),
      rejected(1, { stopReason: 'loop-detected' }),
    ],
    ['budget left', spends(2), rejected(2, { stopReason: 'budget-exhausted' })],
    ['unknown stop', spends(3), rejected(3, { stopReason: 'tired' })],
    ['no reasons', spends(3), rejected(3, { reasons: undefined })],
    ['a candidate', spends(3), rejected(3, { candidateBranch })],
  ])('rejects a rejection with %s', (_name, spent, summary) => {
    expect(() => stream(spent, summary)).toThrow();
  });

  it.each<[string, Json]>([
    ['bundleDir', { bundleDir }],
    ['no reason', { reason: '' }],
    ['no evidence', { evidence: null }],
    ['attempt before the last spend', { attemptIndex: 0 }],
    ['attempt after the next', { attemptIndex: 2 }],
    [
      'a complete bundle claim',
      { evidence: { bundleDir, bundleComplete: true } },
    ],
    [
      'another incomplete bundle',
      { evidence: { bundleDir: resolve('other'), bundleComplete: false } },
    ],
    [
      'a bad rollback flag',
      {
        evidence: {
          bundleDir,
          bundleComplete: false,
          candidateRefRolledBack: 'yes',
        },
      },
    ],
  ])('rejects a worker failure with %s', (_name, change) => {
    expect(() => stream([spend(1)], failed(change))).toThrow();
  });

  it('keeps the rollback result of an incomplete bundle', () => {
    const evidence = {
      bundleDir,
      bundleComplete: false,
      candidateRefRolledBack: false,
    };
    expect(
      stream([spend(1)], failed({ evidence })).snapshot.summary
    ).toMatchObject({ incompleteBundle: evidence });
  });

  it('accepts an engine error only without accounting claims', () => {
    const {
      attempts: _attempts,
      attemptIndex: _index,
      totalCostUsd: _total,
      ...bare
    } = failed({ reason: 'engine-error', evidence: { stage: 'protocol' } });
    expect(stream([spend(1)], bare).snapshot.summary).toMatchObject({
      reason: 'engine-error',
      totalCostUsd: null,
    });
    expect(() => stream([spend(1)], { ...bare, totalCostUsd: 0 })).toThrow();
  });
});
