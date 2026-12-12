/** Observable Protocol v3 evidence. Approval verification remains in goal-gen. */
import { isDeepStrictEqual } from 'node:util';

import { PINNED_ENGINE_VERSION } from './pin.js';
import {
  PROTOCOL_V3,
  RUN_EVENT_SCHEMA_VERSION,
  invalid,
  isFiniteNonNegativeNumber as amount,
  isNonNegativeSafeInteger as count,
  isPlainObject as object,
  isRfc3339Timestamp,
  type RealRunOutcomeKind,
  type ValidatedRealSpend,
} from './provider-protocol.js';

type Fields = Record<string, unknown>;
type AttemptSpend = ValidatedRealSpend & { attemptIndex: number };

export interface TargetSummary {
  outcome: RealRunOutcomeKind;
  approvalId: string;
  spends: readonly AttemptSpend[];
  totalCostUsd: number | null;
  bundleDir?: string;
  candidateCommit?: string;
  candidateBranch?: string;
  outOfScopeChanges?: string[];
  outOfScopeChangesCount?: number;
  outOfScopeChangesTruncated?: boolean;
  reason?: string;
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(text);
}

function oid(value: unknown): value is string {
  return text(value) && /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);
}

export function validApprovalId(value: unknown): value is string {
  return (
    text(value) && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
  );
}

interface Target {
  manifestHash: string;
  targetRepository: string;
  baseSha: string;
  maxAttempts: number;
  roMounts: string[];
  bundleDir: string;
  caps: { perActionUsd: number; totalUsd: number };
}

interface ExpectedTarget {
  baseSha: string;
  maxAttempts: number;
  perActionUsd: string;
  totalUsd: string;
  authMode: string;
  prompt: string;
}

/** Bind the event stream to the same offline rendering the operator sees. */
export function validateTargetManifest(
  body: Fields,
  input: ExpectedTarget
): Target {
  const m = body['manifest'];
  const hash = body['manifestHash'];
  if (
    !object(m) ||
    !text(hash) ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    m['schemaVersion'] !== 'yellow-goal/target-bound-manifest/v1' ||
    m['engineVersion'] !== PINNED_ENGINE_VERSION ||
    m['protocolId'] !== PROTOCOL_V3 ||
    m['authMode'] !== input.authMode ||
    m['milestonePrompt'] !== input.prompt ||
    !oid(m['baseSha']) ||
    m['baseSha'] !== input.baseSha ||
    !text(m['targetRepository']) ||
    m['maxAttempts'] !== input.maxAttempts ||
    !count(m['maxAttempts']) ||
    m['maxAttempts'] < 1 ||
    m['maxAttempts'] > 3
  ) {
    invalid('invalid target manifest identity');
  }
  const checks = m['requiredChecks'];
  const evidence = m['evidence'];
  const caps = m['caps'];
  if (
    !strings(m['allowedPaths']) ||
    !m['allowedPaths'].length ||
    !strings(m['roMounts']) ||
    !Array.isArray(checks) ||
    !checks.length ||
    !checks.every(
      (c) => object(c) && text(c['id']) && text(c['command']) && text(c['cwd'])
    ) ||
    !object(evidence) ||
    !text(evidence['bundleDir']) ||
    !text(evidence['spendLedgerPath']) ||
    !object(caps) ||
    !amount(caps['perActionUsd']) ||
    !amount(caps['totalUsd']) ||
    caps['perActionUsd'] <= 0 ||
    caps['totalUsd'] < caps['perActionUsd'] ||
    caps['perActionUsd'] !== Number(input.perActionUsd) ||
    caps['totalUsd'] !== Number(input.totalUsd)
  ) {
    invalid('invalid target scope, checks, evidence or spend caps');
  }
  return {
    manifestHash: hash,
    targetRepository: m['targetRepository'],
    baseSha: m['baseSha'],
    maxAttempts: m['maxAttempts'],
    roMounts: m['roMounts'],
    bundleDir: evidence['bundleDir'],
    caps: { perActionUsd: caps['perActionUsd'], totalUsd: caps['totalUsd'] },
  };
}

const START_FIELDS = [
  'baseSha',
  'manifestHash',
  'targetRepository',
  'maxAttempts',
  'roMounts',
  'caps',
] as const;

function microDollars(usd: number): number {
  return Math.round(usd * 1e6);
}

export class TargetRunStreamValidator {
  private runId?: string;
  private approvalId?: string;
  private eventCount = 0;
  private spends: AttemptSpend[] = [];
  private summary?: TargetSummary;

  constructor(private readonly target: Target) {}

  get snapshot(): {
    runId?: string;
    eventCount: number;
    summary?: TargetSummary;
  } {
    return {
      runId: this.runId,
      eventCount: this.eventCount,
      summary: this.summary,
    };
  }

  finish(): void {
    if (!this.summary) invalid('incomplete target-bound stream');
  }

  accept(record: unknown): void {
    if (
      this.summary ||
      !object(record) ||
      record['schemaVersion'] !== RUN_EVENT_SCHEMA_VERSION ||
      !text(record['runId']) ||
      (this.runId !== undefined && record['runId'] !== this.runId) ||
      record['sequence'] !== this.eventCount ||
      !isRfc3339Timestamp(record['timestamp']) ||
      !object(record['payload'])
    )
      invalid('invalid or out-of-order v3 event');
    const p = record['payload'];
    const approvalId = p['approvalId'];
    const type = record['type'];
    if (
      !validApprovalId(approvalId) ||
      (type !== 'run.summary' &&
        ('candidateCommit' in p ||
          'candidateBranch' in p ||
          'bundleDir' in p)) ||
      (this.approvalId !== undefined && approvalId !== this.approvalId) ||
      ('simulation' in p && p['simulation'] !== false) ||
      ('protocolVersion' in p && p['protocolVersion'] !== PROTOCOL_V3) ||
      ('executor' in p && p['executor'] !== 'agx-claude-code') ||
      ('targetRepositoryHonored' in p && p['targetRepositoryHonored'] !== true)
    ) {
      invalid('inconsistent v3 approval, executor or protocol');
    }
    for (const field of START_FIELDS) {
      if (field in p && !isDeepStrictEqual(p[field], this.target[field]))
        invalid('v3 event disagrees with rendered ' + field);
    }
    if (!this.approvalId) {
      if (
        type !== 'run.start' ||
        p['protocolVersion'] !== PROTOCOL_V3 ||
        p['executor'] !== 'agx-claude-code' ||
        p['simulation'] !== false ||
        p['targetRepositoryHonored'] !== true ||
        !START_FIELDS.every((k) => k in p)
      ) {
        invalid('expected a complete v3 run.start');
      }
      this.runId = record['runId'];
      this.approvalId = approvalId;
    } else if (type === 'run.spend') {
      this.acceptSpend(p, approvalId);
    } else if (type === 'run.summary') {
      this.summary = this.readSummary(p, approvalId);
    } else invalid('unexpected v3 event');
    this.eventCount++;
  }

  private acceptSpend(p: Fields, approvalId: string): void {
    const { attemptIndex, costUsd, turns, durationMs, exitClass } = p;
    if (
      attemptIndex !== this.spends.length + 1 ||
      attemptIndex > this.target.maxAttempts ||
      (costUsd !== null && !amount(costUsd)) ||
      (turns !== null && !count(turns)) ||
      !count(durationMs) ||
      !text(exitClass) ||
      (this.spends.length && this.spends.at(-1)?.exitClass !== 'success')
    ) {
      invalid('invalid v3 per-attempt spend');
    }
    // The approved budget and remaining balance use six-decimal USD.
    const remaining = microDollars(
      this.target.caps.totalUsd - this.knownCost()
    );
    const limit = Math.min(
      microDollars(this.target.caps.perActionUsd),
      remaining
    );
    if (
      exitClass === 'success' &&
      (costUsd === null ||
        (attemptIndex > 1 && remaining <= 0) ||
        costUsd > limit / 1e6)
    ) {
      invalid('unmetered or over-budget successful attempt');
    }
    this.spends.push({
      approvalId,
      attemptIndex,
      costUsd,
      turns,
      durationMs,
      exitClass,
    });
  }

  private knownCost(): number {
    // The release reports the sum of metered costs to six decimal places.
    return (
      Math.round(
        this.spends.reduce((sum, s) => sum + (s.costUsd ?? 0), 0) * 1e6
      ) / 1e6
    );
  }

  private readSummary(p: Fields, approvalId: string): TargetSummary {
    const {
      outcome,
      attempts,
      totalCostUsd,
      candidateCommit,
      candidateBranch,
      bundleDir,
    } = p;
    if (
      p['targetRepositoryHonored'] !== true ||
      p['baseSha'] !== this.target.baseSha ||
      p['manifestHash'] !== this.target.manifestHash ||
      'bundlePath' in p ||
      (outcome !== 'verified' &&
        ('candidateCommit' in p || 'candidateBranch' in p))
    ) {
      invalid('inconsistent v3 summary identity');
    }
    const spend = {
      approvalId,
      spends: this.spends,
      totalCostUsd: this.spends.some((s) => s.costUsd === null)
        ? null
        : this.knownCost(),
    };
    // 0.5.0 also emits a minimal worker failure on an unexpected engine throw.
    if (
      outcome === 'worker-failed' &&
      p['reason'] === 'engine-error' &&
      object(p['evidence']) &&
      p['evidence']['stage'] === 'protocol' &&
      !(
        'attempts' in p ||
        'attemptIndex' in p ||
        'totalCostUsd' in p ||
        'bundleDir' in p
      )
    ) {
      return { outcome, ...spend, reason: 'engine-error' };
    }
    if (
      totalCostUsd !== this.knownCost() ||
      !Array.isArray(attempts) ||
      attempts.length > this.spends.length ||
      !attempts.every(
        (a, i) =>
          object(a) &&
          a['attemptIndex'] === i + 1 &&
          typeof a['accepted'] === 'boolean' &&
          (!a['accepted'] || i === attempts.length - 1) &&
          strings(a['reasons']) &&
          count(a['candidatePatchBytes']) &&
          count(a['outOfScopeChangesCount']) &&
          this.spends[i]?.exitClass === 'success'
      )
    )
      invalid('invalid v3 attempt evidence or cost');
    if (outcome === 'worker-failed') {
      const index = p['attemptIndex'];
      if (
        'bundleDir' in p ||
        !text(p['reason']) ||
        !object(p['evidence']) ||
        !count(index) ||
        index > this.target.maxAttempts ||
        index < this.spends.length ||
        index > attempts.length + 1
      )
        invalid('invalid worker failure');
      return { outcome, ...spend, reason: p['reason'] };
    }
    const {
      outOfScopeChanges: paths,
      outOfScopeChangesCount: n,
      outOfScopeChangesTruncated: truncated,
    } = p;
    const last: unknown = attempts.at(-1);
    if (
      !object(last) ||
      attempts.length !== this.spends.length ||
      last['accepted'] !== (outcome === 'verified') ||
      bundleDir !== this.target.bundleDir ||
      !strings(paths) ||
      !count(n) ||
      last['outOfScopeChangesCount'] !== n ||
      paths.length !== Math.min(200, n) ||
      truncated !== (n > 200 ? true : undefined)
    ) {
      invalid('invalid v3 verification evidence or bundle');
    }
    const evidence = {
      ...spend,
      bundleDir,
      outOfScopeChanges: paths,
      outOfScopeChangesCount: n,
      ...(truncated ? { outOfScopeChangesTruncated: true } : {}),
    };
    if (outcome === 'verification-rejected') {
      const stop = p['stopReason'];
      if (
        !strings(p['reasons']) ||
        (stop === 'max-attempts' &&
          attempts.length !== this.target.maxAttempts) ||
        (stop === 'loop-detected' && attempts.length < 2) ||
        (stop !== 'loop-detected' &&
          stop !== 'budget-exhausted' &&
          stop !== 'max-attempts')
      )
        invalid('invalid rejection');
      return { outcome, ...evidence, reason: stop };
    }
    if (
      outcome !== 'verified' ||
      !oid(candidateCommit) ||
      candidateCommit === this.target.baseSha ||
      candidateBranch !== 'refs/heads/goal-gen/candidate/' + approvalId ||
      'stopReason' in p ||
      'reason' in p
    )
      invalid('invalid verified candidate');
    return { outcome, ...evidence, candidateCommit, candidateBranch };
  }
}
