/** Check the offline rendering and return the identities required on the wire. */
import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, posix } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { PINNED_ENGINE_VERSION } from './pin.js';
import {
  PROTOCOL_V3,
  invalid,
  isFiniteNonNegativeNumber as amount,
  isNonNegativeSafeInteger as count,
  isPlainObject as object,
} from './provider-protocol.js';

type Fields = Record<string, unknown>;

export function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(text);
}

export function oid(value: unknown): value is string {
  return text(value) && /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);
}

export interface Target {
  manifestHash: string;
  targetRepository: string;
  baseSha: string;
  maxAttempts: number;
  roMounts: string[];
  bundleDir: string;
  caps: { perActionUsd: number; totalUsd: number };
}

interface ExpectedTarget {
  baseSha: string;
  maxAttempts: number;
  maxTurns: string;
  allowedPaths: readonly string[];
  allowedTools: readonly string[];
  disallowedTools?: readonly string[];
  roMounts: readonly string[];
  requiredChecks: readonly string[];
  bundleDir: string;
  spendLedger: string;
  perActionUsd: string;
  totalUsd: string;
  authMode: string;
  prompt: string;
}

function validCaps(
  caps: unknown,
  input: ExpectedTarget
): caps is Target['caps'] {
  return (
    object(caps) &&
    amount(caps['perActionUsd']) &&
    amount(caps['totalUsd']) &&
    caps['perActionUsd'] > 0 &&
    caps['totalUsd'] >= caps['perActionUsd'] &&
    caps['perActionUsd'] === Number(input.perActionUsd) &&
    caps['totalUsd'] === Number(input.totalUsd)
  );
}

// Manifest path lists are sets. Required checks, by contrast, run in order.
function pathSet(paths: readonly string[]): Set<string> {
  return new Set(
    paths.map((path) => posix.normalize(path.trim()).replace(/\/$/, ''))
  );
}

function matchesCheck(actual: unknown, raw: string): boolean {
  let requested: unknown;
  try {
    requested = JSON.parse(raw);
  } catch {
    return false;
  }
  if (
    !object(requested) ||
    !text(requested['id']) ||
    !text(requested['cwd']) ||
    !text(requested['command'])
  )
    return false;
  return isDeepStrictEqual(actual, {
    id: requested['id'].trim(),
    command: requested['command'],
    cwd: posix.normalize(requested['cwd'].trim()).replace(/\/$/, ''),
  });
}

function matchesDestination(actual: unknown, requested: string): boolean {
  // The leaf need not exist when the manifest is rendered.
  try {
    return (
      actual === join(realpathSync(dirname(requested)), basename(requested))
    );
  } catch {
    return false;
  }
}

function validScope(
  m: Fields,
  input: ExpectedTarget
): m is Fields & { roMounts: string[] } {
  const checks = m['requiredChecks'];
  const paths = m['allowedPaths'];
  return (
    strings(paths) &&
    paths.length > 0 &&
    strings(m['roMounts']) &&
    isDeepStrictEqual(new Set(paths), pathSet(input.allowedPaths)) &&
    isDeepStrictEqual(new Set(m['roMounts']), pathSet(input.roMounts)) &&
    Array.isArray(checks) &&
    matchesChecks(checks, input.requiredChecks)
  );
}

function matchesChecks(
  actual: unknown[],
  requested: readonly string[]
): boolean {
  return (
    actual.length > 0 &&
    actual.length === requested.length &&
    requested.every((raw, i) => matchesCheck(actual[i], raw))
  );
}

function matchesRequest(m: Fields, input: ExpectedTarget): boolean {
  return (
    m['schemaVersion'] === 'yellow-goal/target-bound-manifest/v1' &&
    m['engineVersion'] === PINNED_ENGINE_VERSION &&
    m['protocolId'] === PROTOCOL_V3 &&
    m['authMode'] === input.authMode &&
    m['milestonePrompt'] === input.prompt &&
    oid(m['baseSha']) &&
    m['baseSha'] === input.baseSha
  );
}

function validLimits(m: Fields, input: ExpectedTarget): boolean {
  const n = m['maxAttempts'];
  const turns = m['maxTurns'];
  return (
    count(n) &&
    n === input.maxAttempts &&
    n >= 1 &&
    n <= 3 &&
    count(turns) &&
    turns > 0 &&
    turns === Number(input.maxTurns)
  );
}

function absolutePath(value: unknown): value is string {
  return text(value) && isAbsolute(value);
}

/** Bind the event stream to the same offline rendering the operator sees. */
export function validateTargetManifest(
  body: Fields,
  input: ExpectedTarget
): Target {
  const m = body['manifest'];
  const hash = body['manifestHash'];
  if (
    !object(m) ||
    !text(hash) ||
    !/^[a-f0-9]{64}$/.test(hash) ||
    !matchesRequest(m, input) ||
    !absolutePath(m['targetRepository']) ||
    !validLimits(m, input)
  ) {
    invalid('invalid target manifest identity');
  }
  return {
    manifestHash: hash,
    targetRepository: m['targetRepository'],
    baseSha: input.baseSha,
    maxAttempts: input.maxAttempts,
    ...readPolicy(m, input),
  };
}

function readPolicy(
  m: Fields,
  input: ExpectedTarget
): Pick<Target, 'roMounts' | 'bundleDir' | 'caps'> {
  const evidence = m['evidence'];
  const caps = m['caps'];
  if (
    !validScope(m, input) ||
    !isDeepStrictEqual(m['allowedTools'], input.allowedTools) ||
    !isDeepStrictEqual(m['disallowedTools'], input.disallowedTools ?? []) ||
    !object(evidence) ||
    !absolutePath(evidence['bundleDir']) ||
    !matchesDestination(evidence['bundleDir'], input.bundleDir) ||
    !matchesDestination(evidence['spendLedgerPath'], input.spendLedger) ||
    !validCaps(caps, input)
  ) {
    invalid('invalid target scope, checks, evidence or spend caps');
  }
  return {
    roMounts: m.roMounts,
    bundleDir: evidence['bundleDir'],
    caps: { perActionUsd: caps.perActionUsd, totalUsd: caps.totalUsd },
  };
}
