/** Observable Protocol v3 evidence. Approval verification remains in goal-gen. */
import { isDeepStrictEqual } from 'node:util';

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
import { oid, strings, text, type Target } from './target-manifest.js';

type Fields = Record<string, unknown>;
type AttemptSpend = ValidatedRealSpend & { attemptIndex: number };

export interface TargetSummary {
  outcome: RealRunOutcomeKind;
  approvalId: string;
  spends: readonly AttemptSpend[];
  totalCostUsd: number | null;
  bundleDir?: string;
  incompleteBundle?: {
    bundleDir: string;
    bundleComplete: false;
    candidateRefRolledBack?: boolean;
  };
  candidateCommit?: string;
  candidateBranch?: string;
  outOfScopeChanges?: string[];
  outOfScopeChangesCount?: number;
  outOfScopeChangesTruncated?: boolean;
  reason?: string;
}

export function validApprovalId(value: unknown): value is string {
  return (
    text(value) && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
  );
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

const RUN_IDENTITY = {
  simulation: false,
  protocolVersion: PROTOCOL_V3,
  executor: 'agx-claude-code',
  targetRepositoryHonored: true,
};

function consistentPayload(p: Fields, type: unknown, target: Target): boolean {
  const match = (key: string, value: unknown): boolean =>
    !(key in p) || isDeepStrictEqual(p[key], value);
  return (
    Object.entries(RUN_IDENTITY).every(([key, value]) => match(key, value)) &&
    START_FIELDS.every((key) => match(key, target[key])) &&
    (type === 'run.summary' ||
      !['candidateCommit', 'candidateBranch', 'bundleDir'].some(
        (key) => key in p
      ))
  );
}

function validEnvelope(
  record: unknown,
  sequence: number
): record is Fields & { runId: string; payload: Fields } {
  return (
    object(record) &&
    record['schemaVersion'] === RUN_EVENT_SCHEMA_VERSION &&
    text(record['runId']) &&
    record['sequence'] === sequence &&
    isRfc3339Timestamp(record['timestamp']) &&
    object(record['payload'])
  );
}

function validMeasurements(
  cost: unknown,
  turns: unknown,
  duration: unknown
): boolean {
  return (
    (cost === null || amount(cost)) &&
    (turns === null || count(turns)) &&
    count(duration)
  );
}

function validAttempt(a: unknown, i: number, attempts: unknown[]): boolean {
  return (
    object(a) &&
    a['attemptIndex'] === i + 1 &&
    typeof a['accepted'] === 'boolean' &&
    (!a['accepted'] || i === attempts.length - 1) &&
    strings(a['reasons']) &&
    count(a['candidatePatchBytes']) &&
    count(a['outOfScopeChangesCount'])
  );
}

function checkSummaryIdentity(p: Fields, target: Target): void {
  if (
    p['targetRepositoryHonored'] !== true ||
    p['baseSha'] !== target.baseSha ||
    p['manifestHash'] !== target.manifestHash ||
    'bundlePath' in p ||
    (p['outcome'] !== 'verified' &&
      ('candidateCommit' in p || 'candidateBranch' in p))
  ) {
    invalid('inconsistent v3 summary identity');
  }
}

// The 0.5.0 protocol fallback has no accounting or terminal attempt evidence.
function isEngineError(p: Fields): boolean {
  return (
    p['outcome'] === 'worker-failed' &&
    p['reason'] === 'engine-error' &&
    object(p['evidence']) &&
    p['evidence']['stage'] === 'protocol' &&
    !['attempts', 'attemptIndex', 'totalCostUsd', 'bundleDir'].some(
      (key) => key in p
    )
  );
}

function incompleteBundle(
  evidence: unknown,
  target: Target
): TargetSummary['incompleteBundle'] {
  if (
    !object(evidence) ||
    !('bundleComplete' in evidence || 'bundleDir' in evidence)
  )
    return;
  const rolledBack = evidence['candidateRefRolledBack'];
  if (
    evidence['bundleComplete'] !== false ||
    evidence['bundleDir'] !== target.bundleDir ||
    (rolledBack !== undefined && typeof rolledBack !== 'boolean')
  )
    invalid('invalid incomplete bundle evidence');
  return {
    bundleDir: target.bundleDir,
    bundleComplete: false,
    candidateRefRolledBack: rolledBack,
  };
}

function checkWorkerFailure(
  p: Fields,
  target: Target,
  spent: number,
  attempts: number
): string {
  const index = p['attemptIndex'];
  if (
    'bundleDir' in p ||
    !text(p['reason']) ||
    !object(p['evidence']) ||
    !count(index) ||
    index > target.maxAttempts ||
    index < spent ||
    index > attempts + 1
  )
    invalid('invalid worker failure');
  return p['reason'];
}

function checkRejection(
  p: Fields,
  target: Target,
  attempts: number,
  cost: number
): string {
  const stop = p['stopReason'];
  if (stop === 'max-attempts' && attempts === target.maxAttempts) return stop;
  if (stop === 'loop-detected' && attempts >= 2) return stop;
  // Only a pending next attempt can stop for lack of remaining budget.
  if (
    stop === 'budget-exhausted' &&
    attempts < target.maxAttempts &&
    microDollars(target.caps.totalUsd - cost) <= 0
  )
    return stop;
  invalid('invalid rejection');
}

function readCandidate(
  p: Fields,
  target: Target,
  approvalId: string
): { candidateCommit: string; candidateBranch: string } {
  const { candidateCommit, candidateBranch } = p;
  if (
    p['outcome'] !== 'verified' ||
    !oid(candidateCommit) ||
    candidateCommit === target.baseSha ||
    candidateBranch !== 'refs/heads/goal-gen/candidate/' + approvalId ||
    'stopReason' in p ||
    'reason' in p
  )
    invalid('invalid verified candidate');
  return { candidateCommit, candidateBranch };
}

// R17 strips out-of-scope changes from the patch but retains their evidence,
// including on a verified attempt. The wire list is capped at 200 entries.
function readScopeEvidence(
  p: Fields,
  last: Fields
): Pick<
  TargetSummary,
  'outOfScopeChanges' | 'outOfScopeChangesCount' | 'outOfScopeChangesTruncated'
> {
  const {
    outOfScopeChanges: paths,
    outOfScopeChangesCount: n,
    outOfScopeChangesTruncated: truncated,
  } = p;
  if (
    !strings(paths) ||
    !count(n) ||
    last['outOfScopeChangesCount'] !== n ||
    paths.length !== Math.min(200, n) ||
    truncated !== (n > 200 ? true : undefined)
  )
    invalid('invalid v3 scope evidence');
  return {
    outOfScopeChanges: paths,
    outOfScopeChangesCount: n,
    ...(truncated ? { outOfScopeChangesTruncated: true } : {}),
  };
}

export class TargetRunStreamValidator {
  private runId?: string;
  private approvalId?: string;
  private eventCount = 0;
  private spends: AttemptSpend[] = [];
  private summary?: TargetSummary;
  private exceededApproval = false;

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

  /**
   * True once a complete run.start matched the rendered target, until a spend
   * record goes past the approved attempts or budget.
   */
  get mayFinish(): boolean {
    return this.approvalId !== undefined && !this.exceededApproval;
  }

  finish(): void {
    if (!this.summary) invalid('incomplete target-bound stream');
  }

  accept(record: unknown): void {
    if (
      this.summary ||
      !validEnvelope(record, this.eventCount) ||
      (this.runId !== undefined && record.runId !== this.runId)
    )
      invalid('invalid or out-of-order v3 event');
    this.acceptEvent(record['type'], record.runId, record.payload);
    this.eventCount++;
  }

  private acceptEvent(type: unknown, runId: string, p: Fields): void {
    const approvalId = p['approvalId'];
    if (
      !validApprovalId(approvalId) ||
      (this.approvalId !== undefined && approvalId !== this.approvalId) ||
      !consistentPayload(p, type, this.target)
    ) {
      invalid('inconsistent v3 approval, executor or protocol');
    }
    this.acceptPayload(type, runId, p, approvalId);
  }

  private acceptPayload(
    type: unknown,
    runId: string,
    p: Fields,
    approvalId: string
  ): void {
    if (!this.approvalId) {
      const required = [...Object.keys(RUN_IDENTITY), ...START_FIELDS];
      if (type !== 'run.start' || !required.every((key) => key in p))
        invalid('expected a complete v3 run.start');
      this.runId = runId;
      this.approvalId = approvalId;
    } else if (type === 'run.spend') {
      this.acceptSpend(p, approvalId);
    } else if (type === 'run.summary') {
      this.summary = this.readSummary(p, approvalId);
    } else invalid('unexpected v3 event');
  }

  private acceptSpend(p: Fields, approvalId: string): void {
    const { attemptIndex, costUsd, turns, durationMs, exitClass } = p;
    const previous = this.spends.at(-1);
    if (count(attemptIndex) && attemptIndex > this.target.maxAttempts)
      this.exceededApproval = true;
    if (
      attemptIndex !== this.spends.length + 1 ||
      attemptIndex > this.target.maxAttempts ||
      !validMeasurements(costUsd, turns, durationMs) ||
      !text(exitClass) ||
      (previous && previous.exitClass !== 'success')
    )
      invalid('invalid v3 per-attempt spend');
    const spend = {
      approvalId,
      attemptIndex,
      costUsd,
      turns,
      durationMs,
      exitClass,
    } as AttemptSpend;
    if (exitClass === 'success') this.checkBudget(spend);
    this.spends.push(spend);
  }

  private checkBudget({ attemptIndex, costUsd }: AttemptSpend): void {
    // The approved budget and remaining balance use six-decimal USD.
    const remaining = microDollars(
      this.target.caps.totalUsd - this.knownCost()
    );
    const limit = Math.min(
      microDollars(this.target.caps.perActionUsd),
      remaining
    );
    if (
      costUsd === null ||
      (attemptIndex > 1 && remaining <= 0) ||
      costUsd > limit / 1e6
    ) {
      this.exceededApproval = true;
      invalid('unmetered or over-budget successful attempt');
    }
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
    checkSummaryIdentity(p, this.target);
    const observed = { approvalId, spends: this.spends };
    if (isEngineError(p)) {
      return {
        ...observed,
        outcome: 'worker-failed',
        reason: 'engine-error',
        totalCostUsd: null,
      };
    }
    const attempts = this.checkedAttempts(p);
    const totalCostUsd = this.spends.some((s) => s.costUsd === null)
      ? null
      : this.knownCost();
    const evidence = { ...observed, totalCostUsd };
    if (p['outcome'] === 'worker-failed') {
      const reason = checkWorkerFailure(
        p,
        this.target,
        this.spends.length,
        attempts.length
      );
      return {
        ...evidence,
        outcome: 'worker-failed',
        reason,
        incompleteBundle: incompleteBundle(p['evidence'], this.target),
      };
    }
    return { ...evidence, ...this.readVerification(p, attempts, approvalId) };
  }

  private checkedAttempts(p: Fields): unknown[] {
    const attempts = p['attempts'];
    if (
      p['totalCostUsd'] !== this.knownCost() ||
      !Array.isArray(attempts) ||
      attempts.length > this.spends.length ||
      !attempts.every(validAttempt) ||
      !attempts.every((_, i) => this.spends[i]?.exitClass === 'success')
    )
      invalid('invalid v3 attempt evidence or cost');
    return attempts;
  }

  private readVerification(
    p: Fields,
    attempts: unknown[],
    approvalId: string
  ): Omit<TargetSummary, 'approvalId' | 'spends' | 'totalCostUsd'> {
    const last = attempts.at(-1);
    const outcome = p['outcome'];
    if (
      !object(last) ||
      attempts.length !== this.spends.length ||
      last['accepted'] !== (outcome === 'verified') ||
      p['bundleDir'] !== this.target.bundleDir
    )
      invalid('invalid v3 verification evidence or bundle');
    const evidence = {
      bundleDir: this.target.bundleDir,
      ...readScopeEvidence(p, last),
    };
    if (outcome === 'verification-rejected') {
      if (!strings(p['reasons'])) invalid('invalid rejection reasons');
      return {
        outcome,
        ...evidence,
        reason: checkRejection(
          p,
          this.target,
          attempts.length,
          this.knownCost()
        ),
      };
    }
    return {
      outcome: 'verified',
      ...evidence,
      ...readCandidate(p, this.target, approvalId),
    };
  }
}
