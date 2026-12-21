"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SpendWatch = void 0;
/**
 * Watches an approved run's raw stdout for spend past its approval. It is
 * separate from the stream validators because they stop at the first rejected
 * record, while the engine may keep running, and spending, after it.
 */
const provider_protocol_js_1 = require("./provider-protocol.js");
function microDollars(usd) {
    return Math.round(usd * 1e6);
}
class SpendWatch {
    approved;
    maxRecordBytes;
    pending = '';
    skipping = false;
    attempts = 0;
    spentUsd = 0;
    pastApproval = false;
    constructor(approved, maxRecordBytes) {
        this.approved = approved;
        this.maxRecordBytes = maxRecordBytes;
    }
    /** True once any spend record went past the approved attempts or budget. */
    get exceeded() {
        return this.pastApproval;
    }
    /** Never throws: lines that are not spend records are skipped. */
    push(chunk) {
        // latin1 keeps one character per byte; the fields read here are ASCII.
        const lines = chunk.toString('latin1').split('\n');
        const rest = lines.pop() ?? '';
        for (const line of lines) {
            this.append(line);
            if (!this.skipping)
                this.readLine(this.pending);
            this.pending = '';
            this.skipping = false;
        }
        this.append(rest);
    }
    append(part) {
        if (this.skipping)
            return;
        if (this.pending.length + part.length > this.maxRecordBytes) {
            this.pending = '';
            this.skipping = true;
            return;
        }
        this.pending += part;
    }
    readLine(line) {
        let record;
        try {
            record = JSON.parse(line);
        }
        catch {
            return;
        }
        if (!(0, provider_protocol_js_1.isPlainObject)(record) || record['type'] !== 'run.spend')
            return;
        const payload = record['payload'];
        this.readSpend((0, provider_protocol_js_1.isPlainObject)(payload) ? payload : {});
    }
    readSpend(payload) {
        const { attemptIndex, costUsd, exitClass } = payload;
        this.attempts += 1;
        const attempt = Math.max(this.attempts, typeof attemptIndex === 'number' ? attemptIndex : 0);
        if (attempt > this.approved.maxAttempts)
            this.pastApproval = true;
        // A garbled cost counts as unmetered, so it cannot refill the balance.
        const cost = typeof costUsd === 'number' && Number.isFinite(costUsd) && costUsd >= 0
            ? costUsd
            : undefined;
        // An attempt the engine already failed may report a cost over its cap.
        if (exitClass === 'success' && this.isOverBudget(attempt, cost))
            this.pastApproval = true;
        this.spentUsd += cost ?? 0;
    }
    isOverBudget(attempt, cost) {
        const { caps } = this.approved;
        if (caps === undefined)
            return false;
        if (cost === undefined)
            return true;
        const remaining = microDollars(caps.totalUsd - this.spentUsd);
        if (attempt > 1 && remaining <= 0)
            return true;
        return cost > Math.min(microDollars(caps.perActionUsd), remaining) / 1e6;
    }
}
exports.SpendWatch = SpendWatch;
