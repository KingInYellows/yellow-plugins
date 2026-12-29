/**
 * Pure Provider Protocol validators. Stub streams are the v1 run-event
 * contract with the v2 protocol id (PP-01..PP-11 plus R23). Real-run streams
 * use v2 for scratch runs and target-protocol.ts for v3. These guards check
 * observable JSON and bytes using local diagnostics and the consumer pin.
 * Keep them free of I/O, child processes and imports from the engine.
 */
import { GoalEngineError, RUN_REFUSAL_CODES, redactSecrets } from './errors.js';
import { hasSpendStatus } from './pin.js';

export const PROTOCOL_V1 = 'yellow-goal/provider-protocol/v1' as const;
export const PROTOCOL_V3 = 'yellow-goal/provider-protocol/v3' as const;
/** Stub and scratch runs stay on v2. */
export const PROTOCOL_VERSION = 'yellow-goal/provider-protocol/v2' as const;
export const SUPPORTED_PROTOCOLS = [PROTOCOL_V1, PROTOCOL_VERSION] as const;
export const REAL_RUN_EXECUTOR_CAPABILITY =
  'run.executor.agx-claude-code' as const;
/** Advertised by neither v1 nor v2. v2 must not grow this legacy id. */
const FORBIDDEN_CAPABILITIES = ['run.executor.claude-code'] as const;
export const CAPABILITIES_SCHEMA_VERSION =
  'yellow-goal/provider-capabilities/v1' as const;
export const REQUEST_SCHEMA_VERSION = 'yellow-goal/request/v1' as const;
export const RUN_EVENT_SCHEMA_VERSION = 'yellow-goal/run-event/v1' as const;

export const REQUIRED_OPERATIONS = [
  'capabilities',
  'request.create',
  'request.validate',
  'run',
  'version',
] as const;

export const REQUIRED_CAPABILITIES = [
  'run.cancel.os-signal',
  'run.executor.stub',
  'run.gate.noninteractive',
  'run.stdout.jsonl',
  'run.timeout',
] as const;

/** The consumer allowlist of publicly usable stub scenarios. */
export const STUB_SCENARIOS = [
  'success',
  'failed',
  'budget-exhausted',
  'await-cancel',
] as const;
export type StubScenario = (typeof STUB_SCENARIOS)[number];

export const CONSUMER_LIMITS = Object.freeze({
  maxEventBytes: 1_048_576,
  maxStdoutBytes: 4_194_304,
  maxStderrBytes: 65_536,
  bootstrapMaxStdoutBytes: 65_536,
  bootstrapMaxStderrBytes: 65_536,
});

/**
 * Ceiling for the peer's declared writer-finalization budget (the engine
 * declares 5_000). The consumer owns its own SIGTERM/SIGKILL deadline, so this
 * declared value is advisory; the ceiling only rejects absurd declarations.
 */
const MAX_WRITER_FINALIZATION_TIMEOUT_MS = 60_000;

/** Engine stderr code for stdout transport loss (PP-06/PP-09); it takes
 *  precedence over any summary status or cancellation cause. */
const ENGINE_STDOUT_TRANSPORT_CODE = 'RUN_STDOUT_TRANSPORT_FAILED';

// ---------------------------------------------------------------------------
// Small shared predicates
// ---------------------------------------------------------------------------

export function invalid(message: string): never {
  throw new GoalEngineError('GOAL_PROTOCOL_INVALID', message);
}

export function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

const RFC3339_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function validCalendarDate(year: number, month: number, day: number): boolean {
  return (
    month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
  );
}

function validHourMinute(hour: number, minute: number): boolean {
  return hour <= 23 && minute <= 59;
}

/** Strict RFC 3339 date-time check on the literal calendar fields. Date.parse
 *  is deliberately not used: it normalizes impossible dates (Feb 30 -> Mar 2)
 *  instead of rejecting them. Leap second 60 is accepted per RFC 3339. */
export function isRfc3339Timestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = RFC3339_RE.exec(value);
  if (match === null) return false;
  return (
    validCalendarDate(Number(match[1]), Number(match[2]), Number(match[3])) &&
    validHourMinute(Number(match[4]), Number(match[5])) &&
    Number(match[6]) <= 60 &&
    (match[7] === undefined ||
      validHourMinute(Number(match[8]), Number(match[9])))
  );
}

function isUniqueNonEmptyStringArray(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  if (!value.every((item) => typeof item === 'string' && item.length > 0)) {
    return false;
  }
  return new Set(value).size === value.length;
}

function containsAll(
  haystack: readonly string[],
  required: readonly string[]
): boolean {
  const set = new Set(haystack);
  return required.every((item) => set.has(item));
}

/** Diagnostics-only helper: bounds a string for inclusion in an error
 *  message or extras. Returns undefined for non-string input. */
export function boundedString(value: unknown, max = 200): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

// ---------------------------------------------------------------------------
// parseSingleJsonObject
// ---------------------------------------------------------------------------

function decodeStrictUtf8(bytes: Buffer, label: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    invalid(`${label} is not strict UTF-8`);
  }
}

/**
 * Parse a byte buffer expected to contain exactly one LF-terminated (one
 * optional CR before the LF) UTF-8 JSON object, and nothing else.
 *
 * - Empty input, malformed UTF-8/JSON, more than one record, or a
 *   non-object JSON value -> GOAL_PROTOCOL_INVALID.
 * - A trailing fragment that never reached its terminating LF ->
 *   GOAL_PROTOCOL_TRANSPORT.
 * - Bytes exceeding the optional `maxBytes` bound -> GOAL_PROTOCOL_TRANSPORT.
 */
export function parseSingleJsonObject(
  bytes: Buffer,
  label: string,
  maxBytes?: number
): Record<string, unknown> {
  if (maxBytes !== undefined && bytes.length > maxBytes) {
    throw new GoalEngineError(
      'GOAL_PROTOCOL_TRANSPORT',
      `${label} exceeded the ${maxBytes}-byte bound`
    );
  }
  if (bytes.length === 0) {
    invalid(`${label} was empty`);
  }
  const lastByte = bytes.readUInt8(bytes.length - 1);
  if (lastByte !== 0x0a) {
    throw new GoalEngineError(
      'GOAL_PROTOCOL_TRANSPORT',
      `${label} has an unterminated trailing fragment`
    );
  }
  let end = bytes.length - 1;
  if (end > 0 && bytes.readUInt8(end - 1) === 0x0d) end -= 1;
  const text = decodeStrictUtf8(bytes.subarray(0, end), label);
  if (text.length === 0) {
    invalid(`${label} record was empty`);
  }
  if (text.includes('\n') || text.includes('\r')) {
    invalid(`${label} must contain exactly one record`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    invalid(`${label} was not valid JSON`);
  }
  if (!isPlainObject(parsed)) {
    invalid(`${label} was not a JSON object`);
  }
  return parsed;
}

// ---------------------------------------------------------------------------
// validateVersionProbe
// ---------------------------------------------------------------------------

export function validateVersionProbe(
  value: unknown,
  pinnedVersion: string
): string {
  if (!isPlainObject(value)) invalid('version probe must be a JSON object');
  const engineVersion = value['engineVersion'];
  if (!isNonEmptyString(engineVersion)) {
    invalid('version probe engineVersion must be a nonempty string');
  }
  if (engineVersion !== pinnedVersion) {
    throw new GoalEngineError(
      'GOAL_ENGINE_VERSION_MISMATCH',
      `engineVersion ${engineVersion} does not match pin ${pinnedVersion}`,
      { engineVersion, pinnedVersion }
    );
  }
  return engineVersion;
}

// ---------------------------------------------------------------------------
// validateCapabilities
// ---------------------------------------------------------------------------

export interface CapabilitiesLimits {
  readonly maxEventBytes: number;
  readonly maxQueuedBytes: number;
  readonly writerFinalizationTimeoutMs: number;
}

interface Discovery {
  readonly schemaVersion: string;
  readonly protocolVersion: string;
  readonly supportedProtocols: readonly string[];
  readonly engineVersion: string;
  readonly requestSchemaVersion: string;
  readonly runEventSchemaVersion: string;
  readonly operations: readonly string[];
  readonly capabilities: readonly string[];
  readonly stubScenarios: readonly string[];
  readonly limits: CapabilitiesLimits;
}

export interface ValidatedCapabilities<
  P extends string = typeof PROTOCOL_VERSION,
> extends Discovery {
  readonly schemaVersion: typeof CAPABILITIES_SCHEMA_VERSION;
  readonly protocolVersion: P;
  readonly requestSchemaVersion: typeof REQUEST_SCHEMA_VERSION;
  readonly runEventSchemaVersion: typeof RUN_EVENT_SCHEMA_VERSION;
}

function incompatible(
  message: string,
  extras: { engineVersion?: string; pinnedVersion?: string } = {}
): never {
  throw new GoalEngineError('GOAL_PROTOCOL_INCOMPATIBLE', message, extras);
}

export function validateCapabilities(
  value: unknown,
  pinnedVersion: string
): ValidatedCapabilities {
  return validateDiscovery(value, pinnedVersion, PROTOCOL_VERSION);
}

export function validateTargetCapabilities(
  value: unknown,
  pinnedVersion: string
): ValidatedCapabilities<typeof PROTOCOL_V3> {
  return validateDiscovery(value, pinnedVersion, PROTOCOL_V3);
}

// Read the entire shape before comparing versions. Malformed data is a
// protocol error even if the same response also advertises an incompatible pin.
function readDiscovery(value: unknown): Discovery {
  if (!isPlainObject(value)) invalid('capabilities must be a JSON object');
  const text = (key: string): string => {
    const field = value[key];
    if (!isNonEmptyString(field)) {
      invalid(`capabilities.${key} must be a nonempty string`);
    }
    return field;
  };
  const names = (key: string): readonly string[] => {
    const field = value[key];
    if (!isUniqueNonEmptyStringArray(field)) {
      invalid(`capabilities.${key} must be unique nonempty strings`);
    }
    return Object.freeze([...field]);
  };
  return {
    schemaVersion: text('schemaVersion'),
    protocolVersion: text('protocolVersion'),
    supportedProtocols: names('supportedProtocols'),
    engineVersion: text('engineVersion'),
    requestSchemaVersion: text('requestSchemaVersion'),
    runEventSchemaVersion: text('runEventSchemaVersion'),
    operations: names('operations'),
    capabilities: names('capabilities'),
    stubScenarios: names('stubScenarios'),
    limits: readDiscoveryLimits(value['limits']),
  };
}

function readDiscoveryLimits(limits: unknown): CapabilitiesLimits {
  if (!isPlainObject(limits))
    invalid('capabilities.limits must be a JSON object');
  const limit = (key: keyof CapabilitiesLimits): number => {
    const field = limits[key];
    if (!isPositiveSafeInteger(field)) {
      invalid(`capabilities.limits.${key} must be a positive safe integer`);
    }
    return field;
  };
  return Object.freeze({
    maxEventBytes: limit('maxEventBytes'),
    maxQueuedBytes: limit('maxQueuedBytes'),
    writerFinalizationTimeoutMs: limit('writerFinalizationTimeoutMs'),
  });
}

type DiscoveryProtocol = typeof PROTOCOL_VERSION | typeof PROTOCOL_V3;
type DiscoveryVersions = { engineVersion: string; pinnedVersion: string };

function checkProtocolSupport(
  {
    schemaVersion,
    protocolVersion,
    supportedProtocols,
    capabilities,
  }: Discovery,
  expected: DiscoveryProtocol,
  extras: DiscoveryVersions
): void {
  if (schemaVersion !== CAPABILITIES_SCHEMA_VERSION) {
    incompatible('unexpected capabilities schemaVersion', extras);
  }
  if (protocolVersion !== expected) {
    incompatible('unexpected protocolVersion', extras);
  }
  if (!containsAll(supportedProtocols, SUPPORTED_PROTOCOLS)) {
    incompatible('capabilities.supportedProtocols is missing v1 or v2', extras);
  }
  if (
    expected === PROTOCOL_V3 &&
    (!supportedProtocols.includes(PROTOCOL_V3) ||
      !capabilities.includes('run.target-bound'))
  ) {
    incompatible('missing v3 protocol or run.target-bound capability', extras);
  }
}

function checkRunSupport(
  { operations, capabilities, stubScenarios }: Discovery,
  extras: DiscoveryVersions
): void {
  if (!containsAll(operations, REQUIRED_OPERATIONS)) {
    incompatible('capabilities is missing a required operation', extras);
  }
  if (!containsAll(capabilities, REQUIRED_CAPABILITIES)) {
    incompatible('capabilities is missing a required capability', extras);
  }
  if (!containsAll(capabilities, [REAL_RUN_EXECUTOR_CAPABILITY])) {
    incompatible(
      'capabilities is missing run.executor.agx-claude-code',
      extras
    );
  }
  if (
    capabilities.some((item) =>
      (FORBIDDEN_CAPABILITIES as readonly string[]).includes(item)
    )
  ) {
    incompatible('capabilities advertises run.executor.claude-code', extras);
  }
  if (!containsAll(stubScenarios, STUB_SCENARIOS)) {
    incompatible('capabilities is missing a required stub scenario', extras);
  }
}

function checkDiscoveryLimits(
  {
    maxEventBytes,
    maxQueuedBytes,
    writerFinalizationTimeoutMs,
  }: CapabilitiesLimits,
  extras: DiscoveryVersions
): void {
  if (maxEventBytes > CONSUMER_LIMITS.maxEventBytes) {
    incompatible(
      'capabilities.limits.maxEventBytes exceeds the consumer bound',
      extras
    );
  }
  if (maxQueuedBytes > CONSUMER_LIMITS.maxStdoutBytes) {
    incompatible(
      'capabilities.limits.maxQueuedBytes exceeds the consumer bound',
      extras
    );
  }
  if (writerFinalizationTimeoutMs > MAX_WRITER_FINALIZATION_TIMEOUT_MS) {
    incompatible(
      'capabilities.limits.writerFinalizationTimeoutMs exceeds the consumer bound',
      extras
    );
  }
}

function validateDiscovery<P extends DiscoveryProtocol>(
  value: unknown,
  pinnedVersion: string,
  expected: P
): ValidatedCapabilities<P> {
  const discovery = readDiscovery(value);
  const { engineVersion, requestSchemaVersion, runEventSchemaVersion } =
    discovery;
  const extras = { engineVersion, pinnedVersion };
  checkProtocolSupport(discovery, expected, extras);
  if (requestSchemaVersion !== REQUEST_SCHEMA_VERSION) {
    incompatible('unexpected requestSchemaVersion', extras);
  }
  if (runEventSchemaVersion !== RUN_EVENT_SCHEMA_VERSION) {
    incompatible('unexpected runEventSchemaVersion', extras);
  }
  if (engineVersion !== pinnedVersion) {
    incompatible('engineVersion does not match pin', extras);
  }
  checkRunSupport(discovery, extras);
  checkDiscoveryLimits(discovery.limits, extras);

  return Object.freeze({
    ...discovery,
    schemaVersion: CAPABILITIES_SCHEMA_VERSION,
    protocolVersion: expected,
    requestSchemaVersion,
    runEventSchemaVersion,
  });
}

// ---------------------------------------------------------------------------
// JsonLinesFramer
// ---------------------------------------------------------------------------

export interface JsonLinesFramerLimits {
  readonly maxRecordBytes: number;
  readonly maxTotalBytes: number;
}

/**
 * Raw-byte JSON-Lines framer: finds LF in the raw buffer (never trimmed
 * text), accepts one optional CR immediately before it, decodes each
 * complete record with fatal UTF-8, and bounds both per-record and
 * cumulative byte counts before it would otherwise grow an unbounded
 * pending buffer.
 */
export class JsonLinesFramer {
  private readonly maxRecordBytes: number;
  private readonly maxTotalBytes: number;
  private pending: Buffer = Buffer.alloc(0);
  private totalBytes = 0;
  private consumed = 0;
  private count = 0;
  private finished = false;

  constructor(limits: JsonLinesFramerLimits) {
    this.maxRecordBytes = limits.maxRecordBytes;
    this.maxTotalBytes = limits.maxTotalBytes;
  }

  get bytesConsumed(): number {
    return this.consumed;
  }

  get recordCount(): number {
    return this.count;
  }

  push(chunk: Buffer): unknown[] {
    return [...this.records(chunk)];
  }

  /** Yields each record before framing the next, so a caller sees every valid
   *  record that precedes a framing error in the same chunk. */
  *records(chunk: Buffer): Generator<unknown, void, undefined> {
    if (this.finished) {
      throw new GoalEngineError(
        'GOAL_PROTOCOL_TRANSPORT',
        'framer already finished'
      );
    }
    const prospectiveTotal = this.totalBytes + chunk.length;
    if (prospectiveTotal > this.maxTotalBytes) {
      this.totalBytes = prospectiveTotal;
      throw new GoalEngineError(
        'GOAL_PROTOCOL_TRANSPORT',
        'stream exceeded the total byte bound'
      );
    }
    this.totalBytes = prospectiveTotal;
    this.pending =
      this.pending.length === 0 ? chunk : Buffer.concat([this.pending, chunk]);

    for (;;) {
      const lfIndex = this.pending.indexOf(0x0a);
      if (lfIndex === -1) {
        if (this.pending.length > this.maxRecordBytes) {
          throw new GoalEngineError(
            'GOAL_PROTOCOL_TRANSPORT',
            'pending record exceeded the per-record byte bound'
          );
        }
        break;
      }
      const recordLenWithLf = lfIndex + 1;
      if (recordLenWithLf > this.maxRecordBytes) {
        throw new GoalEngineError(
          'GOAL_PROTOCOL_TRANSPORT',
          'record exceeded the per-record byte bound'
        );
      }
      let end = lfIndex;
      if (end > 0 && this.pending.readUInt8(end - 1) === 0x0d) end -= 1;
      const record = this.parseRecord(this.pending.subarray(0, end));
      this.consumed += recordLenWithLf;
      this.count += 1;
      this.pending = this.pending.subarray(recordLenWithLf);
      yield record;
    }
  }

  private parseRecord(bytes: Buffer): unknown {
    if (bytes.length === 0) {
      invalid('empty JSON-lines record');
    }
    const text = decodeStrictUtf8(bytes, 'JSON-lines record');
    try {
      return JSON.parse(text);
    } catch {
      invalid('JSON-lines record was not valid JSON');
    }
  }

  finish(): void {
    this.finished = true;
    if (this.pending.length > 0) {
      throw new GoalEngineError(
        'GOAL_PROTOCOL_TRANSPORT',
        'stream ended with an unterminated fragment'
      );
    }
  }
}

// ---------------------------------------------------------------------------
// RunStreamValidator
// ---------------------------------------------------------------------------

const GATE_KINDS = ['dod', 'reconfirm', 'acceptance'] as const;
type GateKind = (typeof GATE_KINDS)[number];

const TERMINATION_REASONS = ['signal', 'timeout', 'gate-required'] as const;
type RunTerminationReason = (typeof TERMINATION_REASONS)[number];

const SUMMARY_STATUSES = [
  'succeeded',
  'failed',
  'budget-exhausted',
  'cancelled',
] as const;
type SummaryStatus = (typeof SUMMARY_STATUSES)[number];

function isSummaryStatus(value: unknown): value is SummaryStatus {
  return (
    typeof value === 'string' &&
    SUMMARY_STATUSES.includes(value as SummaryStatus)
  );
}

export interface StartMetadata {
  readonly protocolVersion: string;
  readonly executor: string;
  readonly stubScenario: string;
  readonly simulation: boolean;
  readonly targetRepositoryHonored: boolean;
}

export interface ValidatedAction {
  readonly actionId: string;
  readonly status: 'succeeded' | 'failed';
  readonly attempts: number;
  readonly costUsd: number;
}

export interface ValidatedSummary {
  readonly status: SummaryStatus;
  readonly goalText: string;
  readonly costUsd: number;
  readonly replans: number;
  readonly reextractions: number;
  readonly actions: readonly ValidatedAction[];
  readonly reason: string;
  readonly terminationReason?: RunTerminationReason;
}

export interface RunStreamSnapshot {
  readonly runId?: string;
  readonly eventCount: number;
  readonly nextSequence: number;
  readonly start?: StartMetadata;
  readonly gateKind?: GateKind;
  readonly summary?: ValidatedSummary;
}

/**
 * Validates a `run-event/v1` stream one record at a time, retaining only
 * bounded identity/progress state (never the raw event list).
 */
export class RunStreamValidator {
  private runId: string | undefined;
  private eventCount = 0;
  private nextSeq = 0;
  private start: StartMetadata | undefined;
  private gateKind: GateKind | undefined;
  private summary: ValidatedSummary | undefined;
  private summarySeen = false;

  get snapshot(): RunStreamSnapshot {
    return {
      ...(this.runId !== undefined ? { runId: this.runId } : {}),
      eventCount: this.eventCount,
      nextSequence: this.nextSeq,
      ...(this.start !== undefined ? { start: this.start } : {}),
      ...(this.gateKind !== undefined ? { gateKind: this.gateKind } : {}),
      ...(this.summary !== undefined ? { summary: this.summary } : {}),
    };
  }

  accept(record: unknown): void {
    if (this.summarySeen) invalid('event received after run.summary');
    if (!isPlainObject(record)) invalid('event envelope must be a JSON object');

    const schemaVersion = record['schemaVersion'];
    const runId = record['runId'];
    const sequence = record['sequence'];
    const timestamp = record['timestamp'];
    const type = record['type'];
    const payload = record['payload'];

    if (schemaVersion !== RUN_EVENT_SCHEMA_VERSION) {
      invalid('unexpected envelope schemaVersion');
    }
    if (!isNonEmptyString(runId)) {
      invalid('envelope runId must be a nonempty string');
    }
    if (this.runId === undefined) this.runId = runId;
    else if (this.runId !== runId) invalid('envelope runId changed mid-stream');

    if (!isNonNegativeSafeInteger(sequence)) {
      invalid('envelope sequence must be a nonnegative safe integer');
    }
    if (sequence !== this.nextSeq) {
      invalid('envelope sequence is not contiguous from zero');
    }
    this.nextSeq += 1;

    if (!isRfc3339Timestamp(timestamp)) {
      invalid('envelope timestamp must be a valid RFC3339 string');
    }
    if (!isNonEmptyString(type)) {
      invalid('envelope type must be a nonempty string');
    }
    if (payload !== undefined && !isPlainObject(payload)) {
      invalid('envelope payload must be an object when present');
    }
    this.eventCount += 1;

    if (type === 'run.start') {
      if (this.start !== undefined) invalid('duplicate run.start');
      this.start = this.validateStartPayload(payload);
      return;
    }
    if (this.start === undefined) invalid('first event must be run.start');
    if (type === 'run.summary') {
      this.summary = this.validateSummaryPayload(payload);
      this.summarySeen = true;
      return;
    }
    if (type === 'gate.required') {
      const kind = isPlainObject(payload) ? payload['kind'] : undefined;
      if (kind !== 'dod' && kind !== 'reconfirm' && kind !== 'acceptance') {
        invalid('gate.required payload.kind is invalid');
      }
      if (this.gateKind === undefined) this.gateKind = kind;
      return;
    }
    // Unknown nonterminal event types are tolerated; they still consumed a
    // validated sequence number above.
  }

  finish(): void {
    if (this.start === undefined) invalid('stream ended without run.start');
    if (this.summary === undefined) invalid('stream ended without run.summary');
  }

  private validateStartPayload(payload: unknown): StartMetadata {
    if (!isPlainObject(payload)) invalid('run.start payload must be an object');
    const protocolVersion = payload['protocolVersion'];
    const executor = payload['executor'];
    const stubScenario = payload['stubScenario'];
    const simulation = payload['simulation'];
    const targetRepositoryHonored = payload['targetRepositoryHonored'];

    if (protocolVersion !== PROTOCOL_VERSION) {
      invalid('run.start protocolVersion mismatch');
    }
    if (executor !== 'stub') invalid('run.start executor must be stub');
    if (
      typeof stubScenario !== 'string' ||
      !STUB_SCENARIOS.includes(stubScenario as StubScenario)
    ) {
      invalid('run.start stubScenario is invalid');
    }
    if (simulation !== true) invalid('run.start simulation must be true');
    if (targetRepositoryHonored !== false) {
      invalid('run.start targetRepositoryHonored must be false');
    }
    return {
      protocolVersion,
      executor,
      stubScenario,
      simulation,
      targetRepositoryHonored,
    };
  }

  private validateSummaryPayload(payload: unknown): ValidatedSummary {
    if (!isPlainObject(payload))
      invalid('run.summary payload must be an object');
    const status = payload['status'];
    const goalText = payload['goalText'];
    const costUsd = payload['costUsd'];
    const replans = payload['replans'];
    const reextractions = payload['reextractions'];
    const actions = payload['actions'];
    const reason = payload['reason'];
    const terminationReason = payload['terminationReason'];

    if (!isSummaryStatus(status)) {
      invalid('run.summary status is unknown');
    }
    if (typeof goalText !== 'string') {
      invalid('run.summary goalText must be a string');
    }
    if (!isFiniteNonNegativeNumber(costUsd)) {
      invalid('run.summary costUsd must be a finite nonnegative number');
    }
    if (!isNonNegativeSafeInteger(replans)) {
      invalid('run.summary replans must be a nonnegative safe integer');
    }
    if (!isNonNegativeSafeInteger(reextractions)) {
      invalid('run.summary reextractions must be a nonnegative safe integer');
    }
    if (!Array.isArray(actions)) {
      invalid('run.summary actions must be an array');
    }
    const validatedActions = actions.map((action: unknown) =>
      this.validateAction(action)
    );
    if (typeof reason !== 'string') {
      invalid('run.summary reason must be a string');
    }

    const isCancelled = status === 'cancelled';
    if (isCancelled) {
      if (
        terminationReason !== 'signal' &&
        terminationReason !== 'timeout' &&
        terminationReason !== 'gate-required'
      ) {
        invalid('cancelled summary requires a valid terminationReason');
      }
    } else if (terminationReason !== undefined) {
      invalid('terminationReason is only valid for a cancelled summary');
    }

    return {
      status,
      goalText,
      costUsd,
      replans,
      reextractions,
      actions: validatedActions,
      reason,
      ...(isCancelled ? { terminationReason } : {}),
    };
  }

  private validateAction(action: unknown): ValidatedAction {
    if (!isPlainObject(action)) invalid('summary action must be an object');
    const actionId = action['actionId'];
    const status = action['status'];
    const attempts = action['attempts'];
    const costUsd = action['costUsd'];
    if (!isNonEmptyString(actionId)) {
      invalid('summary action actionId must be a nonempty string');
    }
    if (status !== 'succeeded' && status !== 'failed') {
      invalid('summary action status must be succeeded or failed');
    }
    if (!isNonNegativeSafeInteger(attempts)) {
      invalid('summary action attempts must be a nonnegative safe integer');
    }
    if (!isFiniteNonNegativeNumber(costUsd)) {
      invalid('summary action costUsd must be a finite nonnegative number');
    }
    return { actionId, status, attempts, costUsd };
  }
}

// ---------------------------------------------------------------------------
// validateTerminalAgreement
// ---------------------------------------------------------------------------

export type TerminalOutcome =
  | { readonly kind: 'succeeded' }
  | {
      readonly kind: 'engine-terminal';
      readonly code:
        | 'GOAL_RUN_FAILED'
        | 'GOAL_RUN_BUDGET_EXHAUSTED'
        | 'GOAL_RUN_CANCELLED'
        | 'GOAL_RUN_ENGINE_TIMEOUT'
        | 'GOAL_RUN_GATE_REQUIRED';
      readonly engineCode: string;
      readonly message: string;
    };

type EngineTerminalCode = Extract<
  TerminalOutcome,
  { kind: 'engine-terminal' }
>['code'];

/** Best-effort detection of the engine's RUN_STDOUT_TRANSPORT_FAILED
 *  envelope (PP-09: it takes precedence over any summary status). Parse
 *  failures are swallowed here; the regular agreement path re-raises them. */
export function isEngineStdoutTransportFailure(stderr: Buffer): boolean {
  try {
    const parsed = parseSingleJsonObject(
      stderr,
      'stderr',
      CONSUMER_LIMITS.maxStderrBytes
    );
    const errorField = parsed['error'];
    return (
      isPlainObject(errorField) &&
      errorField['code'] === ENGINE_STDOUT_TRANSPORT_CODE
    );
  } catch {
    return false;
  }
}

export function validateTerminalAgreement(input: {
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly stderr: Buffer;
  readonly summary: ValidatedSummary;
  readonly gateKind?: string;
}): TerminalOutcome {
  const { exitCode, signal, stderr, summary, gateKind } = input;
  if (signal !== null) {
    invalid('process terminated by a signal, not a protocol terminal');
  }
  if (
    exitCode === 1 &&
    stderr.length > 0 &&
    isEngineStdoutTransportFailure(stderr)
  ) {
    throw new GoalEngineError(
      'GOAL_PROTOCOL_TRANSPORT',
      'engine reported stdout transport failure after the summary'
    );
  }

  if (summary.status === 'succeeded') {
    if (exitCode !== 0) invalid('succeeded summary requires exit 0');
    if (stderr.length !== 0) {
      invalid('succeeded summary requires empty stderr');
    }
    return { kind: 'succeeded' };
  }

  let expectedEngineCode: string;
  let code: EngineTerminalCode;
  if (summary.status === 'failed') {
    expectedEngineCode = 'RUN_FAILED';
    code = 'GOAL_RUN_FAILED';
  } else if (summary.status === 'budget-exhausted') {
    expectedEngineCode = 'RUN_BUDGET_EXHAUSTED';
    code = 'GOAL_RUN_BUDGET_EXHAUSTED';
  } else if (summary.status === 'cancelled') {
    if (summary.terminationReason === 'signal') {
      expectedEngineCode = 'RUN_CANCELLED';
      code = 'GOAL_RUN_CANCELLED';
    } else if (summary.terminationReason === 'timeout') {
      expectedEngineCode = 'RUN_TIMEOUT';
      code = 'GOAL_RUN_ENGINE_TIMEOUT';
    } else if (summary.terminationReason === 'gate-required') {
      expectedEngineCode = 'RUN_GATE_REQUIRED';
      code = 'GOAL_RUN_GATE_REQUIRED';
      if (gateKind === undefined) {
        invalid(
          'gate-required terminal requires an observed gate.required kind'
        );
      }
    } else {
      invalid('cancelled summary is missing its termination reason');
    }
  } else {
    invalid('unknown terminal status');
  }

  if (exitCode !== 1) invalid(`${summary.status} summary requires exit 1`);
  const errorObject = parseSingleJsonObject(
    stderr,
    'stderr',
    CONSUMER_LIMITS.maxStderrBytes
  );
  const errorField = errorObject['error'];
  if (!isPlainObject(errorField)) {
    invalid('stderr error envelope is missing its error object');
  }
  const engineCode = errorField['code'];
  const message = errorField['message'];
  if (typeof engineCode !== 'string' || typeof message !== 'string') {
    invalid('stderr error envelope has an invalid code/message shape');
  }
  if (engineCode !== expectedEngineCode) {
    invalid('stderr error code disagrees with the summary status');
  }
  return { kind: 'engine-terminal', code, engineCode, message };
}

// ---------------------------------------------------------------------------
// classifyPreflightFailure
// ---------------------------------------------------------------------------

export function classifyPreflightFailure(input: {
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly stdout: Buffer;
  readonly stderr: Buffer;
  /** The child's environment, whose credentials the message must not show. */
  readonly env?: NodeJS.ProcessEnv;
}): GoalEngineError {
  const { exitCode, signal, stdout, stderr, env } = input;
  if (signal !== null) {
    return new GoalEngineError(
      'GOAL_PROTOCOL_INVALID',
      'preflight failure was terminated by a signal'
    );
  }
  if (stdout.length !== 0) {
    return new GoalEngineError(
      'GOAL_PROTOCOL_INVALID',
      'preflight failure produced stdout'
    );
  }

  let errorObject: Record<string, unknown>;
  try {
    errorObject = parseSingleJsonObject(
      stderr,
      'stderr',
      CONSUMER_LIMITS.bootstrapMaxStderrBytes
    );
  } catch (err) {
    if (err instanceof GoalEngineError) return err;
    throw err;
  }

  const errorField = errorObject['error'];
  if (!isPlainObject(errorField)) {
    return new GoalEngineError(
      'GOAL_PROTOCOL_INVALID',
      'preflight stderr is missing a structured error object'
    );
  }
  const code = errorField['code'];
  const message = errorField['message'];
  if (typeof code !== 'string' || typeof message !== 'string') {
    return new GoalEngineError(
      'GOAL_PROTOCOL_INVALID',
      'preflight stderr error has an invalid code/message shape'
    );
  }
  const safeMessage = redactSecrets(message, env);

  if (exitCode === 2 && code === 'USAGE_ERROR') {
    return new GoalEngineError(
      'GOAL_ENGINE_USAGE_ERROR',
      boundedString(safeMessage, 400) ?? safeMessage
    );
  }
  if (exitCode === 2 || code === 'USAGE_ERROR') {
    return new GoalEngineError(
      'GOAL_PROTOCOL_INVALID',
      'preflight exit code and USAGE_ERROR disagree'
    );
  }
  if (exitCode === 1) {
    const composed = `${redactSecrets(code, env)}: ${safeMessage}`;
    return new GoalEngineError(
      'GOAL_ENGINE_FAILED',
      boundedString(composed, 400) ?? composed
    );
  }
  return new GoalEngineError(
    'GOAL_PROTOCOL_INVALID',
    `unexpected preflight exit code ${String(exitCode)}`
  );
}

// ---------------------------------------------------------------------------
// Real-run stream (protocol v2, executor agx-claude-code)
// ---------------------------------------------------------------------------

export const REAL_RUN_OUTCOMES = [
  'worker-failed',
  'verification-rejected',
  'verified',
] as const;
export type RealRunOutcomeKind = (typeof REAL_RUN_OUTCOMES)[number];

export interface ValidatedRealSpend {
  readonly approvalId: string;
  readonly costUsd: number | null;
  readonly turns: number | null;
  readonly durationMs: number;
  readonly exitClass: string;
}

export interface ValidatedRealStart {
  readonly protocolVersion: typeof PROTOCOL_VERSION;
  readonly executor: 'agx-claude-code';
  readonly simulation: false;
  readonly targetRepositoryHonored: false;
  readonly approvalId: string;
}

export interface ValidatedRealSummary {
  readonly outcome: RealRunOutcomeKind;
  readonly approvalId: string;
  readonly targetRepositoryHonored: false;
  readonly bundleDir?: string;
  readonly reason?: string;
}

export interface RealRunStreamSnapshot {
  readonly runId?: string;
  readonly eventCount: number;
  readonly nextSequence: number;
  readonly start?: ValidatedRealStart;
  readonly spend?: ValidatedRealSpend;
  readonly summary?: ValidatedRealSummary;
}

function hasBundleField(payload: Record<string, unknown>): boolean {
  return 'bundleDir' in payload || 'bundlePath' in payload;
}

/**
 * Validates one v2 real-run JSON-Lines stream. A stub stream (simulation
 * true, executor stub) is not this contract and is rejected here; the stub
 * {@link RunStreamValidator} still accepts it.
 *
 * Phase evidence (R24): spend occurs at most once and only after `run.start`;
 * a bundle path is present only on `verification-rejected` and `verified`;
 * `worker-failed` may carry the one post-spawn spend and never a bundle path.
 * A pre-spawn failure is `worker-failed` with no spend and no bundle path.
 */
export class RealRunStreamValidator {
  private runId: string | undefined;
  private eventCount = 0;
  private nextSeq = 0;
  private start: ValidatedRealStart | undefined;
  private spend: ValidatedRealSpend | undefined;
  private summary: ValidatedRealSummary | undefined;
  private summarySeen = false;

  get snapshot(): RealRunStreamSnapshot {
    return {
      ...(this.runId !== undefined ? { runId: this.runId } : {}),
      eventCount: this.eventCount,
      nextSequence: this.nextSeq,
      ...(this.start !== undefined ? { start: this.start } : {}),
      ...(this.spend !== undefined ? { spend: this.spend } : {}),
      ...(this.summary !== undefined ? { summary: this.summary } : {}),
    };
  }

  /** True once a valid run.start was accepted. */
  get started(): boolean {
    return this.start !== undefined;
  }

  accept(record: unknown): void {
    if (this.summarySeen) invalid('event received after run.summary');
    if (!isPlainObject(record)) invalid('event envelope must be a JSON object');

    const schemaVersion = record['schemaVersion'];
    const runId = record['runId'];
    const sequence = record['sequence'];
    const timestamp = record['timestamp'];
    const type = record['type'];
    const payload = record['payload'];

    if (schemaVersion !== RUN_EVENT_SCHEMA_VERSION) {
      invalid('unexpected envelope schemaVersion');
    }
    if (!isNonEmptyString(runId)) {
      invalid('envelope runId must be a nonempty string');
    }
    if (this.runId === undefined) this.runId = runId;
    else if (this.runId !== runId) invalid('envelope runId changed mid-stream');

    if (!isNonNegativeSafeInteger(sequence)) {
      invalid('envelope sequence must be a nonnegative safe integer');
    }
    if (sequence !== this.nextSeq) {
      invalid('envelope sequence is not contiguous from zero');
    }
    this.nextSeq += 1;

    if (!isRfc3339Timestamp(timestamp)) {
      invalid('envelope timestamp must be a valid RFC3339 string');
    }
    if (!isNonEmptyString(type)) {
      invalid('envelope type must be a nonempty string');
    }
    if (payload !== undefined && !isPlainObject(payload)) {
      invalid('envelope payload must be an object when present');
    }
    this.eventCount += 1;

    if (type === 'run.start') {
      if (this.start !== undefined) invalid('duplicate run.start');
      this.start = this.validateStartPayload(payload);
      return;
    }
    if (this.start === undefined) invalid('first event must be run.start');
    if (type === 'run.spend') {
      if (this.spend !== undefined) invalid('run.spend occurs more than once');
      this.spend = this.validateSpendPayload(payload);
      return;
    }
    if (type === 'run.summary') {
      this.summary = this.validateSummaryPayload(payload);
      this.summarySeen = true;
      return;
    }
    if (type === 'gate.required') {
      invalid('real-run stream must not carry gate.required');
    }
  }

  finish(): void {
    if (this.start === undefined) invalid('stream ended without run.start');
    if (this.summary === undefined) invalid('stream ended without run.summary');
  }

  private validateStartPayload(payload: unknown): ValidatedRealStart {
    if (!isPlainObject(payload)) invalid('run.start payload must be an object');
    if (payload['protocolVersion'] !== PROTOCOL_VERSION) {
      invalid('run.start protocolVersion mismatch');
    }
    if (payload['executor'] !== 'agx-claude-code') {
      invalid('run.start executor must be agx-claude-code');
    }
    if (payload['simulation'] !== false) {
      invalid('run.start simulation must be false');
    }
    if (payload['targetRepositoryHonored'] !== false) {
      invalid('run.start targetRepositoryHonored must be false');
    }
    if (!isNonEmptyString(payload['approvalId'])) {
      invalid('run.start approvalId must be a nonempty string');
    }
    if (hasBundleField(payload)) {
      invalid('run.start must not carry a bundle path');
    }
    return {
      protocolVersion: PROTOCOL_VERSION,
      executor: 'agx-claude-code',
      simulation: false,
      targetRepositoryHonored: false,
      approvalId: payload['approvalId'],
    };
  }

  private validateSpendPayload(payload: unknown): ValidatedRealSpend {
    if (!isPlainObject(payload)) invalid('run.spend payload must be an object');
    if (this.start === undefined) invalid('run.spend before run.start');
    if (payload['approvalId'] !== this.start.approvalId) {
      invalid('run.spend approvalId mismatch');
    }
    const costUsd = payload['costUsd'];
    if (costUsd !== null && !isFiniteNonNegativeNumber(costUsd)) {
      invalid('run.spend costUsd must be null or a finite nonnegative number');
    }
    const turns = payload['turns'];
    if (turns !== null && !isNonNegativeSafeInteger(turns)) {
      invalid('run.spend turns must be null or a nonnegative safe integer');
    }
    if (!isNonNegativeSafeInteger(payload['durationMs'])) {
      invalid('run.spend durationMs must be a nonnegative safe integer');
    }
    if (!hasSpendStatus(payload['exitClass'])) {
      invalid('unrecognized run.spend exitClass');
    }
    // The real executor fails an unmetered worker (AGX-R12).
    if (payload['exitClass'] === 'success' && costUsd === null) {
      invalid('successful run.spend requires a reported cost');
    }
    if (hasBundleField(payload)) {
      invalid('run.spend must not carry a bundle path');
    }
    return {
      approvalId: this.start.approvalId,
      costUsd,
      turns,
      durationMs: payload['durationMs'],
      exitClass: payload['exitClass'],
    };
  }

  // Check a complete summary as it arrives. Waiting for close can mask a
  // contradiction as an interrupted stream if the caller cancels meanwhile.
  private requireSuccessfulSpend(outcome: RealRunOutcomeKind): void {
    if (this.spend === undefined) {
      invalid(`${outcome} outcome requires one spend event after spawn`);
    }
    if (this.spend.exitClass !== 'success') {
      invalid(`${outcome} requires a successful worker spend`);
    }
  }

  private validateSummaryPayload(payload: unknown): ValidatedRealSummary {
    if (!isPlainObject(payload)) {
      invalid('run.summary payload must be an object');
    }
    if (this.start === undefined) invalid('run.summary before run.start');
    const outcome = payload['outcome'];
    if (
      outcome !== 'worker-failed' &&
      outcome !== 'verification-rejected' &&
      outcome !== 'verified'
    ) {
      invalid('run.summary outcome is unknown');
    }
    if (payload['approvalId'] !== this.start.approvalId) {
      invalid('run.summary approvalId mismatch');
    }
    if (payload['targetRepositoryHonored'] !== false) {
      invalid('run.summary targetRepositoryHonored must be false');
    }
    if ('bundlePath' in payload) {
      invalid('bundle path must be carried as bundleDir');
    }
    const bundleDir = payload['bundleDir'];
    // The engine can fail before spawn or after a successful worker.
    if (outcome === 'worker-failed') {
      if (bundleDir !== undefined) {
        invalid('worker-failed outcome must not carry a bundle path');
      }
      if (!isNonEmptyString(payload['reason'])) {
        invalid('worker-failed reason must be a nonempty string');
      }
      if (!isPlainObject(payload['evidence'])) {
        invalid('worker-failed evidence must be an object');
      }
      return {
        outcome,
        approvalId: this.start.approvalId,
        targetRepositoryHonored: false,
        reason: payload['reason'],
      };
    }
    this.requireSuccessfulSpend(outcome);
    if (!isNonEmptyString(bundleDir)) {
      invalid(`${outcome} outcome requires a bundle path`);
    }
    if (outcome === 'verification-rejected') {
      const reasons = payload['reasons'];
      if (
        !Array.isArray(reasons) ||
        !reasons.every((reason) => typeof reason === 'string')
      ) {
        invalid('verification-rejected reasons must be an array of strings');
      }
    }
    return {
      outcome,
      approvalId: this.start.approvalId,
      targetRepositoryHonored: false,
      bundleDir,
    };
  }
}

export interface ValidatedRealRefusal {
  readonly code: string;
  readonly message: string;
  readonly approvalId?: string;
}

function refusalApprovalId(
  value: unknown,
  protocol: 'v2' | 'v3'
): string | undefined {
  if (value === undefined || (protocol === 'v2' && value === ''))
    return undefined;
  if (!isNonEmptyString(value)) {
    invalid('refusal approvalId must be a nonempty string when present');
  }
  return value;
}

/**
 * A refusal is one structured stderr error and no stdout events. `approvalId`
 * is present only when the engine read a valid approval (R6). Ignore an
 * empty optional v2 ID. A terminal outcome requires a stream on both protocols.
 */
export function validateRealRunRefusal(
  stderr: Buffer,
  protocol: 'v2' | 'v3'
): ValidatedRealRefusal {
  const parsed = parseSingleJsonObject(
    stderr,
    'stderr',
    CONSUMER_LIMITS.maxStderrBytes
  );
  const errorField = parsed['error'];
  if (!isPlainObject(errorField)) {
    invalid('refusal stderr is missing a structured error object');
  }
  const code = errorField['code'];
  const message = errorField['message'];
  if (!isNonEmptyString(code) || typeof message !== 'string') {
    invalid('refusal stderr error has an invalid code/message shape');
  }
  if (hasBundleField(errorField)) {
    invalid('refusal must not carry a bundle path');
  }
  if (!RUN_REFUSAL_CODES.includes(code)) {
    invalid('engine error without events does not establish a run refusal');
  }
  const approvalId = refusalApprovalId(errorField['approvalId'], protocol);
  return approvalId === undefined
    ? { code, message }
    : { code, message, approvalId };
}

/** Exit and stderr must agree with the terminal outcome. Spend is not here. */
export function validateRealRunTerminalAgreement(input: {
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly stderr: Buffer;
  readonly summary: Pick<ValidatedRealSummary, 'outcome' | 'approvalId'>;
}): void {
  const { exitCode, signal, stderr, summary } = input;
  if (signal !== null) {
    invalid('process terminated by a signal, not a protocol terminal');
  }
  if (
    exitCode === 1 &&
    stderr.length > 0 &&
    isEngineStdoutTransportFailure(stderr)
  ) {
    throw new GoalEngineError(
      'GOAL_PROTOCOL_TRANSPORT',
      'engine reported stdout transport failure after the summary'
    );
  }
  if (summary.outcome === 'verified') {
    if (exitCode !== 0) invalid('verified outcome requires exit 0');
    if (stderr.length !== 0) invalid('verified outcome requires empty stderr');
    return;
  }
  if (exitCode !== 1) invalid(`${summary.outcome} outcome requires exit 1`);
  const errorObject = parseSingleJsonObject(
    stderr,
    'stderr',
    CONSUMER_LIMITS.maxStderrBytes
  );
  const errorField = errorObject['error'];
  if (!isPlainObject(errorField)) {
    invalid('stderr error envelope is missing its error object');
  }
  const engineCode = errorField['code'];
  const message = errorField['message'];
  if (typeof engineCode !== 'string' || typeof message !== 'string') {
    invalid('stderr error envelope has an invalid code/message shape');
  }
  const expected =
    summary.outcome === 'worker-failed'
      ? 'RUN_WORKER_FAILED'
      : 'RUN_VERIFICATION_REJECTED';
  if (engineCode !== expected) {
    invalid('stderr error code disagrees with the real-run outcome');
  }
  if (errorField['approvalId'] !== summary.approvalId) {
    invalid('stderr approvalId disagrees with the summary');
  }
  if (hasBundleField(errorField)) {
    invalid('stderr error must not carry a bundle path');
  }
}
