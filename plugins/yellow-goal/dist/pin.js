"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PINNED_SPEND_EXIT_CLASSES = exports.PINNED_ENGINE_ASSET_SHA256 = exports.PINNED_ENGINE_ASSET_URL = exports.PINNED_ENGINE_ASSET_NAME = exports.PINNED_ENGINE_COMMIT = exports.PINNED_ENGINE_TAG = exports.PINNED_ENGINE_VERSION = void 0;
exports.hasSpendStatus = hasSpendStatus;
/**
 * Consumer pin for the yellow-goal engine. The blocking checks are the
 * runtime probes (`version --json` and `capabilities --json --protocol v2|v3`
 * must report this exact engine version and the selected protocol identity), not
 * the advisory registry pin linter. Bump only when a new engine tag has been
 * cut and verified: annotated tag, public GitHub Release asset, SHA-256, and
 * the blocking public-artifact compatibility job.
 *
 * `scripts/verify-goal-release.sh` and `tests/release-pin.test.ts` keep the
 * shell-side download/hash gate in agreement with these constants. This pin
 * is the already-published v0.5.0 asset (annotated tag peeled at
 * 3b8e85eac6276e71cad9c61b111d8d589975dc1b). It is not a newer main commit.
 */
exports.PINNED_ENGINE_VERSION = '0.5.0';
exports.PINNED_ENGINE_TAG = 'v0.5.0';
exports.PINNED_ENGINE_COMMIT = '3b8e85eac6276e71cad9c61b111d8d589975dc1b';
exports.PINNED_ENGINE_ASSET_NAME = 'goal-gen-0.5.0.tgz';
exports.PINNED_ENGINE_ASSET_URL = 'https://github.com/KingInYellows/yellow-goal/releases/download/v0.5.0/goal-gen-0.5.0.tgz';
exports.PINNED_ENGINE_ASSET_SHA256 = 'fff0f99d1b849782ec67239377d7d5156a6dd6c05fdc9c777f6be16bef5e53ee';
// Only an exact failure label exempts an attempt from the spend cap.
// tests/release-spend-labels.mjs compares this list with the public asset.
exports.PINNED_SPEND_EXIT_CLASSES = Object.freeze([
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
    return typeof value === 'string' && exports.PINNED_SPEND_EXIT_CLASSES.includes(value);
}
