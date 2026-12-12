/**
 * scripts/workflow-cost-baseline.js against synthetic transcripts. The record
 * shapes copy what Claude Code 2.1.322 writes; no real session is read.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const baseline = createRequire(import.meta.url)(
  resolve(ROOT, 'scripts/workflow-cost-baseline.js')
);

type Usage = Record<string, unknown>;

let dir: string;
let clock: number;
let ids: number;

function at(minutes: number): string {
  return new Date(clock + minutes * 60_000).toISOString();
}

function typed(minute: number, text: string) {
  return {
    type: 'user',
    uuid: `u${(ids += 1)}`,
    timestamp: at(minute),
    entrypoint: 'cli',
    origin: { kind: 'human' },
    message: { role: 'user', content: text },
  };
}

function command(minute: number, name: string) {
  return typed(
    minute,
    `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>`
  );
}

function assistant(
  minute: number,
  id: string,
  usage: Usage,
  content: unknown[] = [{ type: 'text', text: 'ok' }],
  model = 'claude-opus-5-5'
) {
  return {
    type: 'assistant',
    timestamp: at(minute),
    entrypoint: 'cli',
    message: { id, model, role: 'assistant', content, usage },
  };
}

function toolUse(id: string, name: string, input: unknown) {
  return { type: 'tool_use', id, name, input };
}

function turn(minute: number, minutes: number) {
  return {
    type: 'system',
    subtype: 'turn_duration',
    timestamp: at(minute),
    durationMs: minutes * 60_000,
  };
}

function writeSession(name: string, records: unknown[]): string {
  const project = join(dir, '-home-user-repo');
  mkdirSync(project, { recursive: true });
  const file = join(project, `${name}.jsonl`);
  writeFileSync(file, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return file;
}

function writeSubagent(
  session: string,
  agent: string,
  toolUseId: string,
  records: unknown[]
) {
  const sub = join(dir, '-home-user-repo', session, 'subagents');
  mkdirSync(sub, { recursive: true });
  writeFileSync(
    join(sub, `agent-${agent}.jsonl`),
    records.map((r) => JSON.stringify(r)).join('\n') + '\n'
  );
  writeFileSync(
    join(sub, `agent-${agent}.meta.json`),
    JSON.stringify({ toolUseId })
  );
}

const collect = () => baseline.collectRuns({ projectsDir: dir });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'workflow-cost-'));
  clock = Date.parse('2026-11-01T10:00:00Z');
  ids = 0;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('run boundaries', () => {
  it('counts a typed command until the next human prompt', async () => {
    writeSession('s1', [
      typed(0, 'hello'),
      assistant(1, 'm0', { input_tokens: 999, output_tokens: 999 }),
      command(2, 'yellow-review:review:resolve-pr'),
      assistant(3, 'm1', { input_tokens: 10, output_tokens: 20 }),
      assistant(4, 'm2', { input_tokens: 1, output_tokens: 2 }),
      typed(5, 'thanks'),
      assistant(6, 'm3', { input_tokens: 999, output_tokens: 999 }),
    ]);

    const runs = await collect();

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      workflow: '/review:resolve',
      trigger: 'typed',
      endedBy: 'prompt',
      calls: 2,
      wallSeconds: 180,
    });
    expect(runs[0].tokens).toMatchObject({ input: 11, output: 22 });
  });

  it('counts a response once though it is written once per content block', async () => {
    const usage = { input_tokens: 5, output_tokens: 7 };
    writeSession('s1', [
      command(0, 'yellow-core:flow:plan'),
      assistant(1, 'm1', usage, [{ type: 'thinking', thinking: '' }]),
      assistant(1, 'm1', usage, [{ type: 'text', text: 'plan' }]),
    ]);

    const [run] = await collect();

    expect(run.calls).toBe(1);
    expect(run.tokens).toMatchObject({ input: 5, output: 7 });
  });

  it('keeps a run open across notifications, tool results and skill bodies', async () => {
    writeSession('s1', [
      command(0, 'yellow-core:flow:work'),
      assistant(1, 'm1', { output_tokens: 1 }),
      {
        type: 'user',
        timestamp: at(2),
        origin: { kind: 'task-notification' },
        message: {
          role: 'user',
          content: '<task-notification>done</task-notification>',
        },
      },
      {
        type: 'user',
        timestamp: at(3),
        message: {
          role: 'user',
          content: [{ type: 'tool_result', content: 'x' }],
        },
      },
      {
        type: 'user',
        timestamp: at(4),
        isMeta: true,
        message: {
          role: 'user',
          content: [{ type: 'text', text: 'skill body' }],
        },
      },
      assistant(5, 'm2', { output_tokens: 1 }),
    ]);

    const [run] = await collect();

    expect(run).toMatchObject({ calls: 2, endedBy: 'eof', wallSeconds: 300 });
  });

  it('starts a model-invoked run at the Skill call, including that response', async () => {
    const usage = { input_tokens: 4, output_tokens: 6 };
    writeSession('s1', [
      typed(0, 'review PR 12 please'),
      assistant(1, 'm1', usage, [{ type: 'text', text: 'on it' }]),
      assistant(1, 'm1', usage, [
        toolUse('t1', 'Skill', { skill: 'yellow-review:review:review-pr' }),
      ]),
      assistant(2, 'm2', { output_tokens: 3 }),
    ]);

    const [run] = await collect();

    expect(run).toMatchObject({
      workflow: '/review:pr',
      trigger: 'model',
      calls: 2,
    });
    expect(run.tokens.output).toBe(9);
  });
});

describe('workflow pilot measurements', () => {
  it('selects the pilot workloads explicitly and measures peak lead input including cache', async () => {
    writeSession('pilots', [
      command(0, 'yellow-docs:docs:review'),
      assistant(1, 'd1', {
        input_tokens: 10,
        cache_read_input_tokens: 80,
        cache_creation_input_tokens: 10,
      }),
      assistant(2, 'd2', { input_tokens: 25 }),
      command(3, 'yellow-debt:debt:audit'),
      assistant(4, 'a1', { input_tokens: 11 }),
      command(5, 'yellow-council:council:council'),
      assistant(6, 'c1', { input_tokens: 13 }, [toolUse('child', 'Agent', {})]),
      command(7, 'yellow-core:flow:plan'),
      assistant(8, 'p1', { input_tokens: 15 }),
    ]);
    writeSubagent('pilots', 'worker', 'child', [
      assistant(6, 'w1', { input_tokens: 500 }),
    ]);
    expect(
      (await collect()).map((r: { workflow: string }) => r.workflow)
    ).toEqual(['/flow:plan']);
    const rows = await baseline.collectRuns({
      projectsDir: dir,
      pilotWorkflows: true,
    });
    expect(
      rows.map((r: { workflow: string; peakLeadInputTokens: number }) => [
        r.workflow,
        r.peakLeadInputTokens,
      ])
    ).toEqual([
      ['/docs:review', 100],
      ['/debt:audit', 11],
      ['/council', 13],
      ['/flow:plan', 15],
    ]);
  });

  it('reports missing lead usage separately from a measured zero', async () => {
    writeSession('empty', [
      command(0, 'council'),
      {
        type: 'assistant',
        timestamp: at(0),
        message: {
          role: 'assistant',
          content: [toolUse('only-worker', 'Agent', {})],
        },
      },
      command(1, 'council:council'),
      assistant(2, 'zero', { input_tokens: 0 }),
    ]);
    writeSubagent('empty', 'worker', 'only-worker', [
      assistant(0, 'child-only', { input_tokens: 42 }),
    ]);
    const rows = await baseline.collectRuns({
      projectsDir: dir,
      pilotWorkflows: true,
    });
    expect(
      rows.map(
        (r: { peakLeadInputTokens: number | null }) => r.peakLeadInputTokens
      )
    ).toEqual([null, 0]);
    expect(rows.map((r: { missingUsage: boolean }) => r.missingUsage)).toEqual([
      true,
      false,
    ]);
    const council = baseline
      .aggregate(rows, baseline.PILOT_WORKFLOWS)
      .find((row: { workflow: string }) => row.workflow === '/council');
    expect(council).toMatchObject({
      runs: 2,
      measuredRuns: 1,
      missingUsageRuns: 1,
      input: { median: 0, max: 0 },
      totalCostUsd: 0,
    });
  });

  it('keeps non-pilot parents visible during attribution and filters results to pilots', async () => {
    writeSession('escalate', [
      command(0, 'yellow-core:flow:work'),
      assistant(1, 'w1', { input_tokens: 500 }),
      assistant(2, 'c1', { input_tokens: 20 }, [
        toolUse('sk1', 'Skill', { skill: 'yellow-council:council:council' }),
      ]),
    ]);
    const rows = await baseline.collectRuns({
      projectsDir: dir,
      pilotWorkflows: true,
    });
    expect(
      rows.map(
        (r: {
          workflow: string;
          parent: string | null;
          trigger: string;
          peakLeadInputTokens: number | null;
        }) => [r.workflow, r.parent, r.trigger, r.peakLeadInputTokens]
      )
    ).toEqual([['/council', '/flow:work', 'nested', 20]]);
    const table = baseline.aggregate(rows, baseline.PILOT_WORKFLOWS);
    const nestedCouncil = table.find(
      (entry: { workflow: string; scope: string }) =>
        entry.workflow === '/council' && entry.scope === 'nested'
    );
    expect(nestedCouncil?.runs).toBe(1);
  });

  it('retains executed pilot runs lacking usage with missingUsage flag and drops unexecuted prompts', async () => {
    writeSession('no-usage', [
      command(0, 'yellow-docs:docs:review'),
      command(1, 'yellow-docs:docs:review'),
      {
        type: 'assistant',
        timestamp: at(2),
        message: {
          id: 'doc-no-usage',
          role: 'assistant',
          content: [{ type: 'text', text: 'Reviewed.' }],
        },
      },
    ]);
    const rows = await baseline.collectRuns({
      projectsDir: dir,
      pilotWorkflows: true,
    });
    expect(
      rows.map(
        (r: {
          workflow: string;
          calls: number;
          peakLeadInputTokens: number | null;
          missingUsage?: boolean;
        }) => [r.workflow, r.calls, r.peakLeadInputTokens, r.missingUsage]
      )
    ).toEqual([['/docs:review', 0, null, true]]);
    const table = baseline.aggregate(rows, baseline.PILOT_WORKFLOWS);
    expect(table[0]).toMatchObject({
      runs: 1,
      measuredRuns: 0,
      missingUsageRuns: 1,
      totalCostUsd: null,
      input: { median: null },
      calls: { median: null },
      costUsd: { max: null },
    });
    const report = baseline.renderMarkdown(table, []);
    expect(report).toContain('1 missing usage');
    expect(report).not.toContain('$0.00');
  });

  it('attributes split activity to the nested pilot even without usage', async () => {
    const launch = toolUse('nested', 'Skill', { skill: 'council' });
    writeSession('split', [
      command(0, 'flow:work'),
      {
        type: 'assistant',
        timestamp: at(1),
        message: { id: 's1', content: [{ type: 'text', text: 'Review' }] },
      },
      {
        type: 'assistant',
        timestamp: at(1),
        message: { id: 's1', content: [launch] },
      },
      command(2, 'flow:work'),
      {
        type: 'assistant',
        timestamp: at(3),
        message: { id: 's2', content: [launch] },
      },
      assistant(3, 's2', { input_tokens: 90 }),
    ]);
    const rows = await baseline.collectRuns({
      projectsDir: dir,
      pilotWorkflows: true,
    });
    expect(rows).toMatchObject([
      {
        workflow: '/council',
        parent: '/flow:work',
        missingUsage: true,
        calls: 0,
      },
      {
        workflow: '/council',
        parent: '/flow:work',
        missingUsage: false,
        calls: 1,
      },
    ]);
    const nested = baseline
      .aggregate(rows, baseline.PILOT_WORKFLOWS)
      .find((row: { scope: string }) => row.scope === 'nested');
    expect(nested).toMatchObject({
      runs: 2,
      measuredRuns: 1,
      missingUsageRuns: 1,
      input: { median: 90 },
      wallSeconds: { median: 0 },
    });
  });

  it('does not price a partially measured response sequence as complete', async () => {
    writeSession('partial', [
      command(0, 'docs:review'),
      assistant(1, 'p1', { input_tokens: 10 }),
      {
        type: 'assistant',
        timestamp: at(2),
        message: { id: 'p2', content: [{ type: 'text', text: 'Done' }] },
      },
    ]);
    const rows = await baseline.collectRuns({
      projectsDir: dir,
      pilotWorkflows: true,
    });
    expect(rows[0]).toMatchObject({
      calls: 1,
      missingUsage: true,
      peakLeadInputTokens: 10,
    });
    expect(
      baseline.aggregate(rows, baseline.PILOT_WORKFLOWS)[0].costUsd.median
    ).toBeNull();
  });
});

describe('copied history', () => {
  it('gives a forked session a run holding only the responses it added', async () => {
    const prompt = { ...command(0, 'yellow-core:flow:work'), uuid: 'same' };
    const first = assistant(1, 'm1', { output_tokens: 10 });
    writeSession('a', [prompt, first]);
    writeSession('b', [
      prompt,
      first,
      assistant(2, 'm2', { output_tokens: 3 }),
    ]);
    writeSession('c', [prompt, first]);

    const runs = await collect();

    expect(
      runs.map((run: { tokens: { output: number } }) => run.tokens.output)
    ).toEqual([10, 3]);
  });
});

describe('unpriced models', () => {
  it('says in the report that costs are incomplete', async () => {
    writeSession('s1', [
      command(0, 'yellow-core:flow:plan'),
      assistant(
        1,
        'm1',
        { output_tokens: 1_000_000 },
        undefined,
        'some-new-model'
      ),
    ]);

    const report = baseline.renderMarkdown(
      baseline.aggregate(await collect()),
      []
    );

    expect(report).toContain('Costs are incomplete: 1 response(s)');
  });

  it('adds no note when every model is priced', async () => {
    writeSession('s1', [
      command(0, 'yellow-core:flow:plan'),
      assistant(1, 'm1', { output_tokens: 1 }),
    ]);

    const report = baseline.renderMarkdown(
      baseline.aggregate(await collect()),
      []
    );

    expect(report).not.toContain('Costs are incomplete');
  });
});

describe('nested workflows', () => {
  it('reports a nested run on its own and inside its parent', async () => {
    writeSession('s1', [
      command(0, 'yellow-review:review:sweep'),
      assistant(1, 'm1', { output_tokens: 1 }, [
        toolUse('t1', 'Skill', { skill: 'review:pr' }),
      ]),
      assistant(2, 'm2', { output_tokens: 10 }),
      assistant(3, 'm3', { output_tokens: 1 }, [
        toolUse('t2', 'Skill', { skill: 'yellow-review:review:resolve-pr' }),
      ]),
      assistant(4, 'm4', { output_tokens: 100 }),
    ]);

    const runs = await collect();
    const output = Object.fromEntries(
      runs.map((run: { workflow: string; tokens: { output: number } }) => [
        run.workflow,
        run.tokens.output,
      ])
    );

    expect(output).toEqual({
      '/review:pr': 11,
      '/review:resolve': 101,
      '/review:sweep': 112,
    });
    expect(
      runs.find((run: { workflow: string }) => run.workflow === '/review:pr')
    ).toMatchObject({ trigger: 'nested', parent: '/review:sweep' });
  });

  it('charges the response that starts a nested run to it, whatever the block order', async () => {
    const usage = { output_tokens: 5 };
    writeSession('s1', [
      command(0, 'yellow-review:review:sweep'),
      assistant(1, 'm1', usage, [{ type: 'text', text: 'reviewing' }]),
      assistant(1, 'm1', usage, [
        toolUse('t1', 'Skill', { skill: 'review:pr' }),
      ]),
    ]);

    const runs = await collect();
    const nested = runs.find(
      (run: { workflow: string }) => run.workflow === '/review:pr'
    );

    expect(nested).toMatchObject({ calls: 1, parent: '/review:sweep' });
    expect(nested.tokens.output).toBe(5);
  });
});

describe('subagents', () => {
  it('adds a subagent, and the subagent it spawned, to the run that started it', async () => {
    writeSession('s1', [
      command(0, 'yellow-review:review:review-pr'),
      assistant(1, 'm1', { output_tokens: 1 }, [toolUse('t1', 'Agent', {})]),
      typed(9, 'unrelated'),
      assistant(10, 'm2', { output_tokens: 1 }, [toolUse('t9', 'Agent', {})]),
    ]);
    writeSubagent('s1', 'a', 't1', [
      assistant(
        2,
        'a1',
        { output_tokens: 50 },
        [toolUse('t2', 'Agent', {})],
        'claude-sonnet-5-5'
      ),
    ]);
    writeSubagent('s1', 'b', 't2', [
      assistant(3, 'b1', { output_tokens: 7 }, undefined, 'claude-haiku-5-5'),
    ]);
    writeSubagent('s1', 'c', 't9', [
      assistant(11, 'c1', { output_tokens: 999 }),
    ]);

    const [run] = await collect();

    expect(run.subagentCount).toBe(2);
    expect(run.tokens.output).toBe(58);
    expect(run.models).toEqual({
      'claude-opus-5-5': 1,
      'claude-sonnet-5-5': 1,
      'claude-haiku-5-5': 1,
    });
  });
});

describe('active time', () => {
  it('is the run overlap with completed turns, merging overlapping turns', async () => {
    writeSession('s1', [
      command(0, 'yellow-core:flow:plan'),
      assistant(1, 'm1', { output_tokens: 1 }),
      turn(10, 10),
      assistant(100, 'm2', { output_tokens: 1 }),
      turn(110, 10),
      turn(112, 8),
    ]);

    const [run] = await collect();

    expect(run.wallSeconds).toBe(112 * 60);
    expect(run.activeSeconds).toBe(22 * 60);
  });
});

describe('usageCost', () => {
  it('prices each token class at the model rate', () => {
    const cost = baseline.usageCost('claude-opus-5-5', {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
      cache_creation_input_tokens: 2_000_000,
      cache_creation: {
        ephemeral_5m_input_tokens: 1_000_000,
        ephemeral_1h_input_tokens: 1_000_000,
      },
    });

    expect(cost).toBeCloseTo(4 + 20 + 0.2 + 5 + 8, 6);
  });

  it('uses the higher Claude Haiku 5.5 rate above 100,000 prompt tokens', () => {
    const small = { input_tokens: 100_000, output_tokens: 0 };
    const large = { input_tokens: 100_001, output_tokens: 0 };

    expect(baseline.usageCost('claude-haiku-5-5', small)).toBeCloseTo(0.01, 6);
    expect(baseline.usageCost('claude-haiku-5-5', large)).toBeCloseTo(
      0.0500005,
      6
    );
  });

  it('returns null for a model with no listed price', () => {
    expect(
      baseline.usageCost('some-new-model', { input_tokens: 1 })
    ).toBeNull();
  });
});

describe('readHeadless', () => {
  it('sums the result objects of claude -p --output-format json', () => {
    const file = join(dir, 'drain.jsonl');
    writeFileSync(
      file,
      [
        'not json',
        JSON.stringify({
          total_cost_usd: 0.25,
          num_turns: 3,
          duration_ms: 4000,
          is_error: false,
          usage: { output_tokens: 10 },
        }),
        JSON.stringify({
          total_cost_usd: 0.5,
          num_turns: 1,
          duration_ms: 2000,
          is_error: true,
          usage: { output_tokens: 5 },
        }),
      ].join('\n')
    );

    const [row] = baseline.readHeadless([file]);

    expect(row).toMatchObject({
      label: 'drain',
      results: 2,
      errors: 1,
      turns: 4,
      durationSeconds: 6,
      costUsd: 0.75,
    });
    expect(row.tokens.output).toBe(15);
  });
});

describe('command line', () => {
  const run = (args: string[], configDir: string) =>
    spawnSync(
      process.execPath,
      [resolve(ROOT, 'scripts/workflow-cost-baseline.js'), ...args],
      {
        encoding: 'utf8',
        env: { ...process.env, CLAUDE_CONFIG_DIR: configDir },
      }
    );

  it('reports headless results on a machine with no transcript store', () => {
    const file = join(dir, 'eval.json');
    writeFileSync(file, JSON.stringify({ total_cost_usd: 1.5, num_turns: 2 }));

    const result = run(['--headless', file], join(dir, 'no-such-config'));

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('| eval | 1 | 0 | 2 |');
  });

  it('fails when a named projects directory is missing', () => {
    const result = run(['--projects-dir', join(dir, 'missing')], dir);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cannot read projects directory');
  });

  it.each(['2026-13-01', '2026-02-30', 'yesterday'])(
    'rejects the impossible date %s',
    (date) => {
      const result = run(['--since', date], dir);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('--since needs a real YYYY-MM-DD date');
    }
  );
});
