"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TargetRunStreamValidator = void 0;
exports.validApprovalId = validApprovalId;
exports.validateTargetManifest = validateTargetManifest;
/** Observable Protocol v3 evidence. Approval verification remains in goal-gen. */
const node_util_1 = require("node:util");
const pin_js_1 = require("./pin.js");
const provider_protocol_js_1 = require("./provider-protocol.js");
function text(value) {
    return typeof value === 'string' && value.trim().length > 0;
}
function strings(value) {
    return Array.isArray(value) && value.every(text);
}
function oid(value) {
    return text(value) && /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);
}
function validApprovalId(value) {
    return (text(value) && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value));
}
/** Bind the event stream to the same offline rendering the operator sees. */
function validateTargetManifest(body, input) {
    const m = body['manifest'];
    const hash = body['manifestHash'];
    if (!(0, provider_protocol_js_1.isPlainObject)(m) ||
        !text(hash) ||
        !/^[a-f0-9]{64}$/.test(hash) ||
        m['schemaVersion'] !== 'yellow-goal/target-bound-manifest/v1' ||
        m['engineVersion'] !== pin_js_1.PINNED_ENGINE_VERSION ||
        m['protocolId'] !== provider_protocol_js_1.PROTOCOL_V3 ||
        m['authMode'] !== input.authMode ||
        m['milestonePrompt'] !== input.prompt ||
        !oid(m['baseSha']) ||
        m['baseSha'] !== input.baseSha ||
        !text(m['targetRepository']) ||
        m['maxAttempts'] !== input.maxAttempts ||
        !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(m['maxAttempts']) ||
        m['maxAttempts'] < 1 ||
        m['maxAttempts'] > 3) {
        (0, provider_protocol_js_1.invalid)('invalid target manifest identity');
    }
    const checks = m['requiredChecks'];
    const evidence = m['evidence'];
    const caps = m['caps'];
    if (!strings(m['allowedPaths']) ||
        !m['allowedPaths'].length ||
        !strings(m['roMounts']) ||
        !Array.isArray(checks) ||
        !checks.length ||
        !checks.every((c) => (0, provider_protocol_js_1.isPlainObject)(c) && text(c['id']) && text(c['command']) && text(c['cwd'])) ||
        !(0, provider_protocol_js_1.isPlainObject)(evidence) ||
        !text(evidence['bundleDir']) ||
        !text(evidence['spendLedgerPath']) ||
        !(0, provider_protocol_js_1.isPlainObject)(caps) ||
        !(0, provider_protocol_js_1.isFiniteNonNegativeNumber)(caps['perActionUsd']) ||
        !(0, provider_protocol_js_1.isFiniteNonNegativeNumber)(caps['totalUsd']) ||
        caps['perActionUsd'] <= 0 ||
        caps['totalUsd'] < caps['perActionUsd'] ||
        caps['perActionUsd'] !== Number(input.perActionUsd) ||
        caps['totalUsd'] !== Number(input.totalUsd)) {
        (0, provider_protocol_js_1.invalid)('invalid target scope, checks, evidence or spend caps');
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
];
function microDollars(usd) {
    return Math.round(usd * 1e6);
}
class TargetRunStreamValidator {
    target;
    runId;
    approvalId;
    eventCount = 0;
    spends = [];
    summary;
    constructor(target) {
        this.target = target;
    }
    get snapshot() {
        return {
            runId: this.runId,
            eventCount: this.eventCount,
            summary: this.summary,
        };
    }
    finish() {
        if (!this.summary)
            (0, provider_protocol_js_1.invalid)('incomplete target-bound stream');
    }
    accept(record) {
        if (this.summary ||
            !(0, provider_protocol_js_1.isPlainObject)(record) ||
            record['schemaVersion'] !== provider_protocol_js_1.RUN_EVENT_SCHEMA_VERSION ||
            !text(record['runId']) ||
            (this.runId !== undefined && record['runId'] !== this.runId) ||
            record['sequence'] !== this.eventCount ||
            !(0, provider_protocol_js_1.isRfc3339Timestamp)(record['timestamp']) ||
            !(0, provider_protocol_js_1.isPlainObject)(record['payload']))
            (0, provider_protocol_js_1.invalid)('invalid or out-of-order v3 event');
        const p = record['payload'];
        const approvalId = p['approvalId'];
        const type = record['type'];
        if (!validApprovalId(approvalId) ||
            (type !== 'run.summary' &&
                ('candidateCommit' in p ||
                    'candidateBranch' in p ||
                    'bundleDir' in p)) ||
            (this.approvalId !== undefined && approvalId !== this.approvalId) ||
            ('simulation' in p && p['simulation'] !== false) ||
            ('protocolVersion' in p && p['protocolVersion'] !== provider_protocol_js_1.PROTOCOL_V3) ||
            ('executor' in p && p['executor'] !== 'agx-claude-code') ||
            ('targetRepositoryHonored' in p && p['targetRepositoryHonored'] !== true)) {
            (0, provider_protocol_js_1.invalid)('inconsistent v3 approval, executor or protocol');
        }
        for (const field of START_FIELDS) {
            if (field in p && !(0, node_util_1.isDeepStrictEqual)(p[field], this.target[field]))
                (0, provider_protocol_js_1.invalid)('v3 event disagrees with rendered ' + field);
        }
        if (!this.approvalId) {
            if (type !== 'run.start' ||
                p['protocolVersion'] !== provider_protocol_js_1.PROTOCOL_V3 ||
                p['executor'] !== 'agx-claude-code' ||
                p['simulation'] !== false ||
                p['targetRepositoryHonored'] !== true ||
                !START_FIELDS.every((k) => k in p)) {
                (0, provider_protocol_js_1.invalid)('expected a complete v3 run.start');
            }
            this.runId = record['runId'];
            this.approvalId = approvalId;
        }
        else if (type === 'run.spend') {
            this.acceptSpend(p, approvalId);
        }
        else if (type === 'run.summary') {
            this.summary = this.readSummary(p, approvalId);
        }
        else
            (0, provider_protocol_js_1.invalid)('unexpected v3 event');
        this.eventCount++;
    }
    acceptSpend(p, approvalId) {
        const { attemptIndex, costUsd, turns, durationMs, exitClass } = p;
        if (attemptIndex !== this.spends.length + 1 ||
            attemptIndex > this.target.maxAttempts ||
            (costUsd !== null && !(0, provider_protocol_js_1.isFiniteNonNegativeNumber)(costUsd)) ||
            (turns !== null && !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(turns)) ||
            !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(durationMs) ||
            !text(exitClass) ||
            (this.spends.length && this.spends.at(-1)?.exitClass !== 'success')) {
            (0, provider_protocol_js_1.invalid)('invalid v3 per-attempt spend');
        }
        // The approved budget and remaining balance use six-decimal USD.
        const remaining = microDollars(this.target.caps.totalUsd - this.knownCost());
        const limit = Math.min(microDollars(this.target.caps.perActionUsd), remaining);
        if (exitClass === 'success' &&
            (costUsd === null ||
                (attemptIndex > 1 && remaining <= 0) ||
                costUsd > limit / 1e6)) {
            (0, provider_protocol_js_1.invalid)('unmetered or over-budget successful attempt');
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
    knownCost() {
        // The release reports the sum of metered costs to six decimal places.
        return (Math.round(this.spends.reduce((sum, s) => sum + (s.costUsd ?? 0), 0) * 1e6) / 1e6);
    }
    readSummary(p, approvalId) {
        const { outcome, attempts, totalCostUsd, candidateCommit, candidateBranch, bundleDir, } = p;
        if (p['targetRepositoryHonored'] !== true ||
            p['baseSha'] !== this.target.baseSha ||
            p['manifestHash'] !== this.target.manifestHash ||
            'bundlePath' in p ||
            (outcome !== 'verified' &&
                ('candidateCommit' in p || 'candidateBranch' in p))) {
            (0, provider_protocol_js_1.invalid)('inconsistent v3 summary identity');
        }
        const spend = {
            approvalId,
            spends: this.spends,
            totalCostUsd: this.spends.some((s) => s.costUsd === null)
                ? null
                : this.knownCost(),
        };
        // 0.5.0 also emits a minimal worker failure on an unexpected engine throw.
        if (outcome === 'worker-failed' &&
            p['reason'] === 'engine-error' &&
            (0, provider_protocol_js_1.isPlainObject)(p['evidence']) &&
            p['evidence']['stage'] === 'protocol' &&
            !('attempts' in p ||
                'attemptIndex' in p ||
                'totalCostUsd' in p ||
                'bundleDir' in p)) {
            return { outcome, ...spend, reason: 'engine-error' };
        }
        if (totalCostUsd !== this.knownCost() ||
            !Array.isArray(attempts) ||
            attempts.length > this.spends.length ||
            !attempts.every((a, i) => (0, provider_protocol_js_1.isPlainObject)(a) &&
                a['attemptIndex'] === i + 1 &&
                typeof a['accepted'] === 'boolean' &&
                (!a['accepted'] || i === attempts.length - 1) &&
                strings(a['reasons']) &&
                (0, provider_protocol_js_1.isNonNegativeSafeInteger)(a['candidatePatchBytes']) &&
                (0, provider_protocol_js_1.isNonNegativeSafeInteger)(a['outOfScopeChangesCount']) &&
                this.spends[i]?.exitClass === 'success'))
            (0, provider_protocol_js_1.invalid)('invalid v3 attempt evidence or cost');
        if (outcome === 'worker-failed') {
            const index = p['attemptIndex'];
            if ('bundleDir' in p ||
                !text(p['reason']) ||
                !(0, provider_protocol_js_1.isPlainObject)(p['evidence']) ||
                !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(index) ||
                index > this.target.maxAttempts ||
                index < this.spends.length ||
                index > attempts.length + 1)
                (0, provider_protocol_js_1.invalid)('invalid worker failure');
            return { outcome, ...spend, reason: p['reason'] };
        }
        const { outOfScopeChanges: paths, outOfScopeChangesCount: n, outOfScopeChangesTruncated: truncated, } = p;
        const last = attempts.at(-1);
        if (!(0, provider_protocol_js_1.isPlainObject)(last) ||
            attempts.length !== this.spends.length ||
            last['accepted'] !== (outcome === 'verified') ||
            bundleDir !== this.target.bundleDir ||
            !strings(paths) ||
            !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(n) ||
            last['outOfScopeChangesCount'] !== n ||
            paths.length !== Math.min(200, n) ||
            truncated !== (n > 200 ? true : undefined)) {
            (0, provider_protocol_js_1.invalid)('invalid v3 verification evidence or bundle');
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
            if (!strings(p['reasons']) ||
                (stop === 'max-attempts' &&
                    attempts.length !== this.target.maxAttempts) ||
                (stop === 'loop-detected' && attempts.length < 2) ||
                (stop !== 'loop-detected' &&
                    stop !== 'budget-exhausted' &&
                    stop !== 'max-attempts'))
                (0, provider_protocol_js_1.invalid)('invalid rejection');
            return { outcome, ...evidence, reason: stop };
        }
        if (outcome !== 'verified' ||
            !oid(candidateCommit) ||
            candidateCommit === this.target.baseSha ||
            candidateBranch !== 'refs/heads/goal-gen/candidate/' + approvalId ||
            'stopReason' in p ||
            'reason' in p)
            (0, provider_protocol_js_1.invalid)('invalid verified candidate');
        return { outcome, ...evidence, candidateCommit, candidateBranch };
    }
}
exports.TargetRunStreamValidator = TargetRunStreamValidator;
