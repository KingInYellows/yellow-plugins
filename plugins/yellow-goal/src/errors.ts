export type GoalErrorCode =
  | 'GOAL_ENGINE_MISSING'
  | 'GOAL_ENGINE_UNRUNNABLE'
  | 'GOAL_ENGINE_VERSION_MISMATCH'
  | 'GOAL_ENGINE_UNPARSEABLE'
  | 'GOAL_ENGINE_USAGE_ERROR'
  | 'GOAL_ENGINE_FAILED'
  | 'GOAL_INVALID_INPUT'
  | 'GOAL_PROTOCOL_INCOMPATIBLE'
  | 'GOAL_PROTOCOL_INVALID'
  | 'GOAL_PROTOCOL_TRANSPORT'
  | 'GOAL_RUN_FAILED'
  | 'GOAL_RUN_BUDGET_EXHAUSTED'
  | 'GOAL_RUN_GATE_REQUIRED'
  | 'GOAL_RUN_ENGINE_TIMEOUT'
  | 'GOAL_RUN_CANCELLED'
  | 'GOAL_RUN_DEADLINE_EXCEEDED';

/** Local (consumer-side) cancellation cause, distinct from the engine's own
 *  run.summary.terminationReason vocabulary. */
export type GoalErrorLocalCause = 'caller-cancelled' | 'deadline';

export interface GoalError {
  readonly code: GoalErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly recoveryAction: string;
  readonly engineVersion?: string;
  readonly pinnedVersion?: string;
  readonly runId?: string;
  readonly eventCount?: number;
  readonly terminalStatus?: string;
  readonly terminationReason?: string;
  readonly gateKind?: string;
  readonly localCause?: GoalErrorLocalCause;
  /** What the engine's last stderr line reports; see {@link describeEngineStderr}. */
  readonly engineStderr?: string;
}

interface CodeDefaults {
  readonly retryable: boolean;
  readonly recoveryAction: string;
}

/** Out-of-range run metadata is omitted. A truncated string can expose a
 *  credential fragment that cannot be recognized at the CLI boundary. */
export interface GoalErrorExtras extends ErrorOptions {
  readonly engineVersion?: string;
  readonly pinnedVersion?: string;
  readonly runId?: string;
  readonly eventCount?: number;
  readonly terminalStatus?: string;
  readonly terminationReason?: string;
  readonly gateKind?: string;
  readonly localCause?: GoalErrorLocalCause;
  /** What the engine's last stderr line reports; see {@link describeEngineStderr}. */
  readonly engineStderr?: string;
}

const MAX_DIAGNOSTIC_STRING = 200;

/** Bounds the redaction work on untrusted text, in characters. */
const MAX_REDACT_LENGTH = 16_384;
const REDACTED = '[REDACTED]';
const TOO_LONG = '[withheld: too long to redact]';
/** Shorter values, such as a flag set to `1`, are not credentials. */
const MIN_SECRET_LENGTH = 8;

/** Credential shapes, after yellow-core's `compound-staging.sh`. */
const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN[A-Z ]*PRIVATE KEY.*?(?:-----END[A-Z ]*PRIVATE KEY[A-Z ]*-----|$)/g,
  // The start of this block was discarded.
  /^.*-----END[A-Z ]*PRIVATE KEY[A-Z ]*-----/g,
  /(?:\bsk-|sk-ant-)[A-Za-z0-9_-]{16,}/g,
  /(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{16,}/g,
  /(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}/g,
  /(?:[sr]k_(?:live|test)_|npm_|hf_|sgp_|dckr_pat_|pypi-|glpat-|tvly-|pplx-|AIza)[\w-]{20,}/g,
  /xox[a-z]-[A-Za-z0-9-]{10,}/g,
  /eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g,
  /(?<=\bauthorization["'\\]{0,4} ?[:=] ?["'\\]{0,4})(?:\w+ )?[^\s"'\\]{4,}/gi,
  /(?<=\bBearer ["'\\]{0,4})[\w.~+/=-]{8,}/gi,
  /(?<=\b[Bb]asic )(?=[\w+/]*[A-Z\d=])[\w+/=]{8,}/g,
  /(?<=\b[a-z][a-z0-9+.-]*:\/\/)(?:[^\s/:@]*:\S+|[^\s/@]{8,})(?=@)/gi,
  // `name=value`, `"name": "value"` and `--name value`. A quoted value runs to
  // its closing quote, so it may hold spaces.
  /(?<=(?:key|token|secret|pass|passw(?:or)?d|passphrase|pwd|auth|credentials?|cookie|sig|signature)(?:_\w{1,20})?(?:["'\\]{0,4} ?[:=]>? ?))(?:\\{0,3}"[^"]{4,}|\\{0,3}'[^']{4,}|\S{4,})/gi,
  /(?<=--[a-z-]{0,20}(?:key|token|secret|password|auth) )\S{4,}/gi,
];

const UNICODE_ESCAPE = /\\{1,4}u([0-9a-fA-F]{4})/g;
// eslint-disable-next-line no-control-regex
const ANSI_CODE = /(?:\x1b|\\x1b)\[[0-9;?]*[A-Za-z]/g;
const WHITESPACE = /(?:\\{1,4}[nrtbf]|[\s\p{Cc}\p{Cf}])+/gu;

/**
 * Turns whitespace, control and formatting characters into one space, also
 * where they are escaped, so an escape cannot hide the start of a token.
 */
function toOneLine(text: string): string {
  return text
    .replace(UNICODE_ESCAPE, (_escape, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(ANSI_CODE, ' ')
    .replace(WHITESPACE, ' ');
}

/** The values of the credential variables in `env`, longest first. */
function secretValues(env: NodeJS.ProcessEnv): string[] {
  return Object.entries(env)
    .filter(([name]) => /key|token|secret|pass|auth|credential/i.test(name))
    .map(([, value]) => toOneLine(value ?? '').trim())
    .filter((value) => value.length >= MIN_SECRET_LENGTH)
    .sort((a, b) => b.length - a.length);
}

/**
 * One line of engine text without the credentials in `env` or known shapes, and
 * without the `---` that could close the fence a command shows it in. Text over
 * the limit is withheld: a cut could leave part of a credential that no pattern
 * matches any more.
 */
export function redactSecrets(
  text: string,
  env: NodeJS.ProcessEnv = {}
): string {
  let redacted = toOneLine(text);
  if (redacted.length > MAX_REDACT_LENGTH) return TOO_LONG;
  for (const value of secretValues(env))
    redacted = redacted.replaceAll(value, REDACTED);
  for (const pattern of SECRET_PATTERNS)
    redacted = redacted.replace(pattern, REDACTED);
  // Last, because the private key patterns need their dashes.
  return redacted.replace(/-{3,}/g, '--');
}

/** How much of the end of the engine's stderr {@link describeEngineStderr} reads. */
export const STDERR_TAIL_BYTES = 16_384;
const STDERR_WITHHELD = '[withheld: not a known engine error]';

// Only these errors establish a refusal when the pinned run command exits
// with status 1 and empty stdout. A terminal error needs an event stream.
const RUN_REFUSALS: ReadonlyMap<string, string> = new Map([
  ['RUN_CANCELLED', 'the run was cancelled'],
  ['VALIDATION_FAILED', 'the engine rejected the request'],
  ['MANIFEST_INVALID', 'the run manifest is invalid'],
  ['APPROVAL_MISSING', 'the approval file is missing'],
  ['APPROVAL_INVALID', 'the approval file is invalid'],
  ['APPROVAL_ENGINE_MISMATCH', 'the approval is for another engine version'],
  ['APPROVAL_HASH_MISMATCH', 'the approval is for another manifest'],
  ['APPROVAL_EXPIRED', 'the approval has expired'],
  ['APPROVAL_CONSUMED', 'the approval was already used'],
  ['APPROVAL_STATE_UNAVAILABLE', 'the approval state is unavailable'],
  ['AUTH_MODE_MISMATCH', 'the auth mode does not match the approval'],
  ['TOOLS_UNCONFINED', 'the allowed tools cannot be confined'],
  ['EVIDENCE_DESTINATION_REFUSED', 'the evidence destination was refused'],
  ['SANDBOX_UNAVAILABLE', 'the sandbox is unavailable'],
  ['BASE_SHA_UNKNOWN', 'the base commit is unknown'],
  ['RO_MOUNT_INVALID', 'a read-only mount is invalid'],
  ['CANDIDATE_REF_EXISTS', 'the candidate branch already exists'],
]);

// Expose the same immutable set to the validator and release comparison.
export const RUN_REFUSAL_CODES = Object.freeze([...RUN_REFUSALS.keys()]);

/** What the approved-run error codes of the pinned engine mean, in our words. */
const ENGINE_ERRORS: ReadonlyMap<unknown, string> = new Map([
  ...RUN_REFUSALS,
  ['RUN_WORKER_FAILED', 'the worker run failed'],
  ['RUN_VERIFICATION_REJECTED', 'verification rejected the candidate'],
  ['RUN_STDOUT_TRANSPORT_FAILED', 'the engine could not write its events'],
  ['EVIDENCE_WRITE_FAILED', 'the evidence could not be written'],
  ['USAGE_ERROR', 'the engine rejected its arguments'],
  ['UNEXPECTED_ERROR', 'the engine hit an unexpected error'],
]);

/** The code of `{"error":{"code"}}`, how the engine reports a failure. */
function engineErrorCode(line: string): unknown {
  try {
    const record = JSON.parse(line) as { error?: { code?: unknown } } | null;
    return record?.error?.code;
  } catch {
    return undefined;
  }
}

/**
 * Names the engine error on the last line of stderr, or undefined when stderr
 * holds no text. It never returns text from the child: the engine and its
 * tools can read credentials that no pattern would recognize.
 */
export function describeEngineStderr(
  stderr: Buffer | undefined
): string | undefined {
  const text = stderr?.subarray(-STDERR_TAIL_BYTES).toString('utf8').trim();
  if (!text) return undefined;
  const code = engineErrorCode(text.slice(text.lastIndexOf('\n') + 1));
  const meaning = ENGINE_ERRORS.get(code);
  return meaning === undefined
    ? STDERR_WITHHELD
    : `${String(code)}: ${meaning}`;
}

function capDiagnostic(value: string | undefined): string | undefined {
  return value !== undefined && value.length <= MAX_DIAGNOSTIC_STRING
    ? value
    : undefined;
}

function normalizeEventCount(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

const CODE_TABLE: Record<GoalErrorCode, CodeDefaults> = {
  GOAL_ENGINE_MISSING: {
    retryable: false,
    recoveryAction:
      'Install the pinned goal-gen tarball and put `goal-gen` on PATH, then rerun /goal:setup.',
  },
  GOAL_ENGINE_UNRUNNABLE: {
    retryable: false,
    recoveryAction:
      'goal-gen is on PATH but could not be executed. Check permissions and rerun /goal:setup.',
  },
  GOAL_ENGINE_VERSION_MISMATCH: {
    retryable: false,
    recoveryAction:
      'Install the pinned engine version (see plugins/yellow-goal/src/pin.ts) and rerun /goal:setup.',
  },
  GOAL_ENGINE_UNPARSEABLE: {
    retryable: false,
    recoveryAction:
      'goal-gen did not emit the process-contract JSON. Confirm the binary is a real goal-gen, not a wrapper.',
  },
  GOAL_ENGINE_USAGE_ERROR: {
    retryable: false,
    recoveryAction: 'Fix the reported CLI invocation and retry.',
  },
  GOAL_ENGINE_FAILED: {
    retryable: false,
    recoveryAction:
      'Inspect the engine error payload and retry after fixing the request.',
  },
  GOAL_INVALID_INPUT: {
    retryable: false,
    recoveryAction: 'Fix the reported CLI invocation and retry.',
  },
  GOAL_PROTOCOL_INCOMPATIBLE: {
    retryable: false,
    recoveryAction:
      'Update the pinned engine (or its declared protocol/capabilities) so identities, required capabilities, and limits agree, then retry.',
  },
  GOAL_PROTOCOL_INVALID: {
    retryable: false,
    recoveryAction:
      'The engine violated the provider protocol contract; report the malformed output instead of retrying unmodified.',
  },
  GOAL_PROTOCOL_TRANSPORT: {
    retryable: true,
    recoveryAction:
      'The stdout/stderr transport failed or was truncated; retry the run.',
  },
  GOAL_RUN_FAILED: {
    retryable: false,
    recoveryAction:
      'Inspect the run summary reason and retry after fixing the request.',
  },
  GOAL_RUN_BUDGET_EXHAUSTED: {
    retryable: false,
    recoveryAction:
      'Increase the configured budget or reduce run scope, then retry.',
  },
  GOAL_RUN_GATE_REQUIRED: {
    retryable: false,
    recoveryAction:
      'Supply the required consent (e.g. --yes) before retrying the run.',
  },
  GOAL_RUN_ENGINE_TIMEOUT: {
    retryable: false,
    recoveryAction:
      'Increase --timeout-ms or investigate why the run did not finish in time.',
  },
  GOAL_RUN_CANCELLED: {
    retryable: false,
    recoveryAction:
      'The run was cancelled by a signal; retry only if the cancellation was unintended.',
  },
  GOAL_RUN_DEADLINE_EXCEEDED: {
    retryable: true,
    recoveryAction:
      'The caller deadline elapsed before the run finished; retry with a longer deadline.',
  },
};

/** Replaces the per-code advice once an approved run has been started: a
 *  retry would need a new approval and could spend twice. */
const APPROVED_RUN_RECOVERY_ACTION =
  'Do not retry with this approval: it may be used and money spent. Check the spend ledger and bundle, and report any protocol error, before a run with a new approval.';

export class GoalEngineError extends Error {
  readonly code: GoalErrorCode;
  readonly retryable: boolean;
  readonly recoveryAction: string;
  readonly engineVersion: string | undefined;
  readonly pinnedVersion: string | undefined;
  readonly runId: string | undefined;
  readonly eventCount: number | undefined;
  readonly terminalStatus: string | undefined;
  readonly terminationReason: string | undefined;
  readonly gateKind: string | undefined;
  readonly localCause: GoalErrorLocalCause | undefined;
  readonly engineStderr: string | undefined;

  constructor(
    code: GoalErrorCode,
    message: string,
    extras: GoalErrorExtras = {},
    defaults: CodeDefaults = CODE_TABLE[code]
  ) {
    // Native Error.cause stays non-enumerable and out of the CLI response.
    super(message, extras);
    this.name = 'GoalEngineError';
    this.code = code;
    this.retryable = defaults.retryable;
    this.recoveryAction = defaults.recoveryAction;
    this.engineVersion = extras.engineVersion;
    this.pinnedVersion = extras.pinnedVersion;
    this.runId = capDiagnostic(extras.runId);
    this.eventCount = normalizeEventCount(extras.eventCount);
    this.terminalStatus = capDiagnostic(extras.terminalStatus);
    this.terminationReason = capDiagnostic(extras.terminationReason);
    this.gateKind = capDiagnostic(extras.gateKind);
    this.localCause = extras.localCause;
    this.engineStderr = extras.engineStderr;
  }

  /** Keep the original exception for local inspection only. */
  static unexpected(
    code: 'GOAL_ENGINE_FAILED' | 'GOAL_PROTOCOL_TRANSPORT',
    cause: unknown,
    env: NodeJS.ProcessEnv,
    prefix = ''
  ): GoalEngineError {
    const text = cause instanceof Error ? cause.message : cause;
    const message =
      typeof text === 'string'
        ? redactSecrets(text, env)
        : 'unexpected failure';
    return new GoalEngineError(code, prefix + message, { cause });
  }

  /** Retain the original thrown value across successive diagnostic wrappers. */
  static originalCause(error: unknown): unknown {
    return error instanceof GoalEngineError && 'cause' in error
      ? error.cause
      : error;
  }

  /** This error as reported once the approved run's process had started. */
  afterApprovedStart(engineStderr: string | undefined): GoalEngineError {
    // The engine rejects its arguments before it reads the approval.
    if (this.code === 'GOAL_ENGINE_USAGE_ERROR') return this;
    return new GoalEngineError(
      this.code,
      this.message,
      {
        ...this,
        cause: GoalEngineError.originalCause(this),
        engineStderr: this.engineStderr ?? engineStderr,
      },
      { retryable: false, recoveryAction: APPROVED_RUN_RECOVERY_ACTION }
    );
  }

  toJson(): GoalError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      recoveryAction: this.recoveryAction,
      ...(this.engineVersion !== undefined
        ? { engineVersion: this.engineVersion }
        : {}),
      ...(this.pinnedVersion !== undefined
        ? { pinnedVersion: this.pinnedVersion }
        : {}),
      ...(this.runId !== undefined ? { runId: this.runId } : {}),
      ...(this.eventCount !== undefined ? { eventCount: this.eventCount } : {}),
      ...(this.terminalStatus !== undefined
        ? { terminalStatus: this.terminalStatus }
        : {}),
      ...(this.terminationReason !== undefined
        ? { terminationReason: this.terminationReason }
        : {}),
      ...(this.gateKind !== undefined ? { gateKind: this.gateKind } : {}),
      ...(this.localCause !== undefined ? { localCause: this.localCause } : {}),
      ...(this.engineStderr !== undefined
        ? { engineStderr: this.engineStderr }
        : {}),
    };
  }
}

export function toGoalError(err: unknown): GoalError {
  if (err instanceof GoalEngineError) {
    return err.toJson();
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    code: 'GOAL_ENGINE_FAILED',
    message,
    retryable: false,
    recoveryAction: CODE_TABLE.GOAL_ENGINE_FAILED.recoveryAction,
  };
}
