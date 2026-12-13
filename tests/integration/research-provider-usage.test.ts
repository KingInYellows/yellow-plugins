import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

const { measure } = createRequire(import.meta.url)(
  '../../scripts/research-provider-usage.js'
);
const assistant = (content: unknown, id?: string) => ({
  type: 'assistant',
  message: { id, content },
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

const skill = {
  type: 'tool_use',
  id: 'matching',
  name: 'Skill',
  input: { skill: 'research:deep' },
};
const researchSkill = assistant([skill]);
const conductor = (id: string) => ({
  type: 'tool_use',
  id,
  name: 'Agent',
  input: { subagent_type: 'yellow-research:research:research-conductor' },
});

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'provider-usage-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function session(
  name: string,
  launchIds: string[],
  runId: string | null = 'request',
  lead: unknown[] = []
) {
  const launches = launchIds.map(conductor);
  return transcript(name, [
    ...(runId ? [prompt(runId)] : []),
    ...lead,
    assistant(launches),
  ]);
}

function trace(name: string, launch: string, rows: unknown[], torn = false) {
  mkdirSync(join(root, name, 'subagents'), { recursive: true });
  const file = join(root, name, 'subagents', 'agent-' + launch);
  writeFileSync(file + '.meta.json', JSON.stringify({ toolUseId: launch }));
  writeFileSync(file + '.jsonl', jsonl(rows) + (torn ? '\n{' : ''));
}

it.each([
  { split: false, skillFirst: false },
  { split: false, skillFirst: true },
  { split: true, skillFirst: false },
  { split: true, skillFirst: true },
])(
  'binds the whole response to its workflow (split $split, Skill first $skillFirst)',
  async ({ split, skillFirst }) => {
    for (const mode of ['typed', 'untyped', 'nested']) {
      const nested = mode === 'nested';
      const selected = nested
        ? { ...skill, input: { skill: 'flow:deepen-plan' } }
        : skill;
      const tools = [conductor('child'), call('direct'), selected];
      if (skillFirst) tools.reverse();
      const response = split
        ? tools.map((tool) => assistant([tool], 'one'))
        : [assistant(tools, 'one')];
      const file = transcript(mode, [
        ...(mode === 'untyped' ? [] : [prompt(mode)]),
        ...response,
        result('direct'),
      ]);
      trace(mode, 'child', [assistant([call('inner')]), result('inner')]);
      const rows = await measure([file]);
      expect(rows).toMatchObject([
        ...(nested
          ? [
              {
                workflow: '/research:deep',
                conductorLaunches: 0,
                providerCalls: { exa: 1 },
              },
            ]
          : []),
        {
          workflow: nested ? '/flow:deepen-plan' : '/research:deep',
          conductorLaunches: 1,
          tracedLaunches: 1,
          providerCalls: { exa: nested ? 1 : 2 },
        },
      ]);
      for (const row of rows) {
        expect(row).not.toHaveProperty('mainTraceIncomplete');
        expect(row).not.toHaveProperty('pendingProviderCalls');
      }
    }
  }
);

it('ends a response at another message, a result, a human prompt or EOF', async () => {
  const file = transcript('ends', [
    assistant([conductor('outside')], 'previous'),
    assistant([skill], 'current'),
    assistant([conductor('one')], 'current'),
    result('one'),
    assistant([{ ...skill, id: 'second' }], 'current'),
    assistant([conductor('two')], 'current'),
    prompt('next'),
    assistant([conductor('three')], 'current'),
  ]);
  for (const id of ['one', 'two', 'three'])
    trace('ends', id, [assistant([call(id)]), result(id)]);
  const rows = await measure([file]);
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    expect(row).toMatchObject({
      conductorLaunches: 1,
      tracedLaunches: 1,
      providerCalls: { exa: 1 },
    });
  }
});

it('does not give ambiguous launch metadata to the last nested owner', async () => {
  const file = transcript('collision', [
    prompt('parent'),
    assistant([conductor('reused')], 'first'),
    assistant([conductor('reused')], 'nested'),
    { ...assistant([skill]), isSidechain: true },
    assistant([{ ...skill, input: { skill: 'flow:deepen-plan' } }], 'nested'),
  ]);
  trace('collision', 'reused', [
    assistant([call('unknown')]),
    result('unknown'),
  ]);
  const rows = await measure([file]);
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    expect(row).toMatchObject({
      conductorLaunches: 1,
      tracedLaunches: 0,
      damagedLaunches: 1,
      providerCalls: null,
    });
  }
});

it.each([false, true])(
  'keeps non-provider conflicts when folding a Skill fragment (reverse: %s)',
  async (reverse) => {
    const uses = assistant([call('same')]);
    const other = [
      assistant([{ ...call('same'), name: 'Read' }]),
      result('same'),
    ];
    const typed = session('typed', ['a'], 'typed', [researchSkill, uses]);
    trace('typed', 'a', [uses]);
    const fragment = session('copy', ['a'], null, [researchSkill, ...other]);
    trace('copy', 'a', other);
    expect(
      await measure(reverse ? [fragment, typed] : [typed, fragment])
    ).toMatchObject([
      {
        mainTraceIncomplete: true,
        conductorLaunches: 1,
        tracedLaunches: 0,
        damagedLaunches: 1,
        attemptedProviderCalls: null,
        providerCalls: null,
      },
    ]);
  }
);

it.each([false, true])(
  'joins a Skill-only fragment only to an unambiguous typed owner (reverse: %s)',
  async (reverse) => {
    const typed = session('typed', ['launch'], 'a', [
      researchSkill,
      assistant([call('lead')]),
    ]);
    trace('typed', 'launch', [assistant([call('child')])]);
    const fragment = session('fragment', ['launch'], null, [
      researchSkill,
      result('lead'),
    ]);
    trace('fragment', 'launch', [result('child')]);
    const files = reverse ? [fragment, typed] : [typed, fragment];
    expect(await measure(files)).toMatchObject([
      { conductorLaunches: 1, tracedLaunches: 1, providerCalls: { exa: 2 } },
    ]);
    const other = transcript('other', [
      prompt('b'),
      researchSkill,
      assistant([call('lead')]),
    ]);
    expect(await measure([other, ...files])).toMatchObject([
      { mainTraceIncomplete: true, pendingProviderCalls: { exa: 1 } },
      { mainTraceIncomplete: true, pendingProviderCalls: { exa: 2 } },
    ]);
  }
);

it.each([false, true])(
  'matches a Skill from its own transcript even if a copy omitted it (reverse: %s)',
  async (reverse) => {
    const files = [
      session('short', ['a'], 'same', [result('lead')]),
      session('full', ['a'], 'same', [
        researchSkill,
        assistant([call('lead')]),
      ]),
    ];
    trace('short', 'a', [assistant([call('child')])]);
    trace('full', 'a', [assistant([call('child')]), result('child')]);
    expect(await measure(reverse ? files.reverse() : files)).toMatchObject([
      {
        conductorLaunches: 1,
        tracedLaunches: 1,
        attemptedProviderCalls: { exa: 2 },
        providerCalls: { exa: 2 },
      },
    ]);
  }
);

it.each([
  { other: 'mcp__tavily__tavily_search', reverse: false },
  { other: 'mcp__tavily__tavily_search', reverse: true },
  { other: 'Read', reverse: false },
  { other: 'Read', reverse: true },
])(
  'keeps conflicting provider IDs inconclusive for leads and conductors ($other, reverse $reverse)',
  async ({ other, reverse }) => {
    function rows(providerTool: string) {
      return [
        assistant([{ ...call('disputed'), name: providerTool }, call('known')]),
        ...(providerTool === other ? [result('disputed')] : []),
        result('known'),
      ];
    }
    const files = ['mcp__exa__web_search_exa', other].map((tool, i) => {
      const name = 'copy' + i;
      const file = session(name, ['a'], 'same', rows(tool));
      trace(name, 'a', rows(tool));
      return file;
    });
    if (reverse) files.reverse();
    // A third copy repeating the first identity cannot resolve a conflict.
    expect(await measure([...files, files[0]])).toMatchObject([
      {
        mainTraceIncomplete: true,
        tracedLaunches: 0,
        damagedLaunches: 1,
        attemptedProviderCalls: { exa: 2, tavily: 0 },
        providerCalls: { exa: 2, tavily: 0 },
      },
    ]);
  }
);

it('isolates unrelated non-provider IDs across launches and typed runs', async () => {
  const local = [
    assistant([{ ...call('shared'), name: 'Read' }]),
    result('shared'),
  ];
  const files = [
    session('one', ['local', 'real'], 'a', local),
    transcript('two', [prompt('b'), assistant([call('shared')])]),
  ];
  trace('one', 'local', local);
  trace('one', 'real', [assistant([call('shared')])]);
  const rows = await measure([...files, ...files]);
  expect(rows).toMatchObject([
    {
      tracedLaunches: 2,
      pendingProviderCalls: { exa: 1 },
      providerCalls: { exa: 0 },
    },
    { pendingProviderCalls: { exa: 1 }, providerCalls: { exa: 0 } },
  ]);
  for (const row of rows) expect(row).not.toHaveProperty('mainTraceIncomplete');
});

it.each([false, true])(
  'keeps damaged launches separate from clean launches across partial copies (reverse: %s)',
  async (reverse) => {
    const files = [session('clean', ['a', 'b']), session('torn', ['a'])];
    trace('clean', 'a', [assistant([{ type: 'text', text: 'Starting' }])]);
    trace('clean', 'b', [assistant([call('b')]), result('b')]);
    trace('torn', 'a', [assistant([call('a')]), result('a')], true);
    expect(await measure(reverse ? files.reverse() : files)).toMatchObject([
      {
        conductorLaunches: 2,
        tracedLaunches: 1,
        damagedLaunches: 1,
        attemptedProviderCalls: { exa: 2 },
        providerCalls: { exa: 2 },
      },
    ]);
  }
);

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
