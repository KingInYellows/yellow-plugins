"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.text = text;
exports.strings = strings;
exports.oid = oid;
exports.validateTargetManifest = validateTargetManifest;
/** Check the offline rendering and return the identities required on the wire. */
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
        !(0, node_util_1.isDeepStrictEqual)(m['allowedTools'], input.allowedTools) ||
        !(0, node_util_1.isDeepStrictEqual)(m['disallowedTools'], input.disallowedTools ?? []) ||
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
