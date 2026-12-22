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

/**
 * How a `run.spend` type field looks on a raw line without its whitespace. Text
 * inside another string value has escaped quotes, so it does not match.
 */
const SPEND_TYPE = '"type":"run.spend"';

function withoutWhitespace(line: string): string {
  return line.replace(/[ \t\r\n]+/g, '');
}

/** Stands in for a spend record that cannot be read: a success of unknown
 *  cost, which is over any checked budget. */
const UNREADABLE_SPEND = { exitClass: 'success' };

export class SpendWatch {
  private pending = '';
  private skipping = false;
  private skippedSpend = false;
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

  /**
   * Never throws. A line that is oversized or not JSON is skipped, because
   * garbage alone must not end an approved run, unless it names the spend
   * type. Then it counts as a spend of unknown cost.
   */
  push(chunk: Buffer): void {
    // latin1 keeps one character per byte; the fields read here are ASCII.
    const lines = chunk.toString('latin1').split('\n');
    const rest = lines.pop() ?? '';
    for (const line of lines) {
      // The framer counts the line end towards the record size too.
      this.append(`${line}\n`);
      if (!this.skipping) this.readLine(this.pending);
      this.pending = '';
      this.skipping = false;
      this.skippedSpend = false;
    }
    this.append(rest);
  }

  private append(part: string): void {
    this.pending += part;
    if (!this.skipping && this.pending.length <= this.maxRecordBytes) return;
    this.skipping = true;
    this.pending = withoutWhitespace(this.pending);
    // Counted at once, because the line may never end.
    if (!this.skippedSpend && this.pending.includes(SPEND_TYPE)) {
      this.skippedSpend = true;
      this.readSpend(UNREADABLE_SPEND);
    }
    // Keep just enough to find a type value split across chunks.
    this.pending = this.pending.slice(1 - SPEND_TYPE.length);
  }

  private readLine(line: string): void {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      if (withoutWhitespace(line).includes(SPEND_TYPE))
        this.readSpend(UNREADABLE_SPEND);
      return;
    }
    if (!isPlainObject(record) || record['type'] !== 'run.spend') return;
    const payload = record['payload'];
    this.readSpend(isPlainObject(payload) ? payload : UNREADABLE_SPEND);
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
    // Only a readable status shows that the engine failed the attempt.
    const hasStatus = typeof exitClass === 'string' && exitClass.trim() !== '';
    this.attemptFailed = hasStatus && exitClass !== 'success';
    // A garbled cost counts as unmetered, so it cannot refill the balance.
    const cost =
      hasStatus &&
      typeof costUsd === 'number' &&
      Number.isFinite(costUsd) &&
      costUsd >= 0
        ? costUsd
        : null;
    // An attempt the engine already failed may report a cost over its cap.
    const { caps } = this.approved;
    if (
      caps !== undefined &&
      !this.attemptFailed &&
      isOverBudget(caps, attempt, this.spentUsd, cost)
    )
      this.pastApproval = true;
    this.spentUsd += cost ?? 0;
  }
}
