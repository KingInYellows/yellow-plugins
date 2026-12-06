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

function workflow(name) {
  if (typeof name !== 'string') return null;
  const command =
    '/' + name.replace(/^\//, '').replace(/^yellow-research:/, '');
  return COMMANDS.includes(command) ? command : null;
}

function toolUses(record) {
  if (record.type !== 'assistant' || !Array.isArray(record.message?.content))
    return [];
  return record.message.content.filter((b) => b?.type === 'tool_use' && b.id);
}

// This exact launcher-supplied continuation resumes the same budgeted run.
const EXTENSION =
  'Continue the research workflow using the additional provider requests.';

async function countConductor(source, run, launch) {
  let hasAssistant = false;
  const invalid = await eachRecord(source, (record) => {
    if (record.type === 'assistant') hasAssistant = true;
    for (const tool of toolUses(record)) {
      const provider =
        tool.name === 'mcp__grep__searchGitHub'
          ? 'grep'
          : /^mcp__(?:plugin_yellow-research_)?(ceramic|deepwiki|exa|parallel|perplexity|tavily)__/.exec(
              tool.name
            )?.[1];
      if (provider) run.calls.set(tool.id, provider);
    }
  });
  if (invalid) run.damaged.add(launch);
  else if (hasAssistant) run.traced.add(launch);
}

async function measure(files) {
  const runs = new Map();
  const skills = new Map();
  for (const file of files) {
    let current;
    const launches = new Map();
    const sessionRuns = new Set();
    const start = (name, id) => {
      if (!name || !id) return null;
      // Resumed sessions can contain verbatim copies of earlier turns.
      if (!runs.has(id))
        runs.set(id, {
          name,
          matchingSkill: null,
          launches: new Set(),
          traced: new Set(),
          damaged: new Set(),
          calls: new Map(),
        });
      const run = runs.get(id);
      sessionRuns.add(run);
      return run;
    };
    const invalidMainRecords = await eachRecord(file, (record) => {
      const prompt = humanPrompt(record, workflow);
      if (prompt && userText(record.message.content)?.trim() !== EXTENSION)
        current = start(prompt.workflow, record.uuid);
      if (record.isSidechain) return;
      for (const tool of toolUses(record)) {
        if (tool.name === 'Skill') {
          const name = workflow(tool.input?.skill);
          if (name) {
            // A typed wrapper can dispatch its own Skill once. Further Skill
            // calls are separate invocations, even if their names repeat.
            const typedWrapper =
              current?.name === name &&
              current.matchingSkill === null &&
              current.launches.size === 0;
            current =
              skills.get(tool.id) ||
              (typedWrapper ? current : start(name, tool.id));
            current.matchingSkill = tool.id;
            skills.set(tool.id, current);
          }
        }
        if (
          current &&
          ['Agent', 'Task'].includes(tool.name) &&
          [
            'yellow-research:research:research-conductor',
            'yellow-research:research-conductor',
          ].includes(tool.input?.subagent_type)
        ) {
          current.launches.add(tool.id);
          launches.set(tool.id, current);
        }
      }
    });
    if (invalidMainRecords) {
      for (const run of sessionRuns) run.mainTraceIncomplete = true;
    }
    if (!launches.size) continue;
    const dir = path.join(file.slice(0, -6), 'subagents');
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !/^agent-[\w-]+\.meta\.json$/.test(entry.name))
        continue;
      let metadata;
      try {
        metadata = JSON.parse(
          await fs.promises.readFile(path.join(dir, entry.name), 'utf8')
        );
      } catch (error) {
        // Metadata can still be in flight. Its launch remains untraced.
        if (error instanceof SyntaxError || error.code === 'ENOENT') continue;
        throw error;
      }
      const run = launches.get(metadata?.toolUseId);
      if (!run) continue;
      const source = path.join(
        dir,
        entry.name.replace(/\.meta\.json$/, '.jsonl')
      );
      try {
        await countConductor(source, run, metadata.toolUseId);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }
  return [...runs.values()].map((run) => ({
    workflow: run.name,
    conductorLaunches: run.launches.size,
    tracedLaunches: run.traced.size,
    ...(run.mainTraceIncomplete && { mainTraceIncomplete: true }),
    ...(run.damaged.size && {
      damagedLaunches: [...run.damaged].filter((id) => !run.traced.has(id))
        .length,
    }),
    providerCalls:
      run.traced.size || run.calls.size
        ? Object.fromEntries(
            PROVIDERS.map((provider) => [
              provider,
              [...run.calls.values()].filter((p) => p === provider).length,
            ])
          )
        : null,
  }));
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
