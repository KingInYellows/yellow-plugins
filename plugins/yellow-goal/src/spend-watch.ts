/**
 * Watches an approved run's raw stdout for spend past its approval. It is
 * separate from the stream validators because they stop at the first rejected
 * record, while the engine may keep running, and spending, after it.
 */
import { isPlainObject } from './provider-protocol.js';

export interface ApprovedSpend {
  readonly maxAttempts: number;
  /** Absent for protocol v2, whose stream carries no checked budget. */
  readonly caps?: {
    readonly perActionUsd: number;
    readonly totalUsd: number;
  };
}

export function microDollars(usd: number): number {
  return Math.round(usd * 1e6);
}

/**
 * Whether a successful attempt went past the approved budget. The approved
 * budget, the summed cost and the remaining balance use six-decimal USD.
 * An unmetered cost (null) counts as over budget.
 */
export function isOverBudget(
  caps: { readonly perActionUsd: number; readonly totalUsd: number },
  attemptIndex: number,
  spentUsd: number,
  costUsd: number | null
): boolean {
  if (costUsd === null) return true;
  const spent = microDollars(spentUsd) / 1e6;
  const remaining = microDollars(caps.totalUsd - spent);
  if (attemptIndex > 1 && remaining <= 0) return true;
  return costUsd > Math.min(microDollars(caps.perActionUsd), remaining) / 1e6;
}

export class SpendWatch {
  private pending = '';
  private skipping = false;
  private attempts = 0;
  private spentUsd = 0;
  private attemptFailed = false;
  private pastApproval = false;

  constructor(
    private readonly approved: ApprovedSpend,
    private readonly maxRecordBytes: number
  ) {}

  /** True once any spend record went past the approved attempts or budget. */
  get exceeded(): boolean {
    return this.pastApproval;
  }

  /** Never throws: lines that are not spend records are skipped. */
  push(chunk: Buffer): void {
    // latin1 keeps one character per byte; the fields read here are ASCII.
    const lines = chunk.toString('latin1').split('\n');
    const rest = lines.pop() ?? '';
    for (const line of lines) {
      this.append(line);
      if (!this.skipping) this.readLine(this.pending);
      this.pending = '';
      this.skipping = false;
    }
    this.append(rest);
  }

  private append(part: string): void {
    if (this.skipping) return;
    if (this.pending.length + part.length > this.maxRecordBytes) {
      this.pending = '';
      this.skipping = true;
      return;
    }
    this.pending += part;
  }

  private readLine(line: string): void {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      return;
    }
    if (!isPlainObject(record) || record['type'] !== 'run.spend') return;
    const payload = record['payload'];
    this.readSpend(isPlainObject(payload) ? payload : {});
  }

  private readSpend(payload: Record<string, unknown>): void {
    const { attemptIndex, costUsd, exitClass } = payload;
    this.attempts += 1;
    const attempt = Math.max(
      this.attempts,
      typeof attemptIndex === 'number' ? attemptIndex : 0
    );
    // A failed attempt ends the run, so any spend after one is unapproved.
    if (attempt > this.approved.maxAttempts || this.attemptFailed)
      this.pastApproval = true;
    this.attemptFailed = exitClass !== 'success';
    // A garbled cost counts as unmetered, so it cannot refill the balance.
    const cost =
      typeof costUsd === 'number' && Number.isFinite(costUsd) && costUsd >= 0
        ? costUsd
        : null;
    // An attempt the engine already failed may report a cost over its cap.
    const { caps } = this.approved;
    if (
      caps !== undefined &&
      exitClass === 'success' &&
      isOverBudget(caps, attempt, this.spentUsd, cost)
    )
      this.pastApproval = true;
    this.spentUsd += cost ?? 0;
  }
}
