import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

const { measure } = createRequire(import.meta.url)(
  '../../scripts/research-provider-usage.js'
);
const assistant = (content: unknown) => ({
  type: 'assistant',
  message: { content },
});
const call = (id: string) => ({
  type: 'tool_use',
  name: 'mcp__exa__web_search_exa',
  id,
});
const result = (id: string, isError = false) => ({
  type: 'user',
  message: {
    content: [
      {
        type: 'tool_result',
        tool_use_id: id,
        content: 'ok',
        is_error: isError,
      },
    ],
  },
});
const jsonl = (rows: unknown[]) =>
  rows.map((row) => JSON.stringify(row)).join('\n');
const prompt = (uuid: string) => ({
  type: 'user',
  uuid,
  message: { content: '<command-name>/research:deep</command-name>' },
});

function transcript(name: string, rows: unknown[]) {
  const file = join(root, name + '.jsonl');
  writeFileSync(file, jsonl(rows));
  return file;
}

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'provider-usage-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function session(name: string, launchIds: string[], runId = 'request') {
  mkdirSync(join(root, name, 'subagents'), { recursive: true });
  const launches = launchIds.map((id) => ({
    type: 'tool_use',
    id,
    name: 'Agent',
    input: { subagent_type: 'yellow-research:research:research-conductor' },
  }));
  return transcript(name, [prompt(runId), assistant(launches)]);
}

function trace(name: string, launch: string, rows: unknown[]) {
  const file = join(root, name, 'subagents', 'agent-' + launch);
  writeFileSync(file + '.meta.json', JSON.stringify({ toolUseId: launch }));
  writeFileSync(file + '.jsonl', jsonl(rows));
}

it.each([false, true])(
  'joins lead outcomes across copied prompts (result first: %s)',
  async (resultFirst) => {
    const rejected = { permissionDecision: { decision: 'reject' } };
    const files = [
      transcript('uses', [
        prompt('same-run'),
        assistant(['ok', 'denied', 'conflict', 'failed', 'missing'].map(call)),
        result('conflict'),
      ]),
      transcript('outcomes', [
        prompt('same-run'),
        result('ok'),
        result('ok'),
        { ...result('denied'), ...rejected },
        { ...result('conflict'), ...rejected },
        result('failed', true),
        { ...result('missing'), isSidechain: true },
        result('unrelated'),
      ]),
    ];
    expect(await measure(resultFirst ? files.reverse() : files)).toMatchObject([
      {
        attemptedProviderCalls: { exa: 5 },
        providerCalls: { exa: 2 },
        failedProviderCalls: { exa: 1 },
        deniedProviderCalls: { exa: 1 },
        pendingProviderCalls: { exa: 2 },
      },
    ]);
  }
);

it.each([false, true])(
  'isolates copied lead IDs across typed runs and nested Skills (reverse: %s)',
  async (reverse) => {
    const skill = {
      type: 'tool_use',
      id: 'nested',
      name: 'Skill',
      input: { skill: 'flow:deepen-plan' },
    };
    const files = [
      transcript('first', [
        prompt('a'),
        assistant([call('same')]),
        prompt('b'),
        result('same'),
        assistant([call('parallel'), skill]),
        result('parallel'),
        assistant([call('same')]),
      ]),
      transcript('second', [
        prompt('a'),
        { ...result('same'), permissionDecision: { decision: 'reject' } },
        prompt('b'),
        assistant([call('same')]),
        assistant([skill]),
        { ...result('same'), permissionDecision: { decision: 'reject' } },
        result('other'),
      ]),
    ];
    expect(await measure(reverse ? files.reverse() : files)).toMatchObject([
      { providerCalls: { exa: 0 }, deniedProviderCalls: { exa: 1 } },
      { providerCalls: { exa: 2 } },
      {
        workflow: '/flow:deepen-plan',
        providerCalls: { exa: 0 },
        deniedProviderCalls: { exa: 1 },
      },
    ]);
  }
);

it.each([false, true])(
  'keeps the lead separate from each conductor launch (reverse: %s)',
  async (reverse) => {
    const files = [
      session('launches', ['a', 'b']),
      transcript('lead', [
        prompt('request'),
        assistant([call('shared'), call('lead-only')]),
      ]),
      transcript('outcomes', [
        prompt('request'),
        { ...result('shared'), permissionDecision: { decision: 'reject' } },
        result('child-only'),
      ]),
    ];
    trace('launches', 'a', [assistant([call('shared')]), result('shared')]);
    trace('launches', 'b', [
      assistant([call('shared'), call('child-only')]),
      result('lead-only'),
    ]);
    expect(await measure(reverse ? files.reverse() : files)).toMatchObject([
      {
        conductorLaunches: 2,
        tracedLaunches: 2,
        attemptedProviderCalls: { exa: 5 },
        providerCalls: { exa: 1 },
        deniedProviderCalls: { exa: 1 },
        pendingProviderCalls: { exa: 3 },
      },
    ]);
  }
);

it.each([false, true])(
  'joins split and conflicting outcomes for one launch (result first: %s)',
  async (resultFirst) => {
    const files = [session('uses', ['a']), session('results', ['a'])];
    trace('uses', 'a', [
      assistant([call('ok'), call('denied'), call('conflict')]),
      result('conflict'),
    ]);
    const rejected = { permissionDecision: { decision: 'reject' } };
    trace('results', 'a', [
      result('ok'),
      { ...result('denied'), ...rejected },
      { ...result('conflict'), ...rejected },
      result('unrelated'),
    ]);
    expect(await measure(resultFirst ? files.reverse() : files)).toMatchObject([
      {
        conductorLaunches: 1,
        tracedLaunches: 1,
        attemptedProviderCalls: { exa: 3 },
        deniedProviderCalls: { exa: 1 },
        providerCalls: { exa: 1 },
        pendingProviderCalls: { exa: 1 },
      },
    ]);
  }
);

it('isolates reused IDs in distinct launches and workflow runs', async () => {
  const files = [session('one', ['a', 'b']), session('two', ['a'], 'next')];
  trace('one', 'a', [assistant([call('reused'), call('separate')])]);
  trace('one', 'b', [
    assistant([call('reused')]),
    result('reused'),
    result('separate'),
  ]);
  trace('two', 'a', [result('separate')]);
  expect(await measure(files)).toMatchObject([
    {
      conductorLaunches: 2,
      tracedLaunches: 2,
      attemptedProviderCalls: { exa: 3 },
      providerCalls: { exa: 1 },
      pendingProviderCalls: { exa: 2 },
    },
    {
      conductorLaunches: 1,
      tracedLaunches: 0,
      attemptedProviderCalls: null,
      providerCalls: null,
    },
  ]);
});

it.each([
  ['missing content', null],
  ['unusable content', 'truncated'],
  ['empty content', []],
  ['missing type', [{}]],
  ['missing name', [{ type: 'tool_use', id: 'lost' }]],
  ['invalid ID', [{ ...call('lost'), id: 8 }]],
  ['blank ID', [call(' ')]],
  ['invalid name', [{ ...call('lost'), name: [] }]],
])('keeps traced launches but flags main assistant %s', async (_, broken) => {
  const file = join(root, 'session.jsonl');
  const trace = join(root, 'session', 'subagents', 'agent-1');
  mkdirSync(join(root, 'session', 'subagents'), { recursive: true });
  writeFileSync(trace + '.meta.json', JSON.stringify({ toolUseId: 'launch' }));
  writeFileSync(
    trace + '.jsonl',
    jsonl([assistant([call('inner')]), result('inner')])
  );
  const launch = {
    type: 'tool_use',
    id: 'launch',
    name: 'Agent',
    input: { subagent_type: 'yellow-research:research:research-conductor' },
  };
  const mixed = Array.isArray(broken) && broken.length > 0;
  const direct = assistant([call('outer'), ...(mixed ? broken : []), launch]);
  writeFileSync(
    file,
    jsonl([
      prompt('request'),
      direct,
      result('outer'),
      ...(!mixed ? [assistant(broken)] : []),
    ])
  );
  const [row] = await measure([file]);
  expect(row).toMatchObject({
    mainTraceIncomplete: true,
    conductorLaunches: 1,
    tracedLaunches: 1,
    providerCalls: { exa: 2 },
    attemptedProviderCalls: { exa: 2 },
  });
  expect(row).not.toHaveProperty('pendingProviderCalls');
});
