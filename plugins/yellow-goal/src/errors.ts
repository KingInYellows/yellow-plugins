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
  /** The untrusted error the engine ended its stderr with; see {@link stderrExcerpt}. */
  readonly engineStderr?: string;
}

interface CodeDefaults {
  readonly retryable: boolean;
  readonly recoveryAction: string;
}

/** Bounded diagnostics accepted by {@link GoalEngineError}. Strings are
 *  capped, not rejected; an out-of-range eventCount is dropped rather than
 *  thrown, since this is a diagnostics-only channel. */
export interface GoalErrorExtras {
  readonly engineVersion?: string;
  readonly pinnedVersion?: string;
  readonly runId?: string;
  readonly eventCount?: number;
  readonly terminalStatus?: string;
  readonly terminationReason?: string;
  readonly gateKind?: string;
  readonly localCause?: GoalErrorLocalCause;
  /** The untrusted error the engine ended its stderr with; see {@link stderrExcerpt}. */
  readonly engineStderr?: string;
}

const MAX_DIAGNOSTIC_STRING = 200;
const MAX_STDERR_EXCERPT = 1000;

/** Bounds the redaction work on untrusted text, in characters or bytes. */
export const MAX_REDACT_LENGTH = 16_384;
const STDERR_WITHHELD = '[withheld: not a structured engine error]';
const REDACTED = '[REDACTED]';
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
/** Any other long run that mixes letters and digits, so also ids and hashes. */
const LONG_MIXED_RUN =
  /(?<![\w+=-])(?=[\w+=-]*\d)(?=[\w+=-]*[A-Za-z])[\w+=-]{20,}/g;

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

/** One line of engine text without the credentials in `env` or known shapes. */
export function redactSecrets(
  text: string,
  env: NodeJS.ProcessEnv = {}
): string {
  let redacted = toOneLine(text);
  if (redacted.length > MAX_REDACT_LENGTH) {
    // Drop the last word too, since the cut may have split a credential.
    redacted = redacted.slice(0, MAX_REDACT_LENGTH);
    redacted = `${redacted.slice(0, redacted.lastIndexOf(' ') + 1)}...`;
  }
  for (const value of secretValues(env))
    redacted = redacted.replaceAll(value, REDACTED);
  for (const pattern of SECRET_PATTERNS)
    redacted = redacted.replace(pattern, REDACTED);
  return redacted;
}

/** Reads `{"error":{"code","message"}}`, how the engine reports a failure. */
function parseEngineError(
  line: string
): { code: string; message: string } | undefined {
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return undefined;
  }
  const { code, message } =
    (record as { error?: Record<string, unknown> } | null)?.error ?? {};
  if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(code))
    return undefined;
  return typeof message === 'string' ? { code, message } : undefined;
}

/**
 * The structured error on the last line of the engine's stderr, as one line,
 * or undefined when stderr holds no text. Any other text is withheld: it can
 * come from any tool the engine ran, and patterns cannot recognize every
 * secret in it. The message is redacted before it is shortened, so a cut can
 * never hide the start that identifies a credential. Dash runs are shortened
 * so it cannot close the fence it is shown in.
 */
export function stderrExcerpt(
  stderr: Buffer | undefined,
  env: NodeJS.ProcessEnv = {}
): string | undefined {
  const text = stderr?.subarray(-MAX_REDACT_LENGTH).toString('utf8').trim();
  if (!text) return undefined;
  const error = parseEngineError(text.slice(text.lastIndexOf('\n') + 1));
  if (!error) return STDERR_WITHHELD;
  // Separately, so that a code such as `NO_TOKEN` cannot label the message.
  const [code, message] = [error.code, error.message].map((part) =>
    redactSecrets(part, env)
      .replace(LONG_MIXED_RUN, REDACTED)
      .replace(/-{3,}/g, '--')
      .trim()
  );
  return `${code}: ${message}`.slice(0, MAX_STDERR_EXCERPT);
}

function capDiagnostic(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value.length > MAX_DIAGNOSTIC_STRING
    ? value.slice(0, MAX_DIAGNOSTIC_STRING)
    : value;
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

/** Codes that prove the engine never got as far as reading the approval. */
const RUN_NEVER_STARTED: readonly GoalErrorCode[] = [
  'GOAL_ENGINE_MISSING',
  'GOAL_ENGINE_UNRUNNABLE',
  'GOAL_ENGINE_USAGE_ERROR',
];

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
    super(message);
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

  /** This error as reported once the approved run had been started. */
  afterApprovedStart(engineStderr: string | undefined): GoalEngineError {
    if (RUN_NEVER_STARTED.includes(this.code)) return this;
    return new GoalEngineError(
      this.code,
      this.message,
      { ...this, engineStderr: this.engineStderr ?? engineStderr },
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
