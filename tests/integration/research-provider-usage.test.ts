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
const result = (id: string) => ({
  type: 'user',
  message: {
    content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }],
  },
});
const jsonl = (rows: unknown[]) =>
  rows.map((row) => JSON.stringify(row)).join('\n');

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'provider-usage-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function session(name: string, launchIds: string[], runId = 'request') {
  const file = join(root, name + '.jsonl');
  mkdirSync(join(root, name, 'subagents'), { recursive: true });
  const prompt = {
    type: 'user',
    uuid: runId,
    message: { content: '<command-name>/research:deep</command-name>' },
  };
  const launches = launchIds.map((id) => ({
    type: 'tool_use',
    id,
    name: 'Agent',
    input: { subagent_type: 'yellow-research:research:research-conductor' },
  }));
  writeFileSync(file, jsonl([prompt, assistant(launches)]));
  return file;
}

function trace(name: string, launch: string, rows: unknown[]) {
  const file = join(root, name, 'subagents', 'agent-' + launch);
  writeFileSync(file + '.meta.json', JSON.stringify({ toolUseId: launch }));
  writeFileSync(file + '.jsonl', jsonl(rows));
}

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
  const prompt = {
    type: 'user',
    uuid: 'request',
    message: { content: '<command-name>/research:deep</command-name>' },
  };
  const mixed = Array.isArray(broken) && broken.length > 0;
  const direct = assistant([call('outer'), ...(mixed ? broken : []), launch]);
  writeFileSync(
    file,
    jsonl([
      prompt,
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
