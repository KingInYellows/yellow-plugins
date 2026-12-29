"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SpendWatch = void 0;
exports.microDollars = microDollars;
exports.hasSpendStatus = hasSpendStatus;
exports.isOverBudget = isOverBudget;
/**
 * Watches an approved run's raw stdout for spend past its approval. It is
 * separate from the stream validators because they stop at the first rejected
 * record, while the engine may keep running, and spending, after it.
 */
const node_buffer_1 = require("node:buffer");
const provider_protocol_js_1 = require("./provider-protocol.js");
function microDollars(usd) {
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
function hasSpendStatus(value) {
    return typeof value === 'string' && SPEND_EXIT_CLASSES.has(value);
}
/**
 * Whether a successful attempt went past the approved budget. The approved
 * budget, the summed cost and the remaining balance use six-decimal USD.
 * An unmetered cost (null) counts as over budget.
 */
function isOverBudget(caps, attemptIndex, spentUsd, costUsd) {
    if (costUsd === null)
        return true;
    const spent = microDollars(spentUsd) / 1e6;
    const remaining = microDollars(caps.totalUsd - spent);
    if (attemptIndex > 1 && remaining <= 0)
        return true;
    return costUsd > Math.min(microDollars(caps.perActionUsd), remaining) / 1e6;
}
/**
 * An unreadable line can still name a spend. Match nested fields too:
 * stopping early is safer than missing a spend. After compacting whitespace,
 * six bytes per character cover even a fully Unicode-escaped key and value.
 */
const SPEND_TYPE = '"type":"run.spend"';
const SPEND_TYPE_MAX_LENGTH = SPEND_TYPE.length * 6;
function collapseWhitespace(line) {
    return line.replace(/[ \t\r\n]+/g, ' ').replace(/ ?: ?/g, ':');
}
function namesSpend(line) {
    if (line.includes(SPEND_TYPE))
        return true;
    if (!line.includes('\\u00'))
        return false;
    // Decode only marker text, never quotes, colons or backslashes. Keep the
    // raw suffix for the next chunk in case an escape crosses the boundary.
    const decoded = line.replace(/\\u00([0-7][\da-fA-F])/g, (raw, hex) => {
        const char = String.fromCharCode(Number.parseInt(hex, 16));
        return /[a-z.]/.test(char) ? char : raw;
    });
    return decoded.includes(SPEND_TYPE);
}
/** Stands in for a spend record that cannot be read: a success of unknown
 *  cost, which is over any checked budget. */
const UNREADABLE_SPEND = { exitClass: 'success' };
class SpendWatch {
    approved;
    maxRecordBytes;
    pending = '';
    skipping = false;
    skippedSpend = false;
    attempts = 0;
    spentUsd = 0;
    attemptFailed = false;
    pastApproval = false;
    constructor(approved, maxRecordBytes) {
        this.approved = approved;
        this.maxRecordBytes = maxRecordBytes;
    }
    /** True once any spend record went past the approved attempts or budget. */
    get exceeded() {
        return this.pastApproval;
    }
    /**
     * Never throws. A line that is oversized or not valid JSON is skipped,
     * because garbage alone must not end an approved run, unless it names the
     * spend type. Then it counts as a spend of unknown cost.
     */
    push(chunk) {
        // Keep one character per byte for framing. A UTF-8 character can span
        // chunks, so decode only after the entire bounded line has arrived.
        const lines = chunk.toString('latin1').split('\n');
        const rest = lines.pop() ?? '';
        for (const line of lines) {
            // The framer counts the line end towards the record size too.
            this.append(`${line}\n`);
            if (!this.skipping)
                this.readLine(this.pending);
            this.pending = '';
            this.skipping = false;
            this.skippedSpend = false;
        }
        this.append(rest);
    }
    append(part) {
        this.pending += part;
        if (!this.skipping && this.pending.length <= this.maxRecordBytes)
            return;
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
    readLine(line) {
        const bytes = Buffer.from(line, 'latin1');
        let record;
        try {
            // Strip a leading BOM like the framer. Allow replacement characters
            // only to recognize the type (including escapes) on a damaged line.
            record = JSON.parse(new TextDecoder().decode(bytes));
        }
        catch {
            if (namesSpend(collapseWhitespace(line)))
                this.readSpend(UNREADABLE_SPEND);
            return;
        }
        if (!(0, provider_protocol_js_1.isPlainObject)(record) || record['type'] !== 'run.spend')
            return;
        const payload = record['payload'];
        // Never classify a failed attempt from a malformed UTF-8 payload.
        this.readSpend((0, node_buffer_1.isUtf8)(bytes) && (0, provider_protocol_js_1.isPlainObject)(payload) ? payload : UNREADABLE_SPEND);
    }
    readSpend(payload) {
        const { attemptIndex, costUsd, exitClass } = payload;
        this.attempts += 1;
        const attempt = Math.max(this.attempts, typeof attemptIndex === 'number' ? attemptIndex : 0);
        // A failed attempt ends the run, so any spend after one is unapproved.
        if (attempt > this.approved.maxAttempts || this.attemptFailed)
            this.pastApproval = true;
        // An unknown status counts as unmetered, even with a numeric cost.
        const hasStatus = hasSpendStatus(exitClass);
        this.attemptFailed = hasStatus && exitClass !== 'success';
        // A garbled cost counts as unmetered, so it cannot refill the balance.
        const cost = hasStatus &&
            typeof costUsd === 'number' &&
            Number.isFinite(costUsd) &&
            costUsd >= 0
            ? costUsd
            : null;
        // An attempt the engine already failed may report a cost over its cap.
        const { caps } = this.approved;
        if (caps !== undefined &&
            !this.attemptFailed &&
            isOverBudget(caps, attempt, this.spentUsd, cost))
            this.pastApproval = true;
        this.spentUsd += cost ?? 0;
    }
}
exports.SpendWatch = SpendWatch;
