#!/usr/bin/env node
'use strict';

// Count provider tool requests without reading or exporting their arguments.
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
const DENIAL_RE =
  /PreToolUse|permission denied|Provider request (?:limit reached|budget is unavailable)/i;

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
  const match = PROVIDER_RE.exec(name || '');
  return match ? match[1] : null;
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

function recordAssistantBlocks(blocks, run) {
  for (const block of blocks) {
    if (!block || block.type !== 'tool_use' || !block.id) continue;
    const provider = providerForTool(block.name);
    if (provider) run.calls.set(block.id, provider);
  }
}

function recordUserBlocks(blocks, run) {
  for (const block of blocks) {
    if (!block || block.type !== 'tool_result' || !block.tool_use_id) continue;
    if (!block.is_error) continue;
    if (DENIAL_RE.test(contentText(block.content))) {
      run.denied.add(block.tool_use_id);
    }
  }
}

function inspectConductorRecord(record, run, state) {
  if (record.type === 'assistant') {
    const blocks = validContentBlocks(record);
    if (!blocks) {
      state.malformed = true;
      return;
    }
    state.validAssistant = true;
    recordAssistantBlocks(blocks, run);
    return;
  }
  if (record.type === 'user') {
    const blocks = validContentBlocks(record);
    if (blocks) recordUserBlocks(blocks, run);
  }
}

async function countConductor(source, run, launch) {
  const state = { validAssistant: false, malformed: false };
  const invalid = await eachRecord(source, (record) =>
    inspectConductorRecord(record, run, state)
  );
  if (invalid || state.malformed) run.damaged.add(launch);
  else if (state.validAssistant) run.traced.add(launch);
}

function getOrCreateRun(runs, sessionRuns, name, id) {
  if (!name || !id) return null;
  // Resumed sessions can contain verbatim copies of earlier turns.
  if (!runs.has(id)) {
    runs.set(id, {
      name,
      matchingSkill: null,
      launches: new Set(),
      traced: new Set(),
      damaged: new Set(),
      calls: new Map(),
      denied: new Set(),
    });
  }
  const run = runs.get(id);
  sessionRuns.add(run);
  return run;
}

function selectOrStartSkillRun(tool, name, state) {
  if (state.skills.has(tool.id)) return state.skills.get(tool.id);
  const reuseOpen =
    state.current?.name === name &&
    state.current.matchingSkill === null &&
    state.current.launches.size === 0;
  return reuseOpen
    ? state.current
    : getOrCreateRun(state.runs, state.sessionRuns, name, tool.id);
}

function handleSkillTool(tool, state) {
  const name = workflow(tool.input?.skill);
  if (!name) return;
  const run = selectOrStartSkillRun(tool, name, state);
  run.matchingSkill = tool.id;
  state.current = run;
  state.skills.set(tool.id, run);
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
    state.current.launches.add(tool.id);
    state.launches.set(tool.id, state.current);
  }
}

function maybeStartPromptRun(record, state) {
  const prompt = humanPrompt(record, workflow);
  if (!prompt || userText(record.message.content)?.trim() === EXTENSION) return;
  state.current = getOrCreateRun(
    state.runs,
    state.sessionRuns,
    prompt.workflow,
    record.uuid
  );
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
  const blocks = validContentBlocks(record);
  if (record.isSidechain || record.type !== 'assistant' || !blocks) return;
  scanAssistantBlocks(blocks, state);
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

function countByProvider(run, includeDenied) {
  if (!run.traced.size && !run.calls.size) return null;
  const counts = Object.fromEntries(PROVIDERS.map((p) => [p, 0]));
  for (const [id, provider] of run.calls.entries()) {
    const isDenied = run.denied.has(id);
    if (includeDenied === null || includeDenied === isDenied) {
      counts[provider] += 1;
    }
  }
  return counts;
}

function formatRunRow(run) {
  const deniedCount = [...run.calls.keys()].filter((id) =>
    run.denied.has(id)
  ).length;
  const damagedCount = [...run.damaged].filter(
    (id) => !run.traced.has(id)
  ).length;
  return {
    workflow: run.name,
    conductorLaunches: run.launches.size,
    tracedLaunches: run.traced.size,
    ...(run.mainTraceIncomplete && { mainTraceIncomplete: true }),
    ...(damagedCount > 0 && { damagedLaunches: damagedCount }),
    attemptedProviderCalls: countByProvider(run, null),
    ...(deniedCount > 0 && {
      deniedProviderCalls: countByProvider(run, true),
    }),
    providerCalls: countByProvider(run, false),
  };
}

async function measure(files) {
  const runs = new Map();
  const skills = new Map();
  for (const file of files) {
    const state = {
      runs,
      skills,
      current: null,
      launches: new Map(),
      sessionRuns: new Set(),
    };
    const invalidMain = await eachRecord(file, (record) =>
      handleMainRecord(record, state)
    );
    if (invalidMain) {
      for (const run of state.sessionRuns) run.mainTraceIncomplete = true;
    }
    await attributeSessionConductors(file, state.launches);
  }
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
