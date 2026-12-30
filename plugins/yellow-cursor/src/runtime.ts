/**
 * Operation layer: one exported async function per CLI subcommand, each
 * taking a RuntimeDeps bag (SdkAdapter injected for tests) plus its own
 * validated-or-throwing args. cli.ts is the only caller — it owns argv
 * parsing, the JSON envelope, and exit codes; this module owns the business
 * rules (confirmation gates, idempotency, retries, state reconciliation).
 */

import * as fs from 'node:fs';

import { hasEnvApiKey, type CredentialSource } from './config.js';
import { resolveArtifactDownloadDir } from './config.js';
import {
  AdapterError,
  AppErrorException,
  makeAppError,
  throwAppError,
  toAppError,
  type CursorAppError,
  type RunReference,
} from './errors.js';
import {
  installSdk,
  probeSdkResolutionState,
  type SdkResolutionState,
} from './sdk-resolver.js';
import {
  countLocalPendingReservationsForRepo,
  digestPrompt,
  findByAgentId,
  findByIdempotencyKey,
  isTerminalStatus,
  isUnresolved,
  readIndex,
  recordsForAgent,
  TERMINAL_RUN_STATUSES,
  throwIfQuarantined,
  upsertRecord,
  upsertRecordUnderLock,
  withStateLock,
  writeIndex,
  type AgentIndex,
  type AgentRecord,
} from './state.js';
import type {
  AdapterAgentHandle,
  AdapterArtifact,
  AdapterRun,
  AdapterUsage,
  CapabilityResult,
  Clock,
  ListAgentsResult,
  SdkAdapter,
} from './types.js';
import {
  validateAgentId,
  validateArtifactRemotePath,
  validateCursor,
  validateIdempotencyKey,
  resolveLocalOutPath,
  ensureContainedPathForWrite,
  validateMaxActive,
  validateModelId,
  validatePrompt,
  validateRef,
  validateRepoUrl,
  validateRunId,
  isAgentId,
  isRunId,
} from './validate.js';

export interface RuntimeDeps {
  readonly adapter: SdkAdapter;
  readonly dataDir: string;
  readonly stateFilePath: string;
  readonly clock: Clock;
  readonly env: NodeJS.ProcessEnv;
}

export const REAL_CLOCK: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

function nowIso(deps: RuntimeDeps): string {
  return new Date(deps.clock.now()).toISOString();
}

/** A send can be confirmed before the server's agent ID is known. */
interface SendReceipt extends RunReference {
  readonly requestId?: string;
}

function sendReceipt(run: AdapterRun, agentId?: string): SendReceipt {
  return {
    runId: run.id,
    ...(run.requestId !== undefined ? { requestId: run.requestId } : {}),
    ...(agentId !== undefined ? { agentId } : {}),
  };
}

/** Keep the first error and any confirmed IDs even when recovery cannot write. */
function reportSendFailure(
  err: unknown,
  accepted: SendReceipt | undefined,
  writeFailed: boolean
): never {
  if (!accepted && !writeFailed) throw err;
  const original = toAppError(err);
  const advice = accepted
    ? 'Cursor accepted the run. Match the run ID to the original agent. Do not resend.'
    : original.recoveryAction;
  const error: CursorAppError = {
    ...original,
    // An I/O failure after acceptance is not a malformed SDK response.
    code:
      accepted && !(err instanceof AppErrorException)
        ? 'CURSOR_UNKNOWN_OUTCOME'
        : original.code,
    ...accepted,
    retryable: accepted ? false : original.retryable,
    recoveryAction: writeFailed
      ? `Could not save the local record. ${advice}`
      : advice,
  };
  throw new AppErrorException(error);
}

function unknownOutcome(
  first: AdapterError,
  last: unknown,
  provisionalId?: string
): AppErrorException {
  // A later incomplete reply may name the run, but cannot erase the first
  // ambiguous request ID or prove a client-generated agent ID is usable.
  const run = last instanceof AdapterError ? last.run : undefined;
  const ids = run && run.agentId === provisionalId ? { runId: run.runId } : run;
  const error: CursorAppError = {
    ...makeAppError('CURSOR_UNKNOWN_OUTCOME', first.message),
    ...(first.requestId !== undefined ? { requestId: first.requestId } : {}),
    ...(ids
      ? { ...ids, recoveryAction: 'Check the original run ID before retrying.' }
      : {}),
  };
  return new AppErrorException(error);
}

function ambiguousSendError(err: unknown): AdapterError | undefined {
  if (
    err instanceof AdapterError &&
    (err.kind === 'service_unavailable' ||
      err.kind === 'malformed_response' ||
      err.kind === 'unknown')
  ) {
    return err;
  }
  return undefined;
}

function sendRetryDelayMs(err: unknown, attempt: number): number | undefined {
  const maxRetries = 2;
  const baseDelayMs = 500;
  if (err instanceof AdapterError && err.isRetryable && attempt < maxRetries) {
    return baseDelayMs * 2 ** attempt;
  }
  return undefined;
}

/**
 * Cloud creation happens at send(). Reuse the key on every retry. A later
 * refusal only describes that attempt, so it cannot rule out an earlier
 * dispatch. A successful response resolves the whole operation.
 */
async function sendWithOutcomeTracking(
  handle: AdapterAgentHandle,
  prompt: string,
  idempotencyKey: string,
  clock: Clock,
  provisionalId?: string
): Promise<AdapterRun> {
  let ambiguous: AdapterError | undefined;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await handle.send(prompt, { idempotencyKey });
    } catch (err) {
      ambiguous ??= ambiguousSendError(err);
      const delay = sendRetryDelayMs(err, attempt);
      if (delay !== undefined) {
        await clock.sleep(delay);
        continue;
      }
      if (ambiguous) throw unknownOutcome(ambiguous, err, provisionalId);
      throw err;
    }
  }
}

/** Safety bound on remote pagination sweeps, so a huge account can't hang a launch. */
const MAX_LIST_PAGES = 5;

/**
 * Counts running cloud agents for `repoUrl`, and FAILS CLOSED if the account
 * has more pages than MAX_LIST_PAGES: an undercount here would authorize a
 * billable launch past the user's --max-active cap, so an incomplete sweep is
 * reported as a concurrency refusal rather than treated as "not at the cap".
 *
 * includeArchived is TRUE here even though the user-facing `list` hides
 * archived agents. `/cursor:archive --force` archives an agent whose run is
 * still running and does NOT cancel that run, so an archived agent can still
 * be consuming a billable slot. The cap counts what is actually running, not
 * what is visible; filtering on status alone keeps archived-but-finished
 * agents out of the count.
 */
async function countActiveAgentsForRepo(
  adapter: SdkAdapter,
  repoUrl: string,
  maxActive: number
): Promise<number> {
  let count = 0;
  let cursor: string | undefined;
  for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
    const result: ListAgentsResult = await adapter.listAgents({
      includeArchived: true,
      ...(cursor !== undefined ? { cursor } : {}),
    });
    count += result.items.filter(
      (item) => item.repository === repoUrl && item.status === 'running'
    ).length;
    if (result.nextCursor === undefined) return count;
    cursor = result.nextCursor;
  }
  // recoveryAction is overridden because the catalog default ("raise
  // --max-active") is actively wrong here: this branch throws before any count
  // exists to compare the cap against, so raising it can never clear the error.
  return throwAppError(
    'CURSOR_CONCURRENCY_LIMIT',
    `could not confirm the active-agent count for ${repoUrl}: the cloud agent listing still had more pages after ${MAX_LIST_PAGES}, so the max-active=${maxActive} cap cannot be enforced safely.`,
    {
      // This text names NO user action that resolves the refusal, because none
      // exists. Raising --max-active throws before any count is compared;
      // archiving leaves the pages intact (the sweep passes includeArchived:
      // true); and re-running delegate re-enters the identical bound. Only a
      // smaller account or a larger MAX_LIST_PAGES changes the outcome. Every
      // earlier version of this string suggested a remedy that silently did
      // nothing — do not reintroduce one.
      recoveryAction:
        'Delegation is blocked for this account through this command. The ' +
        'bounded sweep cannot enumerate enough pages to enforce max-active, ' +
        'and re-running hits the same bound; raising --max-active, archiving ' +
        'agents, and retrying all leave the page count unchanged. Inspect ' +
        'agents with /cursor:list --archived (the sweep counts archived ' +
        'agents that are still running, which the default listing hides). ' +
        'Unblocking requires either fewer cloud agents on the account or a ' +
        'higher sweep bound in the CLI.',
    }
  );
}

async function readHealthyIndex(stateFilePath: string): Promise<AgentIndex> {
  const result = await readIndex(stateFilePath);
  throwIfQuarantined(result);
  return result.index;
}

/**
 * Record a cancel (which names its run) or an archive. An unresolved launch
 * keeps its key and evidence unless the cancelled run is its own. A status that
 * Cursor does not report changes nothing: writing `unknown` would make a settled
 * record look like an unresolved launch.
 */
async function touchLocalRecordsForAgent(
  deps: RuntimeDeps,
  agentId: string,
  status: string,
  runId?: string
): Promise<void> {
  if (status === 'unknown') return;
  await withStateLock(deps.stateFilePath, async () => {
    const index = await readHealthyIndex(deps.stateFilePath);
    const touched = recordsForAgent(index, agentId).filter((record) =>
      runId !== undefined && record.runId !== undefined
        ? record.runId === runId
        : !isUnresolved(record)
    );
    if (touched.length === 0) return;
    const next = { ...index };
    for (const record of touched) {
      next[record.idempotencyKey] = {
        ...record,
        status,
        updatedAt: nowIso(deps),
      };
    }
    await writeIndex(deps.stateFilePath, next);
  });
}

// ---------------------------------------------------------------------------
// setup
// ---------------------------------------------------------------------------

export interface SetupArgs {
  readonly installSdk: boolean;
}

export interface SetupResult {
  readonly operation: 'setup';
  readonly credentialSource: CredentialSource;
  readonly sdkResolution: SdkResolutionState;
  readonly installed?: { readonly runtimeDir: string };
  readonly me?: { readonly email?: string };
  readonly modelsCount: CapabilityResult<number>;
}

export async function setup(
  deps: RuntimeDeps,
  args: SetupArgs
): Promise<SetupResult> {
  let installed: { runtimeDir: string } | undefined;
  if (args.installSdk) {
    const result = await installSdk(deps.dataDir);
    installed = { runtimeDir: result.runtimeDir };
  }

  const sdkResolution = probeSdkResolutionState(deps.dataDir);
  if (sdkResolution === 'missing') {
    return {
      operation: 'setup',
      credentialSource: hasEnvApiKey(deps.env) ? 'env' : 'none',
      sdkResolution,
      modelsCount: { supported: false, reason: 'SDK not installed' },
      ...(installed !== undefined ? { installed } : {}),
    };
  }

  const probe = await deps.adapter.probeSetup();
  const credentialSource: CredentialSource = hasEnvApiKey(deps.env)
    ? 'env'
    : probe.me !== undefined
      ? 'stored-login'
      : 'none';
  return {
    operation: 'setup',
    credentialSource,
    sdkResolution,
    modelsCount: probe.modelsCount ?? {
      supported: false,
      reason: 'not probed',
    },
    ...(probe.me !== undefined ? { me: probe.me } : {}),
    ...(installed !== undefined ? { installed } : {}),
  };
}

// ---------------------------------------------------------------------------
// delegate
// ---------------------------------------------------------------------------

export interface DelegateArgs {
  readonly repoUrl: string;
  readonly startingRef?: string;
  readonly model?: string;
  readonly prompt: string;
  readonly yes: boolean;
  readonly dryRun: boolean;
  /** Resolved (given or generated) by cli.ts before this is called, so it can be echoed even on failure. */
  readonly idempotencyKey: string;
  readonly maxActive: number;
  readonly autoCreatePr: boolean;
  readonly linearIssue?: string;
  readonly callingHost?: string;
}

export interface DelegateResult {
  readonly operation: 'delegate';
  readonly idempotencyKey: string;
  readonly dryRun?: true;
  readonly agentId?: string;
  readonly runId?: string;
  readonly requestId?: string;
  readonly status?: string;
  readonly repository: string;
  readonly startingRef?: string;
  readonly targetBranch?: string;
  readonly pullRequestUrl?: string;
  readonly model?: string;
}

export async function delegate(
  deps: RuntimeDeps,
  args: DelegateArgs
): Promise<DelegateResult> {
  const repoUrl = validateRepoUrl(args.repoUrl);
  const startingRef =
    args.startingRef !== undefined ? validateRef(args.startingRef) : undefined;
  const model = validateModelId(args.model);
  const prompt = validatePrompt(args.prompt);
  const idempotencyKey = validateIdempotencyKey(args.idempotencyKey);
  const maxActive = validateMaxActive(args.maxActive);

  if (args.dryRun) {
    return {
      operation: 'delegate',
      dryRun: true,
      idempotencyKey,
      repository: repoUrl,
      ...(startingRef !== undefined ? { startingRef } : {}),
      ...(model !== undefined ? { model } : {}),
    };
  }

  if (!args.yes) {
    throwAppError(
      'CURSOR_CONFIRMATION_REQUIRED',
      'delegate requires --yes to confirm.'
    );
  }

  if (deps.env['YELLOW_REMOTE_AGENT_CONTEXT']) {
    throwAppError(
      'CURSOR_NESTED_DELEGATION',
      'refusing to delegate from inside a remote agent run.'
    );
  }

  const promptDigest = digestPrompt(prompt);
  const reservation: AgentRecord = {
    repository: repoUrl,
    status: 'pending-launch',
    createdAt: nowIso(deps),
    updatedAt: nowIso(deps),
    idempotencyKey,
    promptDigest,
    ...(startingRef !== undefined ? { startingRef } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(args.linearIssue !== undefined
      ? { linearIssue: args.linearIssue }
      : {}),
    ...(args.callingHost !== undefined
      ? { callingHost: args.callingHost }
      : {}),
  };

  await withStateLock(deps.stateFilePath, async () => {
    const readResult = await readIndex(deps.stateFilePath);
    throwIfQuarantined(readResult);
    const existing = findByIdempotencyKey(readResult.index, idempotencyKey);
    if (existing && !isTerminalStatus(existing.status)) {
      throwAppError(
        'CURSOR_DUPLICATE_LAUNCH',
        `an operation with idempotency key "${idempotencyKey}" is already in flight (status: ${existing.status}).`
      );
    }
  });

  const remoteActive = await countActiveAgentsForRepo(
    deps.adapter,
    repoUrl,
    maxActive
  );

  await withStateLock(deps.stateFilePath, async () => {
    const readResult = await readIndex(deps.stateFilePath);
    throwIfQuarantined(readResult);
    const existing = findByIdempotencyKey(readResult.index, idempotencyKey);
    if (existing && !isTerminalStatus(existing.status)) {
      throwAppError(
        'CURSOR_DUPLICATE_LAUNCH',
        `an operation with idempotency key "${idempotencyKey}" is already in flight (status: ${existing.status}).`
      );
    }

    const localPending = countLocalPendingReservationsForRepo(
      readResult.index,
      repoUrl
    );
    if (remoteActive + localPending >= maxActive) {
      throwAppError(
        'CURSOR_CONCURRENCY_LIMIT',
        `${remoteActive + localPending} active agent slot(s) already reserved or running for ${repoUrl} (max-active=${maxActive}).`
      );
    }

    await upsertRecordUnderLock(deps.stateFilePath, reservation);
  });

  // Keep the confirmed IDs for reconciliation if the local update fails.
  let handle: AdapterAgentHandle | undefined;
  let accepted: SendReceipt | undefined;
  try {
    handle = await deps.adapter.createAgent({
      repoUrl,
      autoCreatePR: args.autoCreatePr,
      idempotencyKey,
      ...(startingRef !== undefined ? { startingRef } : {}),
      ...(model !== undefined ? { model } : {}),
    });
    const run = await sendWithOutcomeTracking(
      handle,
      prompt,
      idempotencyKey,
      deps.clock,
      handle.agentId
    );
    accepted = sendReceipt(run);
    const canonicalAgentId = await resolveCanonicalAgentId(
      deps,
      handle.agentId,
      run,
      idempotencyKey
    );
    accepted = { ...accepted, agentId: canonicalAgentId };
    const branch = run.branches[0];
    await upsertRecord(deps.stateFilePath, {
      ...reservation,
      ...accepted,
      status: run.status,
      updatedAt: nowIso(deps),
      ...(branch?.branch !== undefined ? { targetBranch: branch.branch } : {}),
      ...(branch?.prUrl !== undefined ? { prUrl: branch.prUrl } : {}),
    });
    return {
      operation: 'delegate',
      idempotencyKey,
      agentId: canonicalAgentId,
      runId: run.id,
      status: run.status,
      repository: repoUrl,
      ...(run.requestId !== undefined ? { requestId: run.requestId } : {}),
      ...(startingRef !== undefined ? { startingRef } : {}),
      ...(branch?.branch !== undefined ? { targetBranch: branch.branch } : {}),
      ...(branch?.prUrl !== undefined ? { pullRequestUrl: branch.prUrl } : {}),
      ...(model !== undefined ? { model } : {}),
    };
  } catch (err) {
    // Only a definite refusal frees the key for a new launch.
    const failure = toAppError(err);
    const uncertain = failure.code === 'CURSOR_UNKNOWN_OUTCOME';
    const agentId =
      failure.runId !== undefined ? failure.agentId : handle?.agentId;
    try {
      await upsertRecord(deps.stateFilePath, {
        ...reservation,
        ...(accepted ?? (agentId !== undefined ? { agentId } : {})),
        ...(failure.runId !== undefined ? { runId: failure.runId } : {}),
        ...(uncertain && failure.requestId !== undefined
          ? { requestId: failure.requestId }
          : {}),
        status: accepted || uncertain ? 'unknown' : 'error',
        updatedAt: nowIso(deps),
      });
    } catch {
      return reportSendFailure(err, accepted, true);
    }
    return reportSendFailure(err, accepted, false);
  }
}

/**
 * The SDK's cloud Agent.create() mints a client-side PROVISIONAL agent id;
 * the server assigns the CANONICAL id when the first send() actually creates
 * the agent remotely. Live-verified 2026-08-22: Agent.get/getRun/list 404'd
 * the provisional id while the real agent existed under a different id.
 * Resolution order:
 *   1. the send() run's own agentId, when the server populated it with a
 *      usable id different from the provisional id;
 *   2. reconciliation through the cloud agent list by the
 *      metadata.yellowIdempotencyKey marker this CLI stamps on every agent
 *      it creates (live-verified to read back);
 *   3. never return the provisional id — it 404s on Agent.get/getRun/list.
 *      A failed reconciliation after a billable send() is CURSOR_UNKNOWN_OUTCOME
 *      so the caller reconciles via list metadata instead of persisting a dead id.
 *
 * CURSOR_UNKNOWN_OUTCOME is deliberately NOT a claim that the launch failed —
 * it is the "launched, but this CLI cannot name the agent" outcome, and its
 * recovery action is `status --reconcile` rather than "relaunch". Reporting
 * that is strictly better than returning ok:true with a provisional id that
 * every subsequent follow-up/cancel/status call would 404 on, so do not
 * "simplify" this into a best-effort fallback that persists the provisional id.
 */
async function resolveCanonicalAgentId(
  deps: RuntimeDeps,
  provisionalId: string,
  run: AdapterRun,
  idempotencyKey: string
): Promise<string> {
  // `status`, `cancel` and `follow-up` refuse an ID of any other shape.
  if (isAgentId(run.agentId) && run.agentId !== provisionalId) {
    return run.agentId;
  }
  try {
    let cursor: string | undefined;
    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      // includeArchived: reconciliation must still find an agent that was
      // archived between the send() and this sweep.
      const res = await deps.adapter.listAgents({
        includeArchived: true,
        ...(cursor !== undefined ? { cursor } : {}),
      });
      const match = res.items.find(
        (a) =>
          a.metadata['yellowIdempotencyKey'] === idempotencyKey &&
          isAgentId(a.agentId)
      );
      if (match !== undefined) return match.agentId;
      if (res.nextCursor === undefined) break;
      cursor = res.nextCursor;
    }
  } catch {
    // fall through to UNKNOWN_OUTCOME — provisional id is not usable
  }
  return throwAppError(
    'CURSOR_UNKNOWN_OUTCOME',
    'launch succeeded but the canonical agent id could not be resolved.'
  );
}

// ---------------------------------------------------------------------------
// follow-up
// ---------------------------------------------------------------------------

export interface FollowUpArgs {
  readonly agentId: string;
  readonly prompt: string;
  readonly yes: boolean;
  readonly idempotencyKey: string;
}

export interface FollowUpResult {
  readonly operation: 'follow-up';
  readonly idempotencyKey: string;
  readonly agentId: string;
  readonly runId?: string;
  readonly requestId?: string;
  readonly status?: string;
  readonly targetBranch?: string;
  readonly pullRequestUrl?: string;
}

/**
 * A follow-up sent with the key of an unresolved launch, or of another agent's
 * active one, would replace that record.
 */
function assertKeyNotReserved(
  index: AgentIndex,
  idempotencyKey: string,
  agentId: string
): void {
  const record = findByIdempotencyKey(index, idempotencyKey);
  if (record === undefined) return;
  const reserved =
    isUnresolved(record) ||
    (record.agentId !== agentId && !isTerminalStatus(record.status));
  if (!reserved) return;
  throwAppError(
    'CURSOR_DUPLICATE_LAUNCH',
    `idempotency key "${idempotencyKey}" belongs to another launch (status: ${record.status}); use a new key for the follow-up.`
  );
}

export async function followUp(
  deps: RuntimeDeps,
  args: FollowUpArgs
): Promise<FollowUpResult> {
  const agentId = validateAgentId(args.agentId);
  const prompt = validatePrompt(args.prompt);
  const idempotencyKey = validateIdempotencyKey(args.idempotencyKey);

  if (!args.yes) {
    throwAppError(
      'CURSOR_CONFIRMATION_REQUIRED',
      'follow-up requires --yes to confirm.'
    );
  }
  if (deps.env['YELLOW_REMOTE_AGENT_CONTEXT']) {
    throwAppError(
      'CURSOR_NESTED_DELEGATION',
      'refusing to send a follow-up from inside a remote agent run.'
    );
  }

  const info = await deps.adapter.getAgent(agentId);
  if (info.archived) {
    throwAppError(
      'CURSOR_INVALID_INPUT',
      `agent ${agentId} is archived; unarchive it before sending a follow-up.`
    );
  }

  assertKeyNotReserved(
    await readHealthyIndex(deps.stateFilePath),
    idempotencyKey,
    agentId
  );

  const handle = await deps.adapter.resumeAgent(agentId);
  const run = await sendWithOutcomeTracking(
    handle,
    prompt,
    idempotencyKey,
    deps.clock
  );
  const branch = run.branches[0];

  const accepted = sendReceipt(run, agentId);
  try {
    await withStateLock(deps.stateFilePath, async () => {
      const index = await readHealthyIndex(deps.stateFilePath);
      assertKeyNotReserved(index, idempotencyKey, agentId);
      // An unresolved launch keeps its own record. Its run and request IDs are
      // the only evidence that can settle it. Beside one, each follow-up also
      // keeps its own. Otherwise the agent has one record, which this updates.
      const records = recordsForAgent(index, agentId);
      const existing = records.some(isUnresolved)
        ? records.find((record) => record.idempotencyKey === idempotencyKey)
        : records[0];
      await upsertRecordUnderLock(deps.stateFilePath, {
        repository: info.repository ?? records[0]?.repository ?? '',
        idempotencyKey,
        createdAt: nowIso(deps),
        ...existing,
        ...accepted,
        status: run.status,
        updatedAt: nowIso(deps),
        ...(branch?.branch !== undefined
          ? { targetBranch: branch.branch }
          : {}),
        ...(branch?.prUrl !== undefined ? { prUrl: branch.prUrl } : {}),
      });
    });
  } catch (err) {
    return reportSendFailure(err, accepted, true);
  }

  return {
    operation: 'follow-up',
    idempotencyKey,
    agentId,
    runId: run.id,
    status: run.status,
    ...(run.requestId !== undefined ? { requestId: run.requestId } : {}),
    ...(branch?.branch !== undefined ? { targetBranch: branch.branch } : {}),
    ...(branch?.prUrl !== undefined ? { pullRequestUrl: branch.prUrl } : {}),
  };
}

// ---------------------------------------------------------------------------
// status
// ---------------------------------------------------------------------------

export interface StatusArgs {
  readonly agentId: string;
  readonly runId?: string;
  readonly reconcile: boolean;
}

export interface StatusResult {
  readonly operation: 'status';
  readonly agentId: string;
  readonly agentStatus?: string;
  readonly archived: boolean;
  readonly repository?: string;
  readonly run?: {
    readonly id: string;
    readonly status: string;
    readonly requestId?: string;
    readonly targetBranch?: string;
    readonly pullRequestUrl?: string;
    readonly result?: string;
    readonly errorMessage?: string;
  };
  readonly drift?: boolean;
}

export async function status(
  deps: RuntimeDeps,
  args: StatusArgs
): Promise<StatusResult> {
  const agentId = validateAgentId(args.agentId);
  const info = await deps.adapter.getAgent(agentId);

  let run: AdapterRun | undefined;
  if (args.runId !== undefined) {
    const runId = validateRunId(args.runId);
    run = await deps.adapter.getRun(runId, agentId);
  }

  let drift: boolean | undefined;
  await withStateLock(deps.stateFilePath, async () => {
    const index = await readHealthyIndex(deps.stateFilePath);
    // A send whose agent could not be named left a record without this agent ID.
    // Find it by key, or the write below would replace its run and request IDs.
    const agentKey = info.metadata['yellowIdempotencyKey'];
    const keyRecord =
      agentKey !== undefined
        ? findByIdempotencyKey(index, agentKey)
        : undefined;
    // A pending launch may still be writing its own record, or may have failed to
    // save its IDs. Only an explicit reconcile may replace it.
    // A reused key can lead to another agent's launch, which this must not
    // write to. An agent ID saved without a run can be the provisional one, so
    // only an explicit reconcile may match that launch to this agent.
    const otherAgent =
      keyRecord?.agentId !== undefined && keyRecord.agentId !== agentId;
    const launchRecord =
      (keyRecord?.status === 'pending-launch' && !args.reconcile) ||
      (otherAgent && (keyRecord.runId !== undefined || !args.reconcile))
        ? undefined
        : keyRecord;
    // A follow-up can have its own record beside an unresolved launch. Update the
    // record that names this run, or else the launch.
    const records = recordsForAgent(index, agentId);
    const localRecord =
      (run !== undefined
        ? [launchRecord, ...records].find((record) => record?.runId === run.id)
        : undefined) ??
      (otherAgent ? undefined : launchRecord) ??
      records.find(isUnresolved) ??
      records[0] ??
      launchRecord;
    const idempotencyKey =
      localRecord?.idempotencyKey ??
      (keyRecord === undefined ? agentKey : undefined);
    if (
      (args.reconcile || localRecord !== undefined) &&
      idempotencyKey !== undefined
    ) {
      // An uncertain launch keeps its key reserved. Agent status says nothing
      // about a recorded run, so only a known status of that run releases the
      // key. Without a usable run ID, wait for an explicit reconcile.
      const uncertain = localRecord?.status === 'unknown';
      const recordedRunId = localRecord?.runId;
      const reserved =
        uncertain &&
        (run?.status === 'unknown' ||
          (isRunId(recordedRunId)
            ? run?.id !== recordedRunId
            : !args.reconcile));
      const agentStatus = reserved
        ? 'unknown'
        : ((uncertain ? run?.status : undefined) ??
          info.status ??
          localRecord?.status ??
          'unknown');
      drift =
        localRecord !== undefined &&
        info.status !== undefined &&
        localRecord.status !== info.status;
      const branch = run?.branches[0];
      await upsertRecordUnderLock(deps.stateFilePath, {
        repository: info.repository ?? localRecord?.repository ?? '',
        createdAt: localRecord?.createdAt ?? nowIso(deps),
        ...localRecord,
        agentId: info.agentId,
        idempotencyKey,
        status: agentStatus,
        updatedAt: nowIso(deps),
        ...(run !== undefined && !reserved ? { runId: run.id } : {}),
        ...(branch?.branch !== undefined && !reserved
          ? { targetBranch: branch.branch }
          : {}),
        ...(branch?.prUrl !== undefined && !reserved
          ? { prUrl: branch.prUrl }
          : {}),
      });
    }
  });

  const branch = run?.branches[0];
  return {
    operation: 'status',
    agentId,
    archived: info.archived,
    ...(info.status !== undefined ? { agentStatus: info.status } : {}),
    ...(info.repository !== undefined ? { repository: info.repository } : {}),
    ...(run !== undefined
      ? {
          run: {
            id: run.id,
            status: run.status,
            ...(run.requestId !== undefined
              ? { requestId: run.requestId }
              : {}),
            ...(branch?.branch !== undefined
              ? { targetBranch: branch.branch }
              : {}),
            ...(branch?.prUrl !== undefined
              ? { pullRequestUrl: branch.prUrl }
              : {}),
            ...(run.result !== undefined ? { result: run.result } : {}),
            ...(run.errorMessage !== undefined
              ? { errorMessage: run.errorMessage }
              : {}),
          },
        }
      : {}),
    ...(drift !== undefined ? { drift } : {}),
  };
}

// ---------------------------------------------------------------------------
// list
// ---------------------------------------------------------------------------

export interface ListArgs {
  readonly cursor?: string;
  /**
   * Include archived agents. Off by default so `/cursor:archive` genuinely
   * hides an agent from the default listing, per that command's contract.
   * Requested service-side rather than filtered here: dropping archived rows
   * from an already-fetched page would yield an empty `items` alongside a
   * `nextCursor`, which reads as "no agents" to the caller.
   */
  readonly archived?: boolean;
}

export interface ListItem {
  readonly agentId: string;
  readonly name: string;
  readonly status?: string;
  readonly archived: boolean;
  readonly repository?: string;
  readonly localStatus?: string;
  readonly drift: boolean;
}

export interface ListResult {
  readonly operation: 'list';
  readonly items: readonly ListItem[];
  readonly nextCursor?: string;
}

export async function list(
  deps: RuntimeDeps,
  args: ListArgs
): Promise<ListResult> {
  const cursor = validateCursor(args.cursor);
  const result = await deps.adapter.listAgents({
    includeArchived: args.archived === true,
    ...(cursor !== undefined ? { cursor } : {}),
  });
  const index = await readHealthyIndex(deps.stateFilePath);

  const items = result.items.map((info) => {
    const idempotencyKey = info.metadata['yellowIdempotencyKey'];
    const local =
      idempotencyKey !== undefined
        ? findByIdempotencyKey(index, idempotencyKey)
        : findByAgentId(index, info.agentId);
    const drift =
      local !== undefined && local.status !== (info.status ?? local.status);
    return {
      agentId: info.agentId,
      name: info.name,
      archived: info.archived,
      drift,
      ...(info.status !== undefined ? { status: info.status } : {}),
      ...(info.repository !== undefined ? { repository: info.repository } : {}),
      ...(local !== undefined ? { localStatus: local.status } : {}),
    };
  });

  return {
    operation: 'list',
    items,
    ...(result.nextCursor !== undefined
      ? { nextCursor: result.nextCursor }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// cancel
// ---------------------------------------------------------------------------

export interface CancelArgs {
  readonly runId: string;
  readonly agentId: string;
  readonly yes: boolean;
}

export interface CancelResult {
  readonly operation: 'cancel';
  readonly agentId: string;
  readonly runId: string;
  readonly status: string;
  readonly alreadyTerminal: boolean;
}

export async function cancel(
  deps: RuntimeDeps,
  args: CancelArgs
): Promise<CancelResult> {
  const agentId = validateAgentId(args.agentId);
  const runId = validateRunId(args.runId);

  if (!args.yes) {
    throwAppError(
      'CURSOR_CONFIRMATION_REQUIRED',
      'cancel requires --yes to confirm.'
    );
  }

  const run = await deps.adapter.getRun(runId, agentId);
  if (TERMINAL_RUN_STATUSES.has(run.status)) {
    return {
      operation: 'cancel',
      agentId,
      runId,
      status: run.status,
      alreadyTerminal: true,
    };
  }

  await deps.adapter.cancelRun(runId, agentId);
  const after = await deps.adapter.getRun(runId, agentId);
  await touchLocalRecordsForAgent(deps, agentId, after.status, runId);
  return {
    operation: 'cancel',
    agentId,
    runId,
    status: after.status,
    alreadyTerminal: false,
  };
}

// ---------------------------------------------------------------------------
// archive / unarchive
// ---------------------------------------------------------------------------

export interface ArchiveArgs {
  readonly agentId: string;
  readonly yes: boolean;
  readonly force: boolean;
}

export interface ArchiveResult {
  readonly operation: 'archive' | 'unarchive';
  readonly agentId: string;
  readonly alreadyInState: boolean;
}

export async function archive(
  deps: RuntimeDeps,
  args: ArchiveArgs
): Promise<ArchiveResult> {
  const agentId = validateAgentId(args.agentId);
  if (!args.yes) {
    throwAppError(
      'CURSOR_CONFIRMATION_REQUIRED',
      'archive requires --yes to confirm.'
    );
  }

  const info = await deps.adapter.getAgent(agentId);
  if (info.archived) {
    return { operation: 'archive', agentId, alreadyInState: true };
  }
  if (info.status === 'running' && !args.force) {
    throwAppError(
      'CURSOR_AGENT_BUSY',
      `agent ${agentId} has an active run; pass --force to archive anyway.`
    );
  }

  await deps.adapter.archiveAgent(agentId);
  await touchLocalRecordsForAgent(deps, agentId, 'archived');
  return { operation: 'archive', agentId, alreadyInState: false };
}

export async function unarchive(
  deps: RuntimeDeps,
  args: { agentId: string; yes: boolean }
): Promise<ArchiveResult> {
  const agentId = validateAgentId(args.agentId);
  if (!args.yes) {
    throwAppError(
      'CURSOR_CONFIRMATION_REQUIRED',
      'unarchive requires --yes to confirm.'
    );
  }

  const info = await deps.adapter.getAgent(agentId);
  if (!info.archived) {
    return { operation: 'unarchive', agentId, alreadyInState: true };
  }

  await deps.adapter.unarchiveAgent(agentId);
  await touchLocalRecordsForAgent(deps, agentId, info.status ?? 'unknown');
  return { operation: 'unarchive', agentId, alreadyInState: false };
}

// ---------------------------------------------------------------------------
// artifacts
// ---------------------------------------------------------------------------

export interface ArtifactsArgs {
  readonly agentId: string;
  readonly download?: string;
  readonly out?: string;
}

export interface ArtifactsResult {
  readonly operation: 'artifacts';
  readonly agentId: string;
  readonly items?: readonly AdapterArtifact[];
  readonly downloaded?: {
    readonly remotePath: string;
    readonly localPath: string;
    readonly bytes: number;
  };
}

async function writeArtifactFile(
  downloadRoot: string,
  localPath: string,
  buffer: Buffer
): Promise<void> {
  await ensureContainedPathForWrite(downloadRoot, localPath);
  await fs.promises.writeFile(localPath, buffer, { mode: 0o600 });
}

export async function artifacts(
  deps: RuntimeDeps,
  args: ArtifactsArgs
): Promise<ArtifactsResult> {
  const agentId = validateAgentId(args.agentId);

  if (args.download === undefined) {
    const result = await deps.adapter.listArtifacts(agentId);
    if (!result.supported) {
      throwAppError('CURSOR_UNSUPPORTED_CAPABILITY', result.reason);
    }
    return { operation: 'artifacts', agentId, items: result.value };
  }

  if (args.out === undefined) {
    throwAppError(
      'CURSOR_INVALID_INPUT',
      '--download requires --out <local-path>'
    );
  }
  const remotePath = validateArtifactRemotePath(args.download);
  const downloadRoot = resolveArtifactDownloadDir(deps.dataDir);
  const localPath = resolveLocalOutPath(downloadRoot, args.out);
  const buffer = await deps.adapter.downloadArtifact(agentId, remotePath);
  await writeArtifactFile(downloadRoot, localPath, buffer);
  return {
    operation: 'artifacts',
    agentId,
    downloaded: { remotePath, localPath, bytes: buffer.length },
  };
}

// ---------------------------------------------------------------------------
// usage
// ---------------------------------------------------------------------------

export interface UsageArgs {
  readonly agentId: string;
}

export interface UsageResult {
  readonly operation: 'usage';
  readonly agentId: string;
  readonly usage: AdapterUsage;
}

export async function usage(
  deps: RuntimeDeps,
  args: UsageArgs
): Promise<UsageResult> {
  const agentId = validateAgentId(args.agentId);
  const result = await deps.adapter.getUsage(agentId);
  if (!result.supported) {
    throwAppError('CURSOR_UNSUPPORTED_CAPABILITY', result.reason);
  }
  return { operation: 'usage', agentId, usage: result.value };
}
