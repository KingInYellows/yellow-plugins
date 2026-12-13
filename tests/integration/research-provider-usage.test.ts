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
