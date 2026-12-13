#!/usr/bin/env node
'use strict';

/**
 * Per-workflow cost baseline (CLAUDE-302, roadmap R0.1).
 *
 * Reads Claude Code session transcripts and `claude -p --output-format json`
 * results after the fact and reports tokens, wall-clock duration and
 * API-equivalent cost per workflow run. It adds no hook and calls no model.
 *
 * Usage:
 *   node scripts/workflow-cost-baseline.js [--projects-dir <dir>]
 *        [--project <substring>]... [--since YYYY-MM-DD] [--until YYYY-MM-DD]
 *        [--headless <file-or-dir>]... [--pilot-workflows] [--json] [--runs]
 *
 * Method and limits: docs/research/workflow-cost-baseline.md.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

// Canonical workflow -> matcher for the names a transcript records. A typed
// command is recorded as `/yellow-review:review:resolve-pr`; a Skill tool call
// as `yellow-review:review:review-pr` or the bare `review:pr`.
const WORKFLOWS = [
  ['/review:pr', /(^|:)review:(review-)?pr$/],
  ['/review:resolve', /(^|:)review:resolve(-pr)?$/],
  ['/review:sweep', /(^|:)review:sweep$/],
  ['/flow:plan', /(^|:)flow:plan$/],
  ['/flow:work', /(^|:)flow:work$/],
];

// The four workflow-script pilots use their own reporting set so enabling
// measurement never changes attribution in the established five-workflow table.
const PILOT_WORKFLOWS = [
  ['/docs:review', /(^|:)docs:review$/],
  ['/debt:audit', /(^|:)debt:audit$/],
  ['/flow:plan', /(^|:)flow:plan$/],
  ['/council', /^(?:yellow-council:)?(?:council:)?council$/],
];

const PILOT_NAMES = new Set(PILOT_WORKFLOWS.map(([name]) => name));
const ALL_WORKFLOWS = [
  ...WORKFLOWS,
  ...PILOT_WORKFLOWS.filter(([name]) => !WORKFLOWS.some(([w]) => w === name)),
];

// USD per million tokens, from
// https://platform.claude.com/docs/en/about-claude/pricing (read 2026-11-11).
// Columns: base input, 5-minute cache write, 1-hour cache write, cache read,
// output.
const PRICES = {
  'claude-fable-5-2': [8, 10, 16, 0.2, 40],
  'claude-fable-5-1': [10, 12.5, 20, 0.25, 50],
  'claude-fable-5': [10, 12.5, 20, 1, 50],
  'claude-opus-5-5': [4, 5, 8, 0.2, 20],
  'claude-opus-5': [5, 6.25, 10, 0.5, 25],
  'claude-opus-4-8': [5, 6.25, 10, 0.5, 25],
  'claude-opus-4-7': [5, 6.25, 10, 0.5, 25],
  'claude-opus-4-6': [5, 6.25, 10, 0.5, 25],
  'claude-opus-4-5': [5, 6.25, 10, 0.5, 25],
  'claude-sonnet-5-5': [2, 2.5, 4, 0.1, 10],
  'claude-sonnet-5': [2, 2.5, 4, 0.2, 10],
  'claude-sonnet-4-6': [3, 3.75, 6, 0.3, 15],
  'claude-sonnet-4-5': [3, 3.75, 6, 0.3, 15],
  'claude-haiku-5-5': [0.1, 0.125, 0.2, 0.01, 0.5],
  'claude-haiku-4-5': [1, 1.25, 2, 0.1, 5],
};
// Claude Haiku 5.5 bills prompts over 100,000 tokens at a higher rate.
const HAIKU_55_LARGE_PROMPT = [0.5, 0.625, 1, 0.05, 2.5];
const HAIKU_55_LARGE_PROMPT_TOKENS = 100000;
// Fast mode is exactly twice the standard rate on the models that offer it.
const FAST_MODE_MULTIPLIER = 2;

function canonicalWorkflow(name, workflows = WORKFLOWS) {
  if (typeof name !== 'string') return null;
  const bare = name.trim().replace(/^\//, '');
  for (const [canonical, pattern] of workflows) {
    if (pattern.test(bare)) return canonical;
  }
  return null;
}

function normalizeModel(model) {
  return String(model || '')
    .replace(/\[1m\]$/, '')
    .replace(/-20\d{6}$/, '');
}

function emptyTokens() {
  return {
    input: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
    cacheWriteUnknownTtl: 0,
    cacheRead: 0,
    output: 0,
  };
}

function usageTokens(usage) {
  const cacheWrite5m = usage.cache_creation?.ephemeral_5m_input_tokens || 0;
  const cacheWrite1h = usage.cache_creation?.ephemeral_1h_input_tokens || 0;
  const total = usage.cache_creation_input_tokens || 0;
  return {
    input: usage.input_tokens || 0,
    cacheWrite5m,
    cacheWrite1h,
    cacheWriteUnknownTtl: Math.max(0, total - cacheWrite5m - cacheWrite1h),
    cacheRead: usage.cache_read_input_tokens || 0,
    output: usage.output_tokens || 0,
  };
}

// Preserve the historical total and cost estimate without inventing a TTL
// for one-sided or incomplete breakdowns in the measurement itself.
function pricedTokens({ cacheWriteUnknownTtl, ...tokens }) {
  return {
    ...tokens,
    cacheWrite5m: tokens.cacheWrite5m + cacheWriteUnknownTtl,
  };
}

/** API-equivalent USD for one response, or null when the model has no price. */
function usageCost(model, usage) {
  const id = normalizeModel(model);
  let price = PRICES[id];
  if (!price) return null;
  const t = pricedTokens(usageTokens(usage));
  if (id === 'claude-haiku-5-5') {
    const prompt = t.input + t.cacheWrite5m + t.cacheWrite1h + t.cacheRead;
    if (prompt > HAIKU_55_LARGE_PROMPT_TOKENS) price = HAIKU_55_LARGE_PROMPT;
  }
  const dollars =
    (t.input * price[0] +
      t.cacheWrite5m * price[1] +
      t.cacheWrite1h * price[2] +
      t.cacheRead * price[3] +
      t.output * price[4]) /
    1e6;
  return usage.speed === 'fast' ? dollars * FAST_MODE_MULTIPLIER : dollars;
}

function newBucket() {
  return {
    calls: 0,
    peakInput: 0,
    tokens: emptyTokens(),
    costUsd: 0,
    unpricedCalls: 0,
    models: {},
  };
}

function addUsage(bucket, model, usage) {
  const t = usageTokens(usage);
  for (const key of Object.keys(t)) bucket.tokens[key] += t[key];
  bucket.calls += 1;
  const id = normalizeModel(model);
  bucket.models[id] = (bucket.models[id] || 0) + 1;
  const cost = usageCost(model, usage);
  if (cost === null) bucket.unpricedCalls += 1;
  else bucket.costUsd += cost;
  bucket.peakInput = Math.max(
    bucket.peakInput,
    t.input +
      t.cacheWrite5m +
      t.cacheWrite1h +
      t.cacheWriteUnknownTtl +
      t.cacheRead
  );
}

function mergeBucket(into, from) {
  for (const key of Object.keys(from.tokens))
    into.tokens[key] += from.tokens[key];
  into.calls += from.calls;
  into.costUsd += from.costUsd;
  into.unpricedCalls += from.unpricedCalls;
  for (const [model, n] of Object.entries(from.models)) {
    into.models[model] = (into.models[model] || 0) + n;
  }
}

async function eachRecord(file, onRecord) {
  const lines = readline.createInterface({
    input: fs.createReadStream(file),
    crlfDelay: Infinity,
  });
  let complete = true;
  for await (const line of lines) {
    if (!line) continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      complete = false; // a torn final line in a live transcript
      continue;
    }
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      complete = false;
      continue;
    }
    onRecord(record);
  }
  return complete;
}

function userText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return null;
  if (content.some((block) => block && block.type === 'tool_result'))
    return null;
  return content
    .filter((block) => block && block.type === 'text')
    .map((block) => block.text || '')
    .join('\n');
}

// Harness-written user records that are not a person typing a new prompt.
const NON_PROMPT_PREFIX =
  /^<(task-notification|wake|local-command-stdout|local-command-caveat|bash-input|bash-stdout|bash-stderr|system-reminder)[ >]/;

function isMetaOrSidechain(record) {
  return Boolean(
    record.isSidechain || record.isMeta || record.isCompactSummary
  );
}

function isHumanUserRecord(record) {
  if (record.type !== 'user' || !record.message) return false;
  if (isMetaOrSidechain(record)) return false;
  return !record.origin || record.origin.kind === 'human';
}

/**
 * The human prompt in a user record: `{ workflow }` (null when the prompt is
 * not one of the tracked commands), or null when the record is a tool result,
 * injected skill body, notification or other harness-written entry.
 */
function humanPrompt(record, matchWorkflow = canonicalWorkflow) {
  if (!isHumanUserRecord(record)) return null;
  const text = userText(record.message.content);
  if (text === null) return null;
  const trimmed = text.trimStart();
  if (NON_PROMPT_PREFIX.test(trimmed)) return null;
  const command = trimmed.match(/<command-name>([^<]+)<\/command-name>/);
  return { workflow: command ? matchWorkflow(command[1]) : null };
}

/**
 * Split one main-session transcript into workflow runs. A run starts at a
 * typed tracked command, or at a Skill tool call for one when no run is open,
 * and ends at the next human prompt or the end of the transcript. A Skill
 * call for a different tracked workflow inside an open run starts a nested
 * run, which ends at the next nested run or with its parent; the parent's
 * totals include it.
 */
async function parseSession(file, seen, matchWorkflow) {
  const runs = [];
  const toolUseOwner = new Map();
  const externalToolUseIds = new Set();
  const turns = []; // [startMs, endMs] of every completed turn
  let open = null;
  let nested = null;
  let lastTs = null;
  function bindLaunch(id, owner) {
    if (owner) owner.pendingLaunches.add(id);
    if (typeof id !== 'string' || !id) return;
    if (owner) toolUseOwner.set(id, owner);
    else externalToolUseIds.add(id);
  }
  // The response being read. Its usage is charged when the next response,
  // a human prompt or the end of the file arrives, to the run that was open
  // at its last record, so the order of its content blocks does not matter.
  let pending = null;
  const flush = () => {
    if (pending && seen.pilotWorkflows) {
      // Skill may arrive after Agent in the same lead response. Both
      // the lead and every worker must use the final owner.
      for (const id of pending.launches) bindLaunch(id, pending.owner);
      if (pending.copied) {
        flagSharedLead(seen, pending);
        pending = null;
        return;
      }
      if (pending.id && pending.owner)
        seen.leadOwners.set(pending.id, pending.owner);
    }
    if (pending?.owner) {
      pending.owner.assistantRecords += 1;
      if (
        seen.pilotWorkflows &&
        (!pending.id ||
          pending.inconsistent ||
          usageKind(pending.usage) !== 'full')
      ) {
        pending.owner.missingUsage = true;
      }
      if (
        pending.id &&
        pending.usage &&
        !pending.inconsistent &&
        (!seen.pilotWorkflows || usageKind(pending.usage))
      ) {
        addUsage(pending.owner.lead, pending.model, pending.usage);
      }
    }
    pending = null;
  };

  const newRun = (record, workflow, trigger, ts, parent) => ({
    workflow,
    trigger,
    parent,
    children: [],
    sessionId: record.sessionId || path.basename(file, '.jsonl'),
    entrypoint: record.entrypoint || 'unknown',
    startTs: ts,
    endTs: ts,
    endedBy: 'eof',
    assistantRecords: 0,
    missingUsage: false,
    sharedLeadHistory: false,
    lead: newBucket(),
    subagents: newBucket(),
    partialSubagents: newBucket(),
    pendingLaunches: new Set(),
    failedLaunches: new Set(),
    missingTranscripts: 0,
    subagentCount: 0,
    copiedSubagentCalls: 0,
    sharedSubagentHistory: false,
    unmeasuredSubagents: 0,
  });
  const closeNested = (endTs, endedBy) => {
    if (!nested) return;
    nested.endTs = endTs === null ? nested.startTs : endTs;
    nested.endedBy = endedBy;
    runs.push(nested);
    nested = null;
  };
  const close = (endTs, endedBy) => {
    if (!open) return;
    closeNested(endTs, endedBy);
    open.endTs = endTs === null ? open.startTs : endTs;
    open.endedBy = endedBy;
    runs.push(open);
    open = null;
  };
  const start = (record, workflow, trigger, ts) => {
    open = newRun(record, workflow, trigger, ts, null);
  };

  const leadComplete = await eachRecord(file, (record) => {
    const ts = record.timestamp ? Date.parse(record.timestamp) : null;
    if (ts !== null && !Number.isNaN(ts)) lastTs = ts;

    if (record.type === 'system' && record.subtype === 'turn_duration') {
      if (lastTs !== null && record.durationMs >= 0)
        turns.push([lastTs - record.durationMs, lastTs]);
      return;
    }

    if (
      seen.pilotWorkflows &&
      !record.isSidechain &&
      record.type === 'user' &&
      Array.isArray(record.message?.content) &&
      record.message.content.some((part) => part?.type === 'tool_result')
    ) {
      // Finish the response before handling a failed dispatch.
      flush();
    }
    if (!record.isSidechain)
      recordSpawnErrors(record, (id) => toolUseOwner.get(id));
    const prompt = humanPrompt(record, matchWorkflow);
    if (prompt) {
      flush();
      close(lastTs, 'prompt');
      // A forked or resumed session copies earlier prompts into a new file.
      // The copy opens a run too: responses already counted are skipped by
      // message id, so it holds only what the new file added, and a copy
      // that added nothing has no responses and is dropped.
      if (prompt.workflow) start(record, prompt.workflow, 'typed', lastTs);
      return;
    }

    if (record.type !== 'assistant' || !record.message || record.isSidechain)
      return;
    const message = record.message;
    const blocks = Array.isArray(message.content) ? message.content : [];
    const launches = [];

    for (const block of blocks) {
      if (!block || block.type !== 'tool_use') continue;
      if (block.name === 'Skill') {
        const workflow = matchWorkflow(block.input && block.input.skill);
        if (workflow && !open) {
          start(record, workflow, 'model', lastTs);
        } else if (workflow && workflow !== open.workflow) {
          closeNested(lastTs, 'next-workflow');
          nested = newRun(record, workflow, 'nested', lastTs, open);
          open.children.push(nested);
        }
      }
      if (!isAgentLaunch(block)) continue;
      if (seen.pilotWorkflows) launches.push(block.id);
      else bindLaunch(block.id, nested || open);
    }
    // Count activity with its usage, after the last block has established
    // ownership. A later Skill block can move a response into a nested run.
    if (!seen.pilotWorkflows && (!message.usage || !message.id)) return;
    if (!message.usage && !blocks.length) return;
    const id =
      seen.pilotWorkflows && typeof message.id !== 'string' ? null : message.id;
    if (id && pending?.id === id) {
      pending.owner = nested || open || pending.owner;
      if (seen.pilotWorkflows) {
        pending.launches.push(...launches);
        updateLeadUsage(pending, message);
      }
      return;
    }
    flush();
    const copied = Boolean(id && seen.messageIds.has(id));
    if (copied && !seen.pilotWorkflows) return;
    if (id) seen.messageIds.add(id);
    pending = {
      id,
      copied,
      launches,
      model: message.model,
      usage: message.usage,
      owner: nested || open,
    };
  });

  flush();
  close(lastTs, 'eof');
  // Turn records can overlap (a turn that resumes while another is still
  // being timed), so merge them before measuring.
  turns.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last && turn[0] <= last[1]) last[1] = Math.max(last[1], turn[1]);
    else merged.push([...turn]);
  }
  for (const run of runs) {
    run.leadTranscriptComplete = leadComplete;
    run.activeMs = merged.reduce(
      (total, [from, to]) =>
        total +
        Math.max(0, Math.min(to, run.endTs) - Math.max(from, run.startTs)),
      0
    );
  }
  return { runs, toolUseOwner, externalToolUseIds };
}

// An Agent can disappear from an archive along with its metadata. Keep
// the launch until we can join its transcript. Other tools need no child.
function isAgentLaunch(block) {
  return block.name === 'Agent' || block.name === 'Task';
}

// A missing optional reviewer is a failed dispatch, distinct from lost
// accounting. A generic tool error may follow a real spawn and is insufficient.
function recordSpawnErrors(record, ownerOf) {
  if (record.type !== 'user' || !Array.isArray(record.message?.content)) return;
  for (const part of record.message.content) {
    if (
      part?.type !== 'tool_result' ||
      part.is_error !== true ||
      typeof part.content !== 'string' ||
      !/^(?:<tool_use_error>)?(?:agent not found|unknown subagent_type|agent type ['"]?[\w:.-]+['"]? not found)\b/i.test(
        part.content.trimStart()
      )
    )
      continue;
    const id = part.tool_use_id;
    const owner = ownerOf(id);
    if (id && owner?.pendingLaunches.delete(id)) owner.failedLaunches.add(id);
  }
}

function usageKind(usage) {
  if (!usage) return null;
  const total = usage.cache_creation_input_tokens;
  const five = usage.cache_creation?.ephemeral_5m_input_tokens;
  const hour = usage.cache_creation?.ephemeral_1h_input_tokens;
  const counters = [
    usage.input_tokens,
    usage.output_tokens,
    usage.cache_read_input_tokens,
    total,
  ];
  if (five !== undefined) counters.push(five);
  if (hour !== undefined) counters.push(hour);
  const recorded = counters.filter((n) => n !== undefined);
  if (
    !recorded.length ||
    recorded.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    (total !== undefined && total < (five ?? 0) + (hour ?? 0))
  )
    return null;
  return recorded.length === counters.length ? 'full' : 'partial';
}

// A copied session can contain only the tail of a run after deduplication.
// Exclude both owners from comparisons regardless of filename order.
function flagSharedLead(seen, pending) {
  if (pending.owner) pending.owner.sharedLeadHistory = true;
  const other = seen.leadOwners.get(pending.id);
  if (other) other.sharedLeadHistory = true;
  const child = seen.childOwners.get(pending.id);
  if (child) child.sharedSubagentHistory = true;
}

function conflictingUsage(previous, next) {
  return (
    previous.model !== next.model ||
    (previous.usage.speed === 'fast') !== (next.usage.speed === 'fast') ||
    JSON.stringify(usageTokens(previous.usage)) !==
      JSON.stringify(usageTokens(next.usage))
  );
}

// Split lead responses behave like child responses. Prefer a complete
// observation to a partial block, but never choose between conflicting totals.
function updateLeadUsage(pending, message) {
  const before = usageKind(pending.usage);
  const next = usageKind(message.usage);
  if (before === 'full') {
    if (next === 'full' && conflictingUsage(pending, message))
      pending.inconsistent = true;
  } else if (next === 'full' || (next && !before)) {
    pending.usage = message.usage;
    pending.model = message.model ?? pending.model;
  }
}

/** Keep only accounting fields. A later block can complete a split response. */
async function parseSubagent(file) {
  const toolUseIds = new Set();
  const launches = new Set();
  const failedLaunches = new Set();
  const nestedOwner = { pendingLaunches: launches, failedLaunches };
  const responses = new Map();
  const conflicts = new Set();
  let missingId = false;
  const complete = await eachRecord(file, (record) => {
    recordSpawnErrors(record, () => nestedOwner);
    if (record.type !== 'assistant') return;
    const { content, id, usage, model } = record.message || {};
    for (const block of Array.isArray(content) ? content : []) {
      if (block?.type !== 'tool_use' || !isAgentLaunch(block)) continue;
      launches.add(block.id);
      if (typeof block.id === 'string' && block.id) toolUseIds.add(block.id);
    }
    if (typeof id !== 'string' || !id) {
      missingId = true;
      return;
    }
    if (conflicts.has(id)) return;
    if (!responses.has(id)) responses.set(id, null);
    const kind = usageKind(usage);
    if (kind === 'full') {
      const previous = responses.get(id);
      if (
        previous &&
        !previous.partial &&
        conflictingUsage(previous, { model, usage })
      ) {
        // Repeated content blocks have no precedence. Neither conflicting
        // set of counters is reliable, including in the general estimate.
        conflicts.add(id);
        responses.set(id, null);
        return;
      }
      responses.set(id, { model, usage });
    } else if (!responses.get(id) && kind === 'partial') {
      // Sparse historical records contribute known counters only to the
      // general estimate. Never combine fields from different blocks.
      responses.set(id, { model, usage, partial: true });
    }
  });
  return {
    responses,
    toolUseIds,
    launches,
    failedLaunches,
    missingUsage:
      !complete ||
      missingId ||
      !responses.size ||
      [...responses.values()].some((response) => !response || response.partial),
  };
}

// Only an attributed workflow can claim a response. Unresolved archive
// copies and external jobs must not consume IDs needed by a later owner.
function chargeSubagent(owner, agent, seen) {
  owner.pendingLaunches.delete(agent.toolUseId);
  for (const id of agent.launches) owner.pendingLaunches.add(id);
  for (const id of agent.failedLaunches) owner.failedLaunches.add(id);
  let charged = false;
  for (const [id, response] of agent.responses) {
    if (!response) continue;
    if (response.partial) {
      // An attributable complete copy in a later session always wins.
      const previous = seen.partial.get(id);
      if (previous) {
        previous.owner.sharedSubagentHistory = true;
        owner.sharedSubagentHistory = true;
      } else {
        seen.partial.set(id, { owner, response });
      }
      continue;
    }
    if (seen.messageIds.has(id)) {
      owner.copiedSubagentCalls += 1;
      owner.sharedSubagentHistory = true;
      const lead = seen.leadOwners.get(id);
      if (lead) lead.sharedLeadHistory = true;
      const previous = seen.childOwners.get(id);
      if (previous) previous.sharedSubagentHistory = true;
      continue;
    }
    seen.messageIds.add(id);
    seen.childOwners.set(id, owner);
    addUsage(owner.subagents, response.model, response.usage);
    charged = true;
  }
  if (charged || agent.missingUsage) owner.subagentCount += 1;
  if (agent.missingUsage) owner.unmeasuredSubagents += 1;
}

function resolveAgentPass(agents, toolUseOwner, externalToolUseIds, seen) {
  let progressed = false;
  for (const agent of agents) {
    if (agent.done) continue;
    const owner = toolUseOwner.get(agent.toolUseId);
    if (owner) {
      chargeSubagent(owner, agent, seen);
      for (const id of agent.toolUseIds) toolUseOwner.set(id, owner);
    } else if (externalToolUseIds.has(agent.toolUseId)) {
      for (const id of agent.toolUseIds) externalToolUseIds.add(id);
    } else {
      continue;
    }
    agent.done = true;
    progressed = true;
  }
  return progressed;
}

function readMetaJson(metaPath, metadata) {
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') metadata.missing += 1;
    else if (error instanceof SyntaxError) metadata.invalid += 1;
    else metadata.unreadable += 1;
    return undefined;
  }
}

async function readSubagentEntries(dir, names, metadata) {
  const agents = [];
  const absent = [];
  const files = new Set(names);
  for (const name of names) {
    if (
      /^agent-.*\.meta\.json$/.test(name) &&
      !files.has(name.replace(/\.meta\.json$/, '.jsonl'))
    ) {
      absent.push(readMetaJson(path.join(dir, name), metadata)?.toolUseId);
    }
    if (!/^agent-.*\.jsonl$/.test(name)) continue;
    const meta = readMetaJson(
      path.join(dir, name.replace(/\.jsonl$/, '.meta.json')),
      metadata
    );
    if (meta === undefined) continue;
    if (typeof meta?.toolUseId !== 'string' || !meta.toolUseId) {
      metadata.invalid += 1;
      continue;
    }
    try {
      const parsed = await parseSubagent(path.join(dir, name));
      agents.push({ toolUseId: meta.toolUseId, ...parsed });
    } catch (error) {
      if (error.code === 'ENOENT') absent.push(meta.toolUseId);
      else if (error.syscall) metadata.unreadable += 1;
      else throw error;
    }
  }
  return { agents, absent };
}

/** Add each subagent's usage to the run whose tool call spawned it. */
async function attributeSubagents(
  sessionFile,
  toolUseOwner,
  externalToolUseIds,
  seen
) {
  const dir = path.join(sessionFile.replace(/\.jsonl$/, ''), 'subagents');
  const metadata = {
    missing: 0,
    missingTranscripts: 0,
    invalid: 0,
    unreadable: 0,
    unresolved: 0,
  };
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (error) {
    if (error.code !== 'ENOENT') metadata.unreadable += 1;
    return metadata;
  }
  const { agents, absent } = await readSubagentEntries(dir, names, metadata);
  // A subagent spawned by another subagent inherits that subagent's run, so
  // resolve until no new owner is found.
  while (resolveAgentPass(agents, toolUseOwner, externalToolUseIds, seen)) {
    // continue attributing nested subagents
  }
  metadata.unresolved = agents.filter((agent) => !agent.done).length;
  // A sidecar can identify its missing transcript's owner even when we
  // cannot recover the charge. Only unknown owners affect every workflow.
  for (const id of absent) {
    const owner = toolUseOwner.get(id);
    if (owner) owner.missingTranscripts += 1;
    else if (!externalToolUseIds.has(id)) metadata.missingTranscripts += 1;
  }
  return metadata;
}

function findSessionFiles(projectsDir, projectFilters) {
  const files = [];
  let projects;
  try {
    projects = fs.readdirSync(projectsDir, { withFileTypes: true });
  } catch (error) {
    throw new Error(
      `cannot read projects directory ${projectsDir}: ${error.message}`
    );
  }
  for (const [index, project] of projects.entries()) {
    if (!project.isDirectory()) continue;
    if (
      projectFilters.length &&
      !projectFilters.some((f) => project.name.includes(f))
    )
      continue;
    const dir = path.join(projectsDir, project.name);
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      // A partial project scan cannot represent the requested population.
      throw new Error(`cannot list project #${index + 1} (${error.code})`);
    }
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.jsonl'))
        files.push(path.join(dir, entry.name));
    }
  }
  return files.sort();
}

function summarizeRun(run, metadata) {
  const total = newBucket();
  const subagents = newBucket();
  let subagentCount = 0;
  let peakLeadInputTokens = null;
  let copiedSubagentCalls = 0;
  let unmeasuredSubagents = 0;
  let missingSubagentLaunches = 0;
  let missingSubagentTranscripts = 0;
  let failedSubagentLaunches = 0;
  let partialSubagentCalls = 0;
  let partialCostUsd = 0;
  for (const part of [run, ...run.children]) {
    mergeBucket(total, part.lead);
    mergeBucket(total, part.subagents);
    mergeBucket(total, part.partialSubagents);
    mergeBucket(subagents, part.subagents);
    partialSubagentCalls += part.partialSubagents.calls;
    partialCostUsd += part.partialSubagents.costUsd;
    missingSubagentLaunches += part.pendingLaunches.size;
    missingSubagentTranscripts += part.missingTranscripts;
    failedSubagentLaunches += part.failedLaunches.size;
    subagentCount += part.subagentCount;
    if (part.lead.calls) {
      peakLeadInputTokens = Math.max(
        peakLeadInputTokens ?? 0,
        part.lead.peakInput
      );
    }
    copiedSubagentCalls += part.copiedSubagentCalls;
    unmeasuredSubagents += part.unmeasuredSubagents;
  }
  const hasErrors =
    missingSubagentLaunches > 0 ||
    missingSubagentTranscripts > 0 ||
    Object.values(metadata).some((n) => n > 0);
  const subagentTtlExclusions = [];
  if (!run.leadTranscriptComplete)
    subagentTtlExclusions.push('incomplete-lead');
  if (hasErrors) subagentTtlExclusions.push('incomplete-attribution');
  if (failedSubagentLaunches) subagentTtlExclusions.push('failed-launch');
  if (!subagents.calls || unmeasuredSubagents)
    subagentTtlExclusions.push('no-usage');
  if (subagents.tokens.cacheWriteUnknownTtl)
    subagentTtlExclusions.push('unknown-ttl');
  if (subagents.unpricedCalls) subagentTtlExclusions.push('unpriced');
  return {
    workflow: run.workflow,
    trigger: run.trigger,
    parent: run.parent ? run.parent.workflow : null,
    sessionId: run.sessionId,
    entrypoint: run.entrypoint,
    start: new Date(run.startTs).toISOString(),
    endedBy: run.endedBy,
    wallSeconds: Math.round((run.endTs - run.startTs) / 1000),
    activeSeconds: Math.round(run.activeMs / 1000),
    nested: run.children.map((child) => child.workflow),
    peakLeadInputTokens,
    unmeasuredSubagents,
    unknownWriteTtl: total.tokens.cacheWriteUnknownTtl,
    subagentCount,
    missingSubagentLaunches,
    missingSubagentTranscripts,
    failedSubagentLaunches,
    partialSubagentCalls,
    copiedSubagentCalls,
    sharedLeadHistory: [run, ...run.children].some(
      (part) => part.sharedLeadHistory
    ),
    sharedSubagentHistory: [run, ...run.children].some(
      (part) => part.sharedSubagentHistory
    ),
    leadTranscriptComplete: run.leadTranscriptComplete,
    calls: total.calls,
    tokens: pricedTokens(total.tokens),
    costUsd: total.costUsd,
    subagentCostUsd: subagents.costUsd + partialCostUsd,
    subagentAttribution: {
      status: hasErrors ? 'metadata-incomplete' : 'no-metadata-errors',
      sessionMetadataErrors: metadata,
    },
    subagentTokens: subagents.calls ? subagents.tokens : null,
    subagentTtlExclusions,
    unpricedCalls: total.unpricedCalls,
    subagentUnpricedCalls: subagents.unpricedCalls,
    models: total.models,
  };
}

function pilotUsageIncomplete(run, summary) {
  // A workflow can legitimately have no workers. Use the specific loss
  // counters instead of treating a missing TTL sample as a lost workflow.
  return (
    summary.peakLeadInputTokens === null ||
    !summary.leadTranscriptComplete ||
    summary.subagentAttribution.status !== 'no-metadata-errors' ||
    summary.failedSubagentLaunches > 0 ||
    summary.sharedLeadHistory ||
    summary.sharedSubagentHistory ||
    summary.partialSubagentCalls > 0 ||
    summary.unpricedCalls > 0 ||
    summary.unmeasuredSubagents > 0 ||
    summary.unknownWriteTtl > 0 ||
    [run, ...run.children].some((part) => part.missingUsage)
  );
}

function collectMatchingSessionRuns(
  sessionRuns,
  metadata,
  since,
  until,
  out,
  pilotWorkflows
) {
  for (const run of sessionRuns) {
    if (since !== null && run.startTs < since) continue;
    if (until !== null && run.startTs >= until) continue;
    if (pilotWorkflows && !PILOT_NAMES.has(run.workflow)) continue;
    const summary = summarizeRun(run, metadata);
    if (pilotWorkflows) {
      summary.missingUsage = pilotUsageIncomplete(run, summary);
      if (
        !summary.calls &&
        ![run, ...run.children].some((part) => part.assistantRecords > 0)
      )
        continue;
    } else if (!summary.calls) {
      continue;
    }
    out.push(summary);
  }
}

async function collectRuns({
  projectsDir,
  projectFilters = [],
  since = null,
  until = null,
  pilotWorkflows = false,
}) {
  const workflows = pilotWorkflows ? ALL_WORKFLOWS : WORKFLOWS;
  const matchWorkflow = (name) => canonicalWorkflow(name, workflows);
  const seen = {
    pilotWorkflows,
    messageIds: new Set(),
    leadOwners: new Map(),
    childOwners: new Map(),
    partial: new Map(),
  };
  const sessions = [];
  for (const file of findSessionFiles(projectsDir, projectFilters)) {
    const {
      runs: sessionRuns,
      toolUseOwner,
      externalToolUseIds,
    } = await parseSession(file, seen, matchWorkflow);
    if (!sessionRuns.length) continue;
    const metadata = await attributeSubagents(
      file,
      toolUseOwner,
      externalToolUseIds,
      seen
    );
    sessions.push({ sessionRuns, metadata });
  }
  for (const [id, { owner, response }] of seen.partial) {
    if (seen.messageIds.has(id)) {
      owner.sharedSubagentHistory = true;
      const previous = seen.childOwners.get(id);
      if (previous) previous.sharedSubagentHistory = true;
    } else {
      addUsage(owner.partialSubagents, response.model, response.usage);
    }
  }
  // Filename order does not identify the original session. A later copy
  // also disqualifies the first owner from full-roster comparisons.
  const runs = [];
  for (const { sessionRuns, metadata } of sessions) {
    collectMatchingSessionRuns(
      sessionRuns,
      metadata,
      since,
      until,
      runs,
      pilotWorkflows
    );
  }
  return runs;
}

/** Nearest-rank percentile of a numeric list; null for an empty list. */
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))
  ];
}

function aggregate(runs, workflows = WORKFLOWS) {
  const rows = [];
  for (const [workflow, scope] of workflows.flatMap(([name]) => [
    [name, 'standalone'],
    [name, 'nested'],
  ])) {
    const group = runs.filter(
      (run) =>
        run.workflow === workflow &&
        (scope === 'nested') === (run.parent !== null)
    );
    if (scope === 'nested' && !group.length) continue;
    const measured = group.filter((run) => !run.missingUsage);
    const stat = (pick, sample = measured) => {
      const values = sample.map(pick);
      return {
        median: percentile(values, 0.5),
        p90: percentile(values, 0.9),
        max: percentile(values, 1),
      };
    };
    const totalCost = measured.reduce((sum, run) => sum + run.costUsd, 0);
    const subCost = measured.reduce((sum, run) => sum + run.subagentCostUsd, 0);
    const dates = group.map((run) => run.start).sort();
    rows.push({
      workflow,
      scope,
      runs: group.length,
      measuredRuns: measured.length,
      missingUsageRuns: group.length - measured.length,
      typed: group.filter((run) => run.trigger === 'typed').length,
      modelInvoked: group.filter((run) => run.trigger === 'model').length,
      headless: group.filter((run) => run.entrypoint !== 'cli').length,
      first: dates[0] || null,
      last: dates[dates.length - 1] || null,
      wallSeconds: stat((run) => run.wallSeconds, group),
      activeSeconds: stat((run) => run.activeSeconds, group),
      calls: stat((run) => run.calls),
      subagents: stat((run) => run.subagentCount),
      input: stat((run) => run.tokens.input),
      cacheWrite: stat(
        (run) => run.tokens.cacheWrite5m + run.tokens.cacheWrite1h
      ),
      cacheRead: stat((run) => run.tokens.cacheRead),
      output: stat((run) => run.tokens.output),
      costUsd: stat((run) => run.costUsd),
      totalCostUsd:
        !measured.length && (group.length || workflows === PILOT_WORKFLOWS)
          ? null
          : totalCost,
      subagentCostShare: totalCost > 0 ? subCost / totalCost : null,
      unpricedCalls: group.reduce((sum, run) => sum + run.unpricedCalls, 0),
      partialSubagentCalls: group.reduce(
        (sum, run) => sum + (run.partialSubagentCalls || 0),
        0
      ),
    });
  }
  return rows;
}

/**
 * Result objects of `claude -p --output-format json`, one row per file.
 */
function readHeadless(
  paths,
  warn = console.warn,
  { requirePaths = false } = {}
) {
  const files = [];
  for (const [index, target] of paths.entries()) {
    try {
      const stat = fs.statSync(target);
      if (stat.isDirectory()) {
        for (const name of fs.readdirSync(target).sort()) {
          if (/\.(json|jsonl)$/.test(name)) files.push(path.join(target, name));
        }
      } else {
        files.push(target);
      }
    } catch (error) {
      const reason = `headless path #${index + 1}: unavailable path (${error.code})`;
      if (requirePaths) throw new Error(reason);
      warn(`workflow-cost-baseline: ${reason}`);
    }
  }
  const rows = [];
  for (const [index, file] of files.entries()) {
    const label = `workflow-cost-baseline: headless input #${index + 1}`;
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      warn(`${label}: skipped unreadable file (${error.code})`);
      continue;
    }
    const candidates = [];
    try {
      const parsed = JSON.parse(text);
      candidates.push(...(Array.isArray(parsed) ? parsed : [parsed]));
    } catch {
      let invalid = 0;
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try {
          candidates.push(JSON.parse(line));
        } catch {
          invalid += 1;
        }
      }
      if (invalid) warn(`${label}: skipped ${invalid} non-JSON line(s)`);
    }
    const results = candidates.filter(
      (value) =>
        value &&
        typeof value === 'object' &&
        typeof value.total_cost_usd === 'number'
    );
    if (!results.length) {
      warn(`${label}: no priced results`);
      continue;
    }
    const tokens = emptyTokens();
    for (const result of results) {
      const t = usageTokens(result.usage || {});
      for (const key of Object.keys(t)) tokens[key] += t[key];
    }
    const sum = (pick) =>
      results.reduce((total, result) => total + (pick(result) || 0), 0);
    rows.push({
      label: path.basename(file).replace(/\.(json|jsonl)$/, ''),
      results: results.length,
      errors: results.filter((result) => result.is_error).length,
      turns: sum((result) => result.num_turns),
      durationSeconds: Math.round(sum((result) => result.duration_ms) / 1000),
      tokens: pricedTokens(tokens),
      costUsd: sum((result) => result.total_cost_usd),
    });
  }
  return rows;
}

function formatTokens(n) {
  if (n === null) return 'n/a';
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

function formatDuration(seconds) {
  if (seconds === null) return 'n/a';
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`;
  return `${seconds} s`;
}

function formatUsd(n) {
  return n === null ? 'n/a' : `$${n.toFixed(2)}`;
}

function renderMarkdown(rows, headless) {
  const out = [];
  out.push(
    '| Workflow | Runs | Active time (median / p90) | API calls | Subagents | Input | Cache write | Cache read | Output | Cost (median / p90 / max) | Subagent share |'
  );
  out.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const row of rows) {
    const name =
      row.scope === 'nested'
        ? `\`${row.workflow}\` inside another workflow`
        : `\`${row.workflow}\``;
    if (!row.runs) {
      out.push(
        `| ${name} | 0 | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |`
      );
      continue;
    }
    out.push(
      [
        `| ${name}`,
        row.missingUsageRuns
          ? `${row.runs} (${row.measuredRuns} measured, ${row.missingUsageRuns} missing usage)`
          : row.scope === 'nested'
            ? String(row.runs)
            : `${row.runs} (${row.typed} typed, ${row.modelInvoked} model)`,
        `${formatDuration(row.activeSeconds.median)} / ${formatDuration(row.activeSeconds.p90)}`,
        row.calls.median ?? 'n/a',
        row.subagents.median ?? 'n/a',
        formatTokens(row.input.median),
        formatTokens(row.cacheWrite.median),
        formatTokens(row.cacheRead.median),
        formatTokens(row.output.median),
        `${formatUsd(row.costUsd.median)} / ${formatUsd(row.costUsd.p90)} / ${formatUsd(row.costUsd.max)}`,
        row.subagentCostShare === null
          ? 'n/a'
          : `${Math.round(row.subagentCostShare * 100)}%`,
      ].join(' | ') + ' |'
    );
  }
  const unpriced = rows.reduce((sum, row) => sum + row.unpricedCalls, 0);
  if (rows.some((row) => row.partialSubagentCalls > 0)) {
    out.push('');
    out.push(
      'Some subagent responses have partial usage. Totals include only their recorded counters. Exclude these runs from cache lifetime comparisons.'
    );
  }
  if (unpriced) {
    out.push('');
    out.push(
      `Costs are incomplete: ${unpriced} response(s) came from a model with no listed price. Their tokens are counted; their cost is not.`
    );
  }
  if (headless.length) {
    out.push('');
    out.push(
      '| Headless run | Results | Errors | Turns | Duration | Input | Cache write | Cache read | Output | Reported cost |'
    );
    out.push('|---|---|---|---|---|---|---|---|---|---|');
    for (const row of headless) {
      out.push(
        [
          `| ${row.label}`,
          row.results,
          row.errors,
          row.turns,
          formatDuration(row.durationSeconds),
          formatTokens(row.tokens.input),
          formatTokens(row.tokens.cacheWrite5m + row.tokens.cacheWrite1h),
          formatTokens(row.tokens.cacheRead),
          formatTokens(row.tokens.output),
          formatUsd(row.costUsd),
        ].join(' | ') + ' |'
      );
    }
  }
  return out.join('\n');
}

function parseDate(value, flag) {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(value || '')
    ? Date.parse(`${value}T00:00:00Z`)
    : NaN;
  // Date.parse accepts some impossible dates by rolling them over.
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new Error(`${flag} needs a real YYYY-MM-DD date, got ${value}`);
  }
  return ms;
}

function parseArgs(argv) {
  const options = {
    projectsDir: path.join(
      process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
      'projects'
    ),
    projectsDirGiven: false,
    projectFilters: [],
    since: null,
    until: null,
    headless: [],
    json: false,
    runs: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[i];
    };
    if (arg === '--projects-dir') {
      options.projectsDir = value();
      options.projectsDirGiven = true;
    } else if (arg === '--project') options.projectFilters.push(value());
    else if (arg === '--since') options.since = parseDate(value(), arg);
    else if (arg === '--until') options.until = parseDate(value(), arg);
    else if (arg === '--headless') options.headless.push(value());
    else if (arg === '--json') options.json = true;
    else if (arg === '--runs') options.runs = true;
    else if (arg === '--pilot-workflows') options.pilotWorkflows = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

async function main(argv) {
  const options = parseArgs(argv);
  // A machine that only holds headless results has no transcript store. A
  // directory named with --projects-dir must still exist.
  const noTranscripts =
    options.headless.length > 0 &&
    !options.projectsDirGiven &&
    !fs.existsSync(options.projectsDir);
  const runs = noTranscripts ? [] : await collectRuns(options);
  const rows = aggregate(
    runs,
    options.pilotWorkflows ? PILOT_WORKFLOWS : WORKFLOWS
  );
  const headless = readHeadless(options.headless, console.warn, {
    requirePaths: true,
  });
  if (options.json) {
    const payload = { workflows: rows, headless };
    if (options.runs) payload.runs = runs;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${renderMarkdown(rows, headless)}\n`);
  if (options.runs) {
    for (const run of runs) {
      const usage = run.missingUsage
        ? 'usage unavailable'
        : `${run.calls} calls\t${run.subagentCount} subagents\t${formatUsd(run.costUsd)}`;
      process.stdout.write(
        `${run.workflow}\t${run.start}\t${run.trigger}\t${run.entrypoint}\t${formatDuration(run.activeSeconds)} active of ${formatDuration(run.wallSeconds)}\t${usage}\t${run.sessionId}\n`
      );
    }
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`workflow-cost-baseline: ${error.message}\n`);
    process.exit(1);
  });
}

module.exports = {
  PILOT_WORKFLOWS,
  aggregate,
  canonicalWorkflow,
  collectRuns,
  eachRecord,
  findSessionFiles,
  humanPrompt,
  percentile,
  readHeadless,
  renderMarkdown,
  usageCost,
  userText,
};
