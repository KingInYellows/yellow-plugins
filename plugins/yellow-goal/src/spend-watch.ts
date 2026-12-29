/**
 * Watches an approved run's raw stdout for spend past its approval. It is
 * separate from the stream validators because they stop at the first rejected
 * record, while the engine may keep running, and spending, after it.
 */
import { isUtf8 } from 'node:buffer';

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

// Recheck SpendExitClass and AgentRunFailureClass when changing the engine
// pin. Only an exact failure label proves that the engine ended the attempt.
const SPEND_EXIT_CLASSES = new Set([
  'success',
  'error-result',
  'budget',
  'max-turns',
  'permission-denied',
  'malformed-output',
  'cost-unmetered',
  'timeout',
  'cancel',
  'spawn-error',
  'worker-not-terminated',
  'auth-mode-mismatch',
  'worktree-refused',
  'mode-rejected',
  'wall-clock',
  'engine-error',
]);

export function hasSpendStatus(value: unknown): value is string {
  return typeof value === 'string' && SPEND_EXIT_CLASSES.has(value);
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
 * An unreadable line can still name a spend. Match nested fields too:
 * stopping early is safer than missing a spend. After compacting whitespace,
 * six bytes per character cover even a fully Unicode-escaped key and value.
 */
const SPEND_TYPE = '"type":"run.spend"';
const SPEND_TYPE_MAX_LENGTH = SPEND_TYPE.length * 6;

function collapseWhitespace(line: string): string {
  return line.replace(/[ \t\r\n]+/g, ' ').replace(/ ?: ?/g, ':');
}

function namesSpend(line: string): boolean {
  if (line.includes(SPEND_TYPE)) return true;
  if (!line.includes('\\u00')) return false;
  // Decode only marker text, never quotes, colons or backslashes. Keep the
  // raw suffix for the next chunk in case an escape crosses the boundary.
  const decoded = line.replace(
    /\\u00([0-7][\da-fA-F])/g,
    (raw, hex: string) => {
      const char = String.fromCharCode(Number.parseInt(hex, 16));
      return /[a-z.]/.test(char) ? char : raw;
    }
  );
  return decoded.includes(SPEND_TYPE);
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
   * Never throws. A line that is oversized or not valid JSON is skipped,
   * because garbage alone must not end an approved run, unless it names the
   * spend type. Then it counts as a spend of unknown cost.
   */
  push(chunk: Buffer): void {
    // Keep one character per byte for framing. A UTF-8 character can span
    // chunks, so decode only after the entire bounded line has arrived.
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
    this.pending = collapseWhitespace(this.pending);
    // Counted at once, because the line may never end.
    if (!this.skippedSpend && namesSpend(this.pending)) {
      this.skippedSpend = true;
      this.readSpend(UNREADABLE_SPEND);
    }
    // Keep just enough to find a type value split across chunks.
    this.pending = this.pending.slice(1 - SPEND_TYPE_MAX_LENGTH);
  }

  private readLine(line: string): void {
    const bytes = Buffer.from(line, 'latin1');
    let record: unknown;
    try {
      // Strip a leading BOM like the framer. Allow replacement characters
      // only to recognize the type (including escapes) on a damaged line.
      record = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      if (namesSpend(collapseWhitespace(line)))
        this.readSpend(UNREADABLE_SPEND);
      return;
    }
    if (!isPlainObject(record) || record['type'] !== 'run.spend') return;
    const payload = record['payload'];
    // Never classify a failed attempt from a malformed UTF-8 payload.
    this.readSpend(
      isUtf8(bytes) && isPlainObject(payload) ? payload : UNREADABLE_SPEND
    );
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
    // An unknown status counts as unmetered, even with a numeric cost.
    const hasStatus = hasSpendStatus(exitClass);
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
