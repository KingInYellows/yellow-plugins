"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TargetRunStreamValidator = void 0;
exports.validApprovalId = validApprovalId;
exports.validateTargetManifest = validateTargetManifest;
/** Observable Protocol v3 evidence. Approval verification remains in goal-gen. */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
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
function validCaps(caps, input) {
    return ((0, provider_protocol_js_1.isPlainObject)(caps) &&
        (0, provider_protocol_js_1.isFiniteNonNegativeNumber)(caps['perActionUsd']) &&
        (0, provider_protocol_js_1.isFiniteNonNegativeNumber)(caps['totalUsd']) &&
        caps['perActionUsd'] > 0 &&
        caps['totalUsd'] >= caps['perActionUsd'] &&
        caps['perActionUsd'] === Number(input.perActionUsd) &&
        caps['totalUsd'] === Number(input.totalUsd));
}
// Manifest path lists are sets. Required checks, by contrast, run in order.
function pathSet(paths) {
    return new Set(paths.map((path) => node_path_1.posix.normalize(path.trim()).replace(/\/$/, '')));
}
function matchesCheck(actual, raw) {
    let requested;
    try {
        requested = JSON.parse(raw);
    }
    catch {
        return false;
    }
    if (!(0, provider_protocol_js_1.isPlainObject)(requested) ||
        !text(requested['id']) ||
        !text(requested['cwd']) ||
        !text(requested['command']))
        return false;
    return (0, node_util_1.isDeepStrictEqual)(actual, {
        id: requested['id'].trim(),
        command: requested['command'],
        cwd: node_path_1.posix.normalize(requested['cwd'].trim()).replace(/\/$/, ''),
    });
}
function matchesDestination(actual, requested) {
    // The leaf need not exist when the manifest is rendered.
    try {
        return (actual === (0, node_path_1.join)((0, node_fs_1.realpathSync)((0, node_path_1.dirname)(requested)), (0, node_path_1.basename)(requested)));
    }
    catch {
        return false;
    }
}
function validScope(m, input) {
    const checks = m['requiredChecks'];
    const paths = m['allowedPaths'];
    return (strings(paths) &&
        paths.length > 0 &&
        strings(m['roMounts']) &&
        (0, node_util_1.isDeepStrictEqual)(new Set(paths), pathSet(input.allowedPaths)) &&
        (0, node_util_1.isDeepStrictEqual)(new Set(m['roMounts']), pathSet(input.roMounts)) &&
        Array.isArray(checks) &&
        matchesChecks(checks, input.requiredChecks));
}
function matchesChecks(actual, requested) {
    return (actual.length > 0 &&
        actual.length === requested.length &&
        requested.every((raw, i) => matchesCheck(actual[i], raw)));
}
function matchesRequest(m, input) {
    return (m['schemaVersion'] === 'yellow-goal/target-bound-manifest/v1' &&
        m['engineVersion'] === pin_js_1.PINNED_ENGINE_VERSION &&
        m['protocolId'] === provider_protocol_js_1.PROTOCOL_V3 &&
        m['authMode'] === input.authMode &&
        m['milestonePrompt'] === input.prompt &&
        oid(m['baseSha']) &&
        m['baseSha'] === input.baseSha);
}
function validLimits(m, input) {
    const n = m['maxAttempts'];
    const turns = m['maxTurns'];
    return ((0, provider_protocol_js_1.isNonNegativeSafeInteger)(n) &&
        n === input.maxAttempts &&
        n >= 1 &&
        n <= 3 &&
        (0, provider_protocol_js_1.isNonNegativeSafeInteger)(turns) &&
        turns > 0 &&
        turns === Number(input.maxTurns));
}
function absolutePath(value) {
    return text(value) && (0, node_path_1.isAbsolute)(value);
}
/** Bind the event stream to the same offline rendering the operator sees. */
function validateTargetManifest(body, input) {
    const m = body['manifest'];
    const hash = body['manifestHash'];
    if (!(0, provider_protocol_js_1.isPlainObject)(m) ||
        !text(hash) ||
        !/^[a-f0-9]{64}$/.test(hash) ||
        !matchesRequest(m, input) ||
        !absolutePath(m['targetRepository']) ||
        !validLimits(m, input)) {
        (0, provider_protocol_js_1.invalid)('invalid target manifest identity');
    }
    return {
        manifestHash: hash,
        targetRepository: m['targetRepository'],
        baseSha: input.baseSha,
        maxAttempts: input.maxAttempts,
        ...readPolicy(m, input),
    };
}
function readPolicy(m, input) {
    const evidence = m['evidence'];
    const caps = m['caps'];
    if (!validScope(m, input) ||
        !(0, provider_protocol_js_1.isPlainObject)(evidence) ||
        !absolutePath(evidence['bundleDir']) ||
        !matchesDestination(evidence['bundleDir'], input.bundleDir) ||
        !matchesDestination(evidence['spendLedgerPath'], input.spendLedger) ||
        !validCaps(caps, input)) {
        (0, provider_protocol_js_1.invalid)('invalid target scope, checks, evidence or spend caps');
    }
    return {
        roMounts: m.roMounts,
        bundleDir: evidence['bundleDir'],
        caps: { perActionUsd: caps.perActionUsd, totalUsd: caps.totalUsd },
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
const RUN_IDENTITY = {
    simulation: false,
    protocolVersion: provider_protocol_js_1.PROTOCOL_V3,
    executor: 'agx-claude-code',
    targetRepositoryHonored: true,
};
function consistentPayload(p, type, target) {
    const match = (key, value) => !(key in p) || (0, node_util_1.isDeepStrictEqual)(p[key], value);
    return (Object.entries(RUN_IDENTITY).every(([key, value]) => match(key, value)) &&
        START_FIELDS.every((key) => match(key, target[key])) &&
        (type === 'run.summary' ||
            !['candidateCommit', 'candidateBranch', 'bundleDir'].some((key) => key in p)));
}
function validEnvelope(record, sequence) {
    return ((0, provider_protocol_js_1.isPlainObject)(record) &&
        record['schemaVersion'] === provider_protocol_js_1.RUN_EVENT_SCHEMA_VERSION &&
        text(record['runId']) &&
        record['sequence'] === sequence &&
        (0, provider_protocol_js_1.isRfc3339Timestamp)(record['timestamp']) &&
        (0, provider_protocol_js_1.isPlainObject)(record['payload']));
}
function validMeasurements(cost, turns, duration) {
    return ((cost === null || (0, provider_protocol_js_1.isFiniteNonNegativeNumber)(cost)) &&
        (turns === null || (0, provider_protocol_js_1.isNonNegativeSafeInteger)(turns)) &&
        (0, provider_protocol_js_1.isNonNegativeSafeInteger)(duration));
}
function validAttempt(a, i, attempts) {
    return ((0, provider_protocol_js_1.isPlainObject)(a) &&
        a['attemptIndex'] === i + 1 &&
        typeof a['accepted'] === 'boolean' &&
        (!a['accepted'] || i === attempts.length - 1) &&
        strings(a['reasons']) &&
        (0, provider_protocol_js_1.isNonNegativeSafeInteger)(a['candidatePatchBytes']) &&
        (0, provider_protocol_js_1.isNonNegativeSafeInteger)(a['outOfScopeChangesCount']));
}
function checkSummaryIdentity(p, target) {
    if (p['targetRepositoryHonored'] !== true ||
        p['baseSha'] !== target.baseSha ||
        p['manifestHash'] !== target.manifestHash ||
        'bundlePath' in p ||
        (p['outcome'] !== 'verified' &&
            ('candidateCommit' in p || 'candidateBranch' in p))) {
        (0, provider_protocol_js_1.invalid)('inconsistent v3 summary identity');
    }
}
// The 0.5.0 protocol fallback has no accounting or terminal attempt evidence.
function isEngineError(p) {
    return (p['outcome'] === 'worker-failed' &&
        p['reason'] === 'engine-error' &&
        (0, provider_protocol_js_1.isPlainObject)(p['evidence']) &&
        p['evidence']['stage'] === 'protocol' &&
        !['attempts', 'attemptIndex', 'totalCostUsd', 'bundleDir'].some((key) => key in p));
}
function incompleteBundle(evidence, target) {
    if (!(0, provider_protocol_js_1.isPlainObject)(evidence) ||
        !('bundleComplete' in evidence || 'bundleDir' in evidence))
        return;
    const rolledBack = evidence['candidateRefRolledBack'];
    if (evidence['bundleComplete'] !== false ||
        evidence['bundleDir'] !== target.bundleDir ||
        (rolledBack !== undefined && typeof rolledBack !== 'boolean'))
        (0, provider_protocol_js_1.invalid)('invalid incomplete bundle evidence');
    return {
        bundleDir: target.bundleDir,
        bundleComplete: false,
        candidateRefRolledBack: rolledBack,
    };
}
function checkWorkerFailure(p, target, spent, attempts) {
    const index = p['attemptIndex'];
    if ('bundleDir' in p ||
        !text(p['reason']) ||
        !(0, provider_protocol_js_1.isPlainObject)(p['evidence']) ||
        !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(index) ||
        index > target.maxAttempts ||
        index < spent ||
        index > attempts + 1)
        (0, provider_protocol_js_1.invalid)('invalid worker failure');
    return p['reason'];
}
function checkRejection(p, target, attempts, cost) {
    const stop = p['stopReason'];
    if (stop === 'max-attempts' && attempts === target.maxAttempts)
        return stop;
    if (stop === 'loop-detected' && attempts >= 2)
        return stop;
    // Only a pending next attempt can stop for lack of remaining budget.
    if (stop === 'budget-exhausted' &&
        attempts < target.maxAttempts &&
        microDollars(target.caps.totalUsd - cost) <= 0)
        return stop;
    (0, provider_protocol_js_1.invalid)('invalid rejection');
}
function readCandidate(p, target, approvalId) {
    const { candidateCommit, candidateBranch } = p;
    if (p['outcome'] !== 'verified' ||
        !oid(candidateCommit) ||
        candidateCommit === target.baseSha ||
        candidateBranch !== 'refs/heads/goal-gen/candidate/' + approvalId ||
        'stopReason' in p ||
        'reason' in p)
        (0, provider_protocol_js_1.invalid)('invalid verified candidate');
    return { candidateCommit, candidateBranch };
}
// R17 strips out-of-scope changes from the patch but retains their evidence,
// including on a verified attempt. The wire list is capped at 200 entries.
function readScopeEvidence(p, last) {
    const { outOfScopeChanges: paths, outOfScopeChangesCount: n, outOfScopeChangesTruncated: truncated, } = p;
    if (!strings(paths) ||
        !(0, provider_protocol_js_1.isNonNegativeSafeInteger)(n) ||
        last['outOfScopeChangesCount'] !== n ||
        paths.length !== Math.min(200, n) ||
        truncated !== (n > 200 ? true : undefined))
        (0, provider_protocol_js_1.invalid)('invalid v3 scope evidence');
    return {
        outOfScopeChanges: paths,
        outOfScopeChangesCount: n,
        ...(truncated ? { outOfScopeChangesTruncated: true } : {}),
    };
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
            !validEnvelope(record, this.eventCount) ||
            (this.runId !== undefined && record.runId !== this.runId))
            (0, provider_protocol_js_1.invalid)('invalid or out-of-order v3 event');
        this.acceptEvent(record['type'], record.runId, record.payload);
        this.eventCount++;
    }
    acceptEvent(type, runId, p) {
        const approvalId = p['approvalId'];
        if (!validApprovalId(approvalId) ||
            (this.approvalId !== undefined && approvalId !== this.approvalId) ||
            !consistentPayload(p, type, this.target)) {
            (0, provider_protocol_js_1.invalid)('inconsistent v3 approval, executor or protocol');
        }
        this.acceptPayload(type, runId, p, approvalId);
    }
    acceptPayload(type, runId, p, approvalId) {
        if (!this.approvalId) {
            const required = [...Object.keys(RUN_IDENTITY), ...START_FIELDS];
            if (type !== 'run.start' || !required.every((key) => key in p))
                (0, provider_protocol_js_1.invalid)('expected a complete v3 run.start');
            this.runId = runId;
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
    }
    acceptSpend(p, approvalId) {
        const { attemptIndex, costUsd, turns, durationMs, exitClass } = p;
        const previous = this.spends.at(-1);
        if (attemptIndex !== this.spends.length + 1 ||
            attemptIndex > this.target.maxAttempts ||
            !validMeasurements(costUsd, turns, durationMs) ||
            !text(exitClass) ||
            (previous && previous.exitClass !== 'success'))
            (0, provider_protocol_js_1.invalid)('invalid v3 per-attempt spend');
        const spend = {
            approvalId,
            attemptIndex,
            costUsd,
            turns,
            durationMs,
            exitClass,
        };
        if (exitClass === 'success')
            this.checkBudget(spend);
        this.spends.push(spend);
    }
    checkBudget({ attemptIndex, costUsd }) {
        // The approved budget and remaining balance use six-decimal USD.
        const remaining = microDollars(this.target.caps.totalUsd - this.knownCost());
        const limit = Math.min(microDollars(this.target.caps.perActionUsd), remaining);
        if (costUsd === null ||
            (attemptIndex > 1 && remaining <= 0) ||
            costUsd > limit / 1e6) {
            (0, provider_protocol_js_1.invalid)('unmetered or over-budget successful attempt');
        }
    }
    knownCost() {
        // The release reports the sum of metered costs to six decimal places.
        return (Math.round(this.spends.reduce((sum, s) => sum + (s.costUsd ?? 0), 0) * 1e6) / 1e6);
    }
    readSummary(p, approvalId) {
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
            const reason = checkWorkerFailure(p, this.target, this.spends.length, attempts.length);
            return {
                ...evidence,
                outcome: 'worker-failed',
                reason,
                incompleteBundle: incompleteBundle(p['evidence'], this.target),
            };
        }
        return { ...evidence, ...this.readVerification(p, attempts, approvalId) };
    }
    checkedAttempts(p) {
        const attempts = p['attempts'];
        if (p['totalCostUsd'] !== this.knownCost() ||
            !Array.isArray(attempts) ||
            attempts.length > this.spends.length ||
            !attempts.every(validAttempt) ||
            !attempts.every((_, i) => this.spends[i]?.exitClass === 'success'))
            (0, provider_protocol_js_1.invalid)('invalid v3 attempt evidence or cost');
        return attempts;
    }
    readVerification(p, attempts, approvalId) {
        const last = attempts.at(-1);
        const outcome = p['outcome'];
        if (!(0, provider_protocol_js_1.isPlainObject)(last) ||
            attempts.length !== this.spends.length ||
            last['accepted'] !== (outcome === 'verified') ||
            p['bundleDir'] !== this.target.bundleDir)
            (0, provider_protocol_js_1.invalid)('invalid v3 verification evidence or bundle');
        const evidence = {
            bundleDir: this.target.bundleDir,
            ...readScopeEvidence(p, last),
        };
        if (outcome === 'verification-rejected') {
            if (!strings(p['reasons']))
                (0, provider_protocol_js_1.invalid)('invalid rejection reasons');
            return {
                outcome,
                ...evidence,
                reason: checkRejection(p, this.target, attempts.length, this.knownCost()),
            };
        }
        return {
            outcome: 'verified',
            ...evidence,
            ...readCandidate(p, this.target, approvalId),
        };
    }
}
exports.TargetRunStreamValidator = TargetRunStreamValidator;
