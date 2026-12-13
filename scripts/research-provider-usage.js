#!/usr/bin/env node
'use strict';

// Count provider tool requests without exporting their arguments or results.
// A conductor may outlive the main turn. Join it by tool use ID, never time.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  eachRecord,
  findSessionFiles,
  humanPrompt,
  userText,
} = require('./workflow-cost-baseline');

const PROVIDERS = [
  'ceramic',
  'deepwiki',
  'exa',
  'grep',
  'parallel',
  'perplexity',
  'tavily',
];
const COMMANDS = ['/research:deep', '/flow:deepen-plan'];
const AGENT_TYPES = [
  'yellow-research:research:research-conductor',
  'yellow-research:research-conductor',
];
const PROVIDER_RE =
  /^mcp__(?:plugin_yellow-research_)?(ceramic|deepwiki|exa|parallel|perplexity|tavily)__/;
const CONNECTOR_RE = /^mcp__claude_ai_(Exa|Tavily)__/;
// Older transcripts lack permissionDecision. Match only the host prefix,
// never a provider's own "permission denied" explanation.
const LEGACY_DENIAL_RE =
  /^\s*PreToolUse(?::mcp__\S+ hook error:|: Provider request (?:limit reached|budget is unavailable)\.| hook denied tool call\b)/i;

// This exact launcher-supplied continuation resumes the same budgeted run.
const EXTENSION =
  'Continue the research workflow using the additional provider requests.';

function workflow(name) {
  if (typeof name !== 'string') return null;
  const normalized = name.replace(/^\//, '').replace(/^yellow-research:/, '');
  const command = '/' + normalized;
  return COMMANDS.includes(command) ? command : null;
}

function providerForTool(name) {
  if (name === 'mcp__grep__searchGitHub') return 'grep';
  if (typeof name !== 'string') return null;
  const match = PROVIDER_RE.exec(name) || CONNECTOR_RE.exec(name);
  return match ? match[1].toLowerCase() : null;
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((item) => (item && typeof item.text === 'string' ? item.text : ''))
    .join('\n');
}

function validContentBlocks(record) {
  if (!record || !record.message) return null;
  const content = record.message.content;
  return Array.isArray(content) ? content : null;
}

function usableAssistantBlocks(record, state) {
  const blocks = validContentBlocks(record) ?? [];
  const nonempty = (s) => typeof s === 'string' && !!s.trim();
  const valid = blocks.filter(
    (block) =>
      nonempty(block?.type) &&
      (block.type !== 'tool_use' ||
        (nonempty(block.id) && nonempty(block.name)))
  );
  if (!valid.length || valid.length !== blocks.length) state.malformed = true;
  return valid;
}

function recordProvider(evidence, id, provider) {
  // A disputed identity stays disputed, even after another matching copy.
  const previous = evidence.calls.get(id);
  if (provider === null || (previous !== undefined && previous !== provider)) {
    evidence.damaged = true;
    evidence.calls.set(id, null);
  } else {
    evidence.calls.set(id, provider);
  }
}

function recordAssistantBlocks(blocks, run) {
  for (const block of blocks) {
    if (!block || block.type !== 'tool_use' || !block.id) continue;
    const provider = providerForTool(block.name);
    if (provider) recordProvider(run, block.id, provider);
  }
}

function resultMetadata(record, result, single) {
  // JSONL records use camelCase. Stream events carry per-tool metadata.
  const meta = Array.isArray(record.tool_result_meta)
    ? record.tool_result_meta.find((item) => item?.id === result.tool_use_id)
    : null;
  const direct = single ? record : {};
  return {
    decision:
      meta?.permission_decision?.decision ??
      direct.permissionDecision?.decision,
    notExecuted: meta?.non_execution_kind || direct.toolDenialKind,
  };
}

function resultOutcome(record, result, single) {
  const { decision, notExecuted } = resultMetadata(record, result, single);
  if (decision === 'reject' || notExecuted) return 'denied';
  if (result.is_error !== true) return 'success';
  if (decision === 'accept') return 'error';
  return LEGACY_DENIAL_RE.test(contentText(result.content))
    ? 'denied'
    : 'error';
}

function recordOutcome(evidence, id, outcome) {
  const previous = evidence.outcomes.get(id);
  // Contradictory copies are inconclusive, regardless of read order.
  evidence.outcomes.set(
    id,
    previous && previous !== outcome ? 'pending' : outcome
  );
}

function recordUserBlocks(record, blocks, owner) {
  const results = blocks.filter((block) => block?.type === 'tool_result');
  for (const block of results) {
    const id = block.tool_use_id;
    if (typeof id !== 'string' || !id.trim()) continue;
    const evidence = owner(id);
    const outcome = resultOutcome(record, block, results.length === 1);
    recordOutcome(evidence, id, outcome);
  }
}

function inspectConductorRecord(record, evidence, state) {
  if (record.type === 'assistant') {
    const blocks = usableAssistantBlocks(record, state);
    if (blocks.length) state.validAssistant = true;
    recordAssistantBlocks(blocks, evidence);
    return;
  }
  if (record.type === 'user') {
    const blocks = validContentBlocks(record);
    if (blocks) recordUserBlocks(record, blocks, () => evidence);
  }
}

async function countConductor(source, run, launch) {
  const state = { validAssistant: false, malformed: false };
  const evidence = run.launches.get(launch);
  const complete = await eachRecord(source, (record) =>
    inspectConductorRecord(record, evidence, state)
  );
  // A clean fragment cannot prove it covers a damaged part of a copy.
  if (!complete || state.malformed) evidence.damaged = true;
  else if (state.validAssistant) evidence.traced = true;
}

function getOrCreateRun(state, key, name) {
  // Resumed sessions can contain verbatim copies of earlier turns.
  if (!state.runs.has(key)) {
    state.runs.set(key, {
      name,
      launches: new Map(),
      calls: new Map(),
      outcomes: new Map(),
    });
  }
  const run = state.runs.get(key);
  state.sessionRuns.add(run);
  return run;
}

function selectOrStartSkillRun(key, name, state) {
  if (state.skills.has(key)) return state.skills.get(key);
  // Only this transcript's sequence determines whether the Skill belongs
  // to the typed prompt. Other copies may already have supplied launches.
  if (state.canMatchSkill && state.current?.name === name) {
    if (!state.current.typed) return state.current;
    if (!state.owners.has(key)) state.owners.set(key, new Set());
    state.owners.get(key).add(state.current);
    return state.current;
  }
  return getOrCreateRun(state, key, name);
}

function handleSkillTool(tool, state) {
  const name = workflow(tool.input?.skill);
  if (!name) return;
  const key = JSON.stringify(['skill', name, tool.id]);
  const run = selectOrStartSkillRun(key, name, state);
  state.current = run;
  state.lastResearch = run;
  state.canMatchSkill = false;
  state.skills.set(key, run);
}

function isConductorLaunch(tool) {
  if (tool.name !== 'Agent' && tool.name !== 'Task') return false;
  return AGENT_TYPES.includes(tool.input?.subagent_type);
}

function handleMainToolUse(tool, state) {
  if (tool.name === 'Skill') {
    handleSkillTool(tool, state);
    return;
  }
  if (state.current && isConductorLaunch(tool)) {
    const launches = state.current.launches;
    if (!launches.has(tool.id)) {
      launches.set(tool.id, { calls: new Map(), outcomes: new Map() });
    }
    state.launches.set(tool.id, state.current);
    state.canMatchSkill = false;
  }
  // A lead may issue a direct request, e.g. after a failed conductor.
  if (state.current && providerForTool(tool.name)) {
    recordAssistantBlocks([tool], state.current);
    state.direct.set(tool.id, state.current);
  }
}

function maybeStartPromptRun(record, state) {
  const prompt = humanPrompt(record, workflow);
  if (!prompt) return;
  state.direct.clear();
  state.skills.clear();
  state.canMatchSkill = true;
  if (userText(record.message.content)?.trim() === EXTENSION) {
    state.current = state.lastResearch;
    return;
  }
  const name = prompt.workflow;
  state.current =
    name && record.uuid
      ? getOrCreateRun(
          state,
          JSON.stringify(['prompt', name, record.uuid]),
          name
        )
      : null;
  if (state.current) {
    state.current.typed = true;
    state.lastResearch = state.current;
  }
}

function scanAssistantBlocks(blocks, state) {
  for (const block of blocks) {
    if (block && block.type === 'tool_use' && block.id) {
      handleMainToolUse(block, state);
    }
  }
}

function handleMainRecord(record, state) {
  maybeStartPromptRun(record, state);
  if (record.isSidechain) return;
  if (record.type === 'assistant') {
    // A lead can request a provider and start a nested Skill together.
    // Keep the explicit owners of this batch without leaking reused IDs
    // into another turn.
    state.direct.clear();
    scanAssistantBlocks(usableAssistantBlocks(record, state), state);
  }
  if (record.type === 'user' && state.current) {
    const blocks = validContentBlocks(record);
    // A copied prompt can contain only the lead's result. Keep it on that
    // run even if the tool use appears later or in another transcript.
    if (blocks) {
      recordUserBlocks(
        record,
        blocks,
        (id) => state.direct.get(id) ?? state.current
      );
    }
  }
}

async function readSubagentMeta(metaPath) {
  try {
    return JSON.parse(await fs.promises.readFile(metaPath, 'utf8'));
  } catch (error) {
    // Metadata can still be in flight. Its launch remains untraced.
    if (error instanceof SyntaxError || error.code === 'ENOENT') return null;
    throw error;
  }
}

async function processSubagentMeta(dir, filename, launches) {
  const metadata = await readSubagentMeta(path.join(dir, filename));
  const run = launches.get(metadata?.toolUseId);
  if (!run) return;
  const source = path.join(dir, filename.replace(/\.meta\.json$/, '.jsonl'));
  try {
    await countConductor(source, run, metadata.toolUseId);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function readSubagentDir(dir) {
  try {
    return await fs.promises.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function attributeSessionConductors(file, launches) {
  if (!launches.size) return;
  const dir = path.join(file.slice(0, -6), 'subagents');
  for (const entry of await readSubagentDir(dir)) {
    if (entry.isFile() && /^agent-[\w-]+\.meta\.json$/.test(entry.name)) {
      await processSubagentMeta(dir, entry.name, launches);
    }
  }
}

// Join each lead and each launch separately after reading every copy.
// A result alone is never evidence of a provider call, even if another
// run or launch reused its ID.
function* providerAttempts(run) {
  for (const evidence of [run, ...run.launches.values()]) {
    for (const [id, provider] of evidence.calls) {
      if (provider === null) continue;
      yield [provider, evidence.outcomes.get(id) ?? 'pending'];
    }
  }
}

function countByProvider(attempts, ...include) {
  if (!attempts) return null;
  const counts = Object.fromEntries(PROVIDERS.map((p) => [p, 0]));
  for (const [provider, outcome] of attempts) {
    if (!include.length || include.includes(outcome)) {
      counts[provider] += 1;
    }
  }
  return counts;
}

function launchCoverage(run) {
  let traced = 0;
  let damaged = 0;
  for (const launch of run.launches.values()) {
    if (launch.damaged) damaged++;
    else if (launch.traced) traced++;
  }
  return { traced, damaged };
}

function formatRunRow(run) {
  const { traced, damaged } = launchCoverage(run);
  const attempts = [...providerAttempts(run)];
  const measured = traced || attempts.length ? attempts : null;
  const details = {};
  for (const [name, outcome] of [
    ['deniedProviderCalls', 'denied'],
    ['pendingProviderCalls', 'pending'],
    ['failedProviderCalls', 'error'],
  ]) {
    const counts = countByProvider(measured, outcome);
    if (counts && Object.values(counts).some(Boolean)) details[name] = counts;
  }
  return {
    workflow: run.name,
    conductorLaunches: run.launches.size,
    tracedLaunches: traced,
    ...(run.damaged && { mainTraceIncomplete: true }),
    ...(damaged > 0 && { damagedLaunches: damaged }),
    attemptedProviderCalls: countByProvider(measured),
    ...details,
    providerCalls: countByProvider(measured, 'success', 'error'),
  };
}

function mergeEvidence(target, source) {
  target.damaged ||= source.damaged;
  target.traced ||= source.traced;
  for (const [id, provider] of source.calls)
    recordProvider(target, id, provider);
  for (const [id, outcome] of source.outcomes)
    recordOutcome(target, id, outcome);
}

// A fragment can start at a Skill with its typed prompt missing. Require
// an explicit match in another copy before folding it into a prompt.
function joinSkillCopies(runs, owners) {
  for (const [key, matches] of owners) {
    const copy = runs.get(key);
    if (!copy) continue;
    runs.delete(key);
    if (matches.size !== 1) {
      for (const run of matches) run.damaged = true;
      continue;
    }
    const [run] = matches;
    mergeEvidence(run, copy);
    for (const [id, launch] of copy.launches) {
      if (run.launches.has(id)) mergeEvidence(run.launches.get(id), launch);
      else run.launches.set(id, launch);
    }
  }
}

async function measure(files) {
  const runs = new Map();
  const owners = new Map();
  for (const file of files) {
    const state = {
      runs,
      owners,
      skills: new Map(),
      current: null,
      lastResearch: null,
      canMatchSkill: false,
      malformed: false,
      direct: new Map(),
      launches: new Map(),
      sessionRuns: new Set(),
    };
    const completeMain = await eachRecord(file, (record) =>
      handleMainRecord(record, state)
    );
    if (!completeMain || state.malformed) {
      for (const run of state.sessionRuns) run.damaged = true;
    }
    await attributeSessionConductors(file, state.launches);
  }
  joinSkillCopies(runs, owners);
  return [...runs.values()].map(formatRunRow);
}

if (require.main === module) {
  const [
    dir = path.join(
      process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
      'projects'
    ),
    ...filters
  ] = process.argv.slice(2);
  measure(findSessionFiles(dir, filters))
    .then((result) =>
      process.stdout.write(JSON.stringify(result, null, 2) + '\n')
    )
    .catch((error) => {
      process.stderr.write(error.message + '\n');
      process.exitCode = 1;
    });
}
module.exports = { measure };
