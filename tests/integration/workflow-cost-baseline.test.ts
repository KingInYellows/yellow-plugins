/**
 * scripts/workflow-cost-baseline.js against synthetic transcripts. The record
 * shapes copy what Claude Code 2.1.322 writes; no real session is read.
 */
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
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

// Match the explicit counters emitted by the CLI, including real zeroes.
function measuredChild(
  minute: number,
  id: string,
  usage: Usage,
  content?: unknown[],
  model?: string
) {
  return assistant(
    minute,
    id,
    {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
      ...usage,
    },
    content,
    model
  );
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
    expect(runs[0].subagentTokens).toBeNull();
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
      measuredChild(2, 'zero', { input_tokens: 0 }),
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
      measuredChild(3, 's2', { input_tokens: 90 }),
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
      measuredChild(1, 'p1', { input_tokens: 10 }),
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

  const pilots = () =>
    baseline.collectRuns({ projectsDir: dir, pilotWorkflows: true });

  it.each(['Agent', 'Task'])(
    'attributes %s launches to the final split response owner',
    async (kind) => {
      for (const [name, first, present] of [
        ['a', true, false],
        ['b', false, false],
        ['c', true, true],
        ['d', false, true],
      ] as const) {
        const call = measuredChild(1, name, { input_tokens: 12 }, [
          toolUse('launch', kind, {}),
        ]);
        const skill = measuredChild(1, name, { input_tokens: 12 }, [
          toolUse('route', 'Skill', { skill: 'council' }),
        ]);
        writeSession(name, [
          command(0, 'flow:work'),
          ...(first ? [call, skill] : [skill, call]),
        ]);
        if (present)
          writeSubagent(name, 'worker', 'launch', [
            measuredChild(2, name + '-worker', { input_tokens: 30 }),
          ]);
      }
      const expected = {
        workflow: '/council',
        parent: '/flow:work',
        peakLeadInputTokens: 12,
      };
      const lost = {
        ...expected,
        missingUsage: true,
        missingSubagentLaunches: 1,
      };
      const present = {
        ...expected,
        missingUsage: false,
        subagentCount: 1,
        tokens: { input: 42 },
      };
      expect(await pilots()).toMatchObject([lost, lost, present, present]);
    }
  );

  it.each([true, false])(
    'does not measure a resumed pilot tail (fork first=%s)',
    async (first) => {
      const start = [
        command(0, 'flow:plan'),
        measuredChild(1, 'common', { input_tokens: 500 }),
      ];
      writeSession(first ? 'b' : 'a', start);
      writeSession(first ? 'a' : 'b', [
        ...start,
        measuredChild(2, 'added', { input_tokens: 10 }),
      ]);
      writeSession('c', [
        command(0, 'flow:plan'),
        measuredChild(1, 'fresh', { input_tokens: 30 }),
      ]);
      const rows = await pilots();
      expect(rows).toHaveLength(first ? 2 : 3);
      for (const copied of rows.slice(0, -1)) {
        expect(copied).toMatchObject({
          sharedLeadHistory: true,
          missingUsage: true,
        });
      }
      const group = baseline
        .aggregate(rows, baseline.PILOT_WORKFLOWS)
        .find((item: { workflow: string }) => item.workflow === '/flow:plan');
      expect(group).toMatchObject({
        measuredRuns: 1,
        input: { median: 30, max: 30 },
      });
      expect(rows.at(-1)).toMatchObject({
        sharedLeadHistory: false,
        missingUsage: false,
      });
    }
  );

  it('distinguishes an empty pilot from an observed free run in the CLI report', () => {
    writeSession('observed', [
      command(0, 'docs:review'),
      measuredChild(1, 'free', {}),
    ]);
    const result = spawnSync(
      process.execPath,
      [
        resolve(ROOT, 'scripts/workflow-cost-baseline.js'),
        '--projects-dir',
        dir,
        '--pilot-workflows',
        '--json',
        '--runs',
      ],
      { encoding: 'utf8' }
    );
    expect(result.status).toBe(0);
    const { workflows } = JSON.parse(result.stdout);
    expect(workflows[0]).toMatchObject({
      runs: 1,
      measuredRuns: 1,
      totalCostUsd: 0,
    });
    for (const other of workflows.slice(1)) {
      expect(other).toMatchObject({
        runs: 0,
        measuredRuns: 0,
        totalCostUsd: null,
      });
    }
  });

  it('keeps a real zero with no launches separate from lost, partial and failed workers', async () => {
    const launch = (minute: number, id: string) =>
      measuredChild(minute, id, { input_tokens: 11 }, [
        toolUse(id, 'Agent', {}),
      ]);
    writeSession('coverage', [
      command(0, 'docs:review'),
      measuredChild(1, 'standalone', {}),
      command(2, 'docs:review'),
      launch(2, 'lost'),
      command(3, 'docs:review'),
      launch(3, 'partial'),
      command(4, 'docs:review'),
      launch(4, 'failed'),
      {
        type: 'user',
        timestamp: at(5),
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'failed',
              is_error: true,
              content: 'Agent not found',
            },
          ],
        },
      },
      command(6, 'docs:review'),
      launch(6, 'present'),
    ]);
    writeSubagent('coverage', 'incomplete', 'partial', [
      assistant(3, 'partial-child', { input_tokens: 23 }),
    ]);
    writeSubagent('coverage', 'full', 'present', [
      measuredChild(7, 'full-child', { input_tokens: 41 }),
    ]);
    const rows = await pilots();
    expect(rows).toMatchObject([
      { missingUsage: false, peakLeadInputTokens: 0 },
      { missingUsage: true, missingSubagentLaunches: 1 },
      { missingUsage: true, partialSubagentCalls: 1, unmeasuredSubagents: 1 },
      { missingUsage: true, failedSubagentLaunches: 1 },
      { missingUsage: false, peakLeadInputTokens: 11, tokens: { input: 52 } },
    ]);
    expect(baseline.aggregate(rows, baseline.PILOT_WORKFLOWS)[0]).toMatchObject(
      {
        runs: 5,
        measuredRuns: 2,
        missingUsageRuns: 3,
        partialSubagentCalls: 1,
        input: { median: 0, max: 52 },
      }
    );
  });

  it('rejects both owners of a copied worker and a nested pilot with a missing transcript', async () => {
    for (const prefix of ['a', 'b']) {
      writeSession(prefix, [
        command(0, 'docs:review'),
        measuredChild(1, prefix, {}, [toolUse(prefix, 'Task', {})]),
      ]);
      writeSubagent(prefix, prefix, prefix, [
        measuredChild(2, 'shared', { input_tokens: 10 }),
      ]);
    }
    writeSession('nested', [
      command(0, 'docs:review'),
      measuredChild(1, 'parent', {}),
      measuredChild(2, 'nested', {}, [
        toolUse('route', 'Skill', { skill: 'council' }),
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    writeSubagent('nested', 'missing', 'launch', []);
    rmSync(
      join(dir, '-home-user-repo', 'nested', 'subagents', 'agent-missing.jsonl')
    );
    const rows = await pilots();
    expect(rows).toMatchObject([
      { missingUsage: true, sharedSubagentHistory: true },
      { missingUsage: true, sharedSubagentHistory: true },
      {
        missingUsage: true,
        workflow: '/council',
        missingSubagentTranscripts: 1,
      },
      {
        missingUsage: true,
        workflow: '/docs:review',
        missingSubagentTranscripts: 1,
      },
    ]);
  });

  it('uses complete split usage and rejects conflicting, sparse or unpriced lead costs', async () => {
    writeSession('pilot-lead', [
      command(0, 'docs:review'),
      assistant(1, 'a', { input_tokens: 2 }),
      measuredChild(1, 'a', { input_tokens: 10 }),
      command(2, 'docs:review'),
      measuredChild(3, 'b', { input_tokens: 20 }),
      measuredChild(3, 'b', { input_tokens: 21 }),
      command(4, 'docs:review'),
      assistant(5, 'c', { input_tokens: 22 }),
      command(6, 'docs:review'),
      measuredChild(7, 'd', { input_tokens: 23 }, undefined, 'unknown'),
      command(8, 'docs:review'),
      measuredChild(9, 'e', {
        input_tokens: 24,
        cache_creation_input_tokens: 3,
      }),
      command(10, 'docs:review'),
      measuredChild(11, 'f', {
        input_tokens: 10,
        cache_creation_input_tokens: 3,
        cache_creation: { ephemeral_5m_input_tokens: 3 },
      }),
    ]);
    const rows = await pilots();
    expect(rows).toMatchObject([
      { missingUsage: false, peakLeadInputTokens: 10, calls: 1 },
      { missingUsage: true, calls: 0, peakLeadInputTokens: null },
      { missingUsage: true, peakLeadInputTokens: 22 },
      { missingUsage: true, unpricedCalls: 1 },
      { missingUsage: true, unknownWriteTtl: 3, peakLeadInputTokens: 27 },
      { missingUsage: false, peakLeadInputTokens: 13 },
    ]);
    expect(baseline.aggregate(rows, baseline.PILOT_WORKFLOWS)[0]).toMatchObject(
      {
        measuredRuns: 2,
        missingUsageRuns: 4,
        unpricedCalls: 1,
        input: { median: 10, max: 10 },
      }
    );
  });

  it('does not compare a torn lead transcript even when an earlier record has usage', async () => {
    const file = writeSession('torn-lead', [
      command(0, 'docs:review'),
      measuredChild(1, 'ok', {}),
    ]);
    appendFileSync(file, '{"type":');
    expect(await pilots()).toMatchObject([
      { leadTranscriptComplete: false, missingUsage: true },
    ]);
  });
});

describe('copied history', () => {
  it('keeps incremental child usage eligible when a fork also copies a measured child', async () => {
    const prompt = { ...command(0, 'review:pr'), uuid: 'same' };
    const oldLead = assistant(1, 'lead1', { output_tokens: 1 }, [
      toolUse('old', 'Agent', {}),
    ]);
    const oldChild = measuredChild(2, 'child1', { input_tokens: 40 });
    writeSession('a', [prompt, oldLead]);
    writeSubagent('a', 'old', 'old', [oldChild]);
    writeSession('b', [
      prompt,
      oldLead,
      assistant(3, 'lead2', { output_tokens: 1 }, [
        toolUse('new', 'Agent', {}),
      ]),
    ]);
    writeSubagent('b', 'old', 'old', [oldChild]);
    writeSubagent('b', 'new', 'new', [
      measuredChild(4, 'child2', { input_tokens: 20 }),
    ]);

    const [original, fork] = await collect();
    expect(original.subagentTokens.input).toBe(40);
    expect(fork.subagentTokens.input).toBe(20);
    expect(original).toMatchObject({
      subagentCount: 1,
      copiedSubagentCalls: 0,
    });
    expect(fork).toMatchObject({ subagentCount: 1, copiedSubagentCalls: 1 });
    expect(fork.subagentTtlExclusions).toEqual([]);

    writeSubagent('b', 'old', 'old', [
      { ...oldChild, message: { ...oldChild.message, usage: undefined } },
    ]);
    const [, missing] = await collect();
    expect(missing.subagentTtlExclusions).toEqual(['no-usage']);
  });

  it('flags shared child history even when the longer fork sorts first', async () => {
    const prompt = command(0, 'review:pr');
    const old = assistant(1, 'lead', { output_tokens: 1 }, [
      toolUse('child', 'Agent', {}),
    ]);
    const child = measuredChild(2, 'copied', { input_tokens: 7 });
    writeSession('a-fork', [
      prompt,
      old,
      assistant(3, 'lead2', { output_tokens: 1 }, [
        toolUse('extra', 'Agent', {}),
      ]),
    ]);
    writeSubagent('a-fork', 'child', 'child', [child]);
    writeSubagent('a-fork', 'extra', 'extra', [
      measuredChild(4, 'fresh', { input_tokens: 2 }),
    ]);
    writeSession('z-original', [prompt, old]);
    writeSubagent('z-original', 'child', 'child', [child]);
    const rows = await collect();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      subagentTokens: { input: 9 },
      copiedSubagentCalls: 0,
      sharedSubagentHistory: true,
    });
  });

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
  it('distinguishes missing and malformed session metadata from an observed empty subagent set', async () => {
    writeSession('s1', [
      command(0, 'review:resolve'),
      assistant(1, 'm1', { output_tokens: 1 }),
    ]);
    const [empty] = await collect();
    expect(empty.subagentTokens).toBeNull();
    expect(empty.subagentAttribution.status).toBe('no-metadata-errors');
    expect(empty.subagentTtlExclusions).toEqual(['no-usage']);
    const path = join(dir, '-home-user-repo', 's1', 'subagents');
    for (const agent of ['gone', 'invalid', 'empty']) {
      writeSubagent('s1', agent, 'unknown', [
        assistant(2, agent, { input_tokens: 11 }),
      ]);
    }
    rmSync(join(path, 'agent-gone.meta.json'));
    writeFileSync(join(path, 'agent-invalid.meta.json'), '{');
    writeFileSync(join(path, 'agent-empty.meta.json'), 'null');
    const [partial] = await collect();
    expect(partial.subagentTokens).toBeNull();
    expect(partial.subagentAttribution).toEqual({
      status: 'metadata-incomplete',
      sessionMetadataErrors: {
        missing: 1,
        missingTranscripts: 0,
        invalid: 2,
        unreadable: 0,
        unresolved: 0,
      },
    });
  });

  it('excludes a partial sample when one launch has only its sidecar', async () => {
    writeSession('partial', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('kept', 'Agent', {}),
        toolUse('lost', 'Agent', {}),
      ]),
    ]);
    writeSubagent('partial', 'kept', 'kept', [
      measuredChild(2, 'observed', {
        input_tokens: 34,
        cache_read_input_tokens: 51,
      }),
    ]);
    const path = join(dir, '-home-user-repo', 'partial', 'subagents');
    writeFileSync(
      join(path, 'agent-lost.meta.json'),
      JSON.stringify({ toolUseId: 'lost' })
    );
    writeFileSync(join(path, 'other.meta.json'), '{}');
    const [partial] = await collect();
    expect(partial.subagentTokens.input).toBe(34);
    expect(partial.subagentAttribution).toMatchObject({
      status: 'metadata-incomplete',
      sessionMetadataErrors: { missingTranscripts: 0, missing: 0 },
    });
    expect(partial.missingSubagentTranscripts).toBe(1);
    expect(partial.subagentTtlExclusions).toEqual(['incomplete-attribution']);

    writeSubagent('partial', 'lost', 'lost', []);
    const [empty] = await collect();
    expect(empty.subagentTtlExclusions).toEqual(['no-usage']);

    writeSubagent('partial', 'lost', 'lost', [
      measuredChild(3, 'restored', { input_tokens: 8 }),
    ]);
    const [complete] = await collect();
    expect(complete.subagentTokens.input).toBe(42);
    expect(complete.subagentTtlExclusions).toEqual([]);
  });

  it('finds lost launches even when nothing remains in the subagents directory', async () => {
    writeSession('lost', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('lost', 'Agent', {}),
      ]),
      command(2, 'review:resolve'),
      assistant(3, 'second', { output_tokens: 1 }, [
        toolUse('read', 'Read', {}),
      ]),
    ]);
    const [lost, unrelated] = await collect();
    expect(lost.missingSubagentLaunches).toBe(1);
    expect(lost.subagentAttribution.status).toBe('metadata-incomplete');
    expect(lost.subagentTtlExclusions).toEqual([
      'incomplete-attribution',
      'no-usage',
    ]);
    expect(unrelated.missingSubagentLaunches).toBe(0);
    expect(unrelated.subagentTtlExclusions).toEqual(['no-usage']);
  });

  it('excludes a measured roster with a missing lead or child launch', async () => {
    for (const nested of [false, true]) {
      const missing = toolUse('missing', nested ? 'Task' : 'Agent', {});
      writeSession('fork', [
        command(0, 'review:sweep'),
        assistant(1, 'lead', { output_tokens: 1 }, [
          toolUse('skill', 'Skill', { skill: 'review:pr' }),
          toolUse('kept', 'Agent', {}),
          ...(nested ? [] : [missing]),
        ]),
      ]);
      writeSubagent('fork', 'kept', 'kept', [
        measuredChild(
          2,
          'child',
          { input_tokens: 10 },
          nested ? [missing] : []
        ),
      ]);
      const runs = await collect();
      expect(runs).toHaveLength(2);
      for (const run of runs) {
        expect(run.missingSubagentLaunches).toBe(1);
        expect(run.subagentTokens.input).toBe(10);
        expect(run.subagentTtlExclusions).toEqual(['incomplete-attribution']);
      }
    }
  });

  it.each([undefined, '', 15, {}])(
    'excludes a child with a bad message ID (%j)',
    async (id) => {
      writeSession('bad-id', [
        command(0, 'review:pr'),
        assistant(1, 'lead', { output_tokens: 1 }, [
          toolUse('child', 'Agent', {}),
        ]),
      ]);
      const bad = measuredChild(3, 'placeholder', { input_tokens: 300 });
      writeSubagent('bad-id', 'child', 'child', [
        measuredChild(2, 'known', { input_tokens: 5 }),
        { ...bad, message: { ...bad.message, id } },
      ]);
      const [run] = await collect();
      expect(run.subagentTtlExclusions).toEqual(['no-usage']);
      expect(run.tokens.input).toBe(5);
      expect(run.subagentTokens.input).toBe(5);
      expect(run.calls).toBe(2);
    }
  );

  it('rejects gaps inside an attributed child but accepts usage on a later split block', async () => {
    writeSession('gaps', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    const measured = measuredChild(2, 'first', { input_tokens: 10 });
    const split = assistant(3, 'second', {});
    for (const usage of [
      undefined,
      {},
      { input_tokens: '12' },
      {
        cache_creation_input_tokens: 5,
        cache_creation: { ephemeral_1h_input_tokens: 10 },
      },
    ]) {
      writeSubagent('gaps', 'child', 'launch', [
        measured,
        { ...split, message: { ...split.message, usage } },
      ]);
      const [gap] = await collect();
      expect(gap.subagentTtlExclusions).toEqual(['no-usage']);
      expect(gap.subagentTokens.input).toBe(10);
    }

    writeSubagent('gaps', 'child', 'launch', [
      measured,
      split,
      measuredChild(3, 'second', { input_tokens: 2 }),
      split,
    ]);
    const [complete] = await collect();
    expect(complete.subagentTtlExclusions).toEqual([]);
    expect(complete.subagentTokens.input).toBe(12);
  });

  it('marks every run in a session when an unreadable transcript has no reliable owner', async () => {
    writeSession('lost', [
      command(0, 'review:pr'),
      assistant(1, 'first', { output_tokens: 1 }, [toolUse('a', 'Agent', {})]),
      command(2, 'review:resolve'),
      assistant(3, 'second', { output_tokens: 1 }, [toolUse('b', 'Agent', {})]),
    ]);
    for (const id of ['a', 'b', 'lost']) {
      writeSubagent('lost', id, id, [
        measuredChild(4, id, { input_tokens: 9 }),
      ]);
    }
    const file = join(dir, '-home-user-repo/lost/subagents/agent-lost.jsonl');
    rmSync(file);
    mkdirSync(file);
    const runs = await collect();
    expect(runs).toHaveLength(2);
    for (const run of runs) {
      expect(run.subagentTokens.input).toBe(9);
      expect(run.subagentAttribution.sessionMetadataErrors.unreadable).toBe(1);
      expect(run.subagentTtlExclusions).toEqual(['incomplete-attribution']);
    }
  });

  it('propagates a torn grandchild through its nested workflow into the parent', async () => {
    writeSession('nested', [
      command(0, 'review:sweep'),
      assistant(1, 'first', { output_tokens: 1 }, [
        toolUse('skill', 'Skill', { skill: 'review:pr' }),
      ]),
      assistant(2, 'lead', { output_tokens: 1 }, [toolUse('t1', 'Agent', {})]),
    ]);
    writeSubagent('nested', 'z', 't1', [
      measuredChild(3, 'child', { input_tokens: 3 }, [
        toolUse('t2', 'Agent', {}),
      ]),
    ]);
    writeSubagent('nested', 'a', 't2', [
      measuredChild(4, 'grandchild', { input_tokens: 6 }),
    ]);
    appendFileSync(
      join(dir, '-home-user-repo/nested/subagents/agent-a.jsonl'),
      '{"type":'
    );
    const runs = await collect();
    expect(runs).toHaveLength(2);
    for (const run of runs) {
      expect(run.subagentCount).toBe(2);
      expect(run.subagentTokens.input).toBe(9);
      expect(run.subagentTtlExclusions).toEqual(['no-usage']);
    }
  });

  it('prices sparse counters once but only admits complete responses to TTL measurements', async () => {
    writeSession('split', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    const partial = assistant(2, 'response', { output_tokens: 10 });
    writeSubagent('split', 'a', 'launch', [partial, partial]);
    const [incomplete] = await collect();
    expect(incomplete.subagentTtlExclusions).toEqual(['no-usage']);
    expect(incomplete.subagentTokens).toBeNull();
    expect(incomplete.partialSubagentCalls).toBe(1);
    expect(incomplete.calls).toBe(2);
    expect(incomplete.tokens.output).toBe(11);
    expect(incomplete.costUsd).toBeCloseTo((11 * 20) / 1e6, 8);
    expect(incomplete.subagentCostUsd).toBeCloseTo((10 * 20) / 1e6, 8);
    const rows = baseline.aggregate([incomplete]);
    expect(baseline.renderMarkdown(rows, [])).toContain('partial usage');
    const full = measuredChild(2, 'response', {
      input_tokens: 3,
      output_tokens: 10,
      cache_read_input_tokens: 55,
    });
    for (const rows of [
      [partial, full],
      [full, partial],
    ]) {
      writeSubagent('split', 'a', 'launch', rows);
      const [measured] = await collect();
      expect(measured.subagentTokens).toMatchObject({
        input: 3,
        output: 10,
        cacheRead: 55,
      });
      expect(measured.subagentTtlExclusions).toEqual([]);
      expect(measured.partialSubagentCalls).toBe(0);
      expect(measured.tokens.output).toBe(11);
      expect(measured.copiedSubagentCalls).toBe(0);
    }
  });

  it.each(['Read', 'Skill'])(
    'rejects sidecars joined to %s on a lead or child',
    async (name) => {
      for (const nested of [false, true]) {
        const other = toolUse('not-launch', name, {});
        writeSession('linked', [
          command(0, 'review:pr'),
          assistant(1, 'lead', { output_tokens: 1 }, [
            toolUse('launch', 'Task', {}),
            ...(nested ? [] : [other]),
          ]),
        ]);
        writeSubagent('linked', 'real', 'launch', [
          measuredChild(
            2,
            'child',
            { input_tokens: 11 },
            nested ? [other] : undefined
          ),
        ]);
        writeSubagent('linked', 'extra', 'not-launch', [
          measuredChild(3, 'stray', { input_tokens: 1000 }),
        ]);
        const [run] = await collect();
        expect(run.subagentCount).toBe(1);
        expect(run.subagentTokens.input).toBe(11);
        expect(run.subagentAttribution.sessionMetadataErrors.unresolved).toBe(
          1
        );
        expect(run.subagentTtlExclusions).toEqual(['incomplete-attribution']);
      }
    }
  );

  it('compares the effective fast-mode price of repeated blocks in both orders', async () => {
    writeSession('prices', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    const normal = measuredChild(2, 'one', { input_tokens: 12 });
    const standard = measuredChild(2, 'one', {
      input_tokens: 12,
      speed: 'standard',
    });
    const fast = measuredChild(2, 'one', { input_tokens: 12, speed: 'fast' });
    for (const rows of [
      [normal, fast],
      [fast, normal],
      [fast, standard, fast],
    ]) {
      writeSubagent('prices', 'a', 'launch', rows);
      const [run] = await collect();
      expect(run.subagentTtlExclusions).toEqual(['no-usage']);
      expect(run.subagentCostUsd).toBe(0);
      expect(run.subagentTokens).toBeNull();
    }
    writeSubagent('prices', 'a', 'launch', [normal, standard]);
    const [regular] = await collect();
    writeSubagent('prices', 'a', 'launch', [fast, fast]);
    const [quick] = await collect();
    expect(regular.subagentTtlExclusions).toEqual([]);
    expect(quick.subagentTtlExclusions).toEqual([]);
    expect(regular.subagentCostUsd).toBeGreaterThan(0);
    expect(quick.subagentCostUsd).toBe(2 * regular.subagentCostUsd);
  });

  it('rejects conflicting complete counters in either order and ignores later copies', async () => {
    writeSession('conflict', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    const empty = measuredChild(2, 'message', {});
    const writes = measuredChild(2, 'message', {
      cache_creation_input_tokens: 75,
      cache_creation: { ephemeral_1h_input_tokens: 75 },
    });
    for (const rows of [
      [empty, writes],
      [writes, empty],
      [empty, writes, empty],
    ]) {
      writeSubagent('conflict', 'a', 'launch', rows);
      const [run] = await collect();
      expect(run.subagentTtlExclusions).toEqual(['no-usage']);
      expect(run.subagentTokens).toBeNull();
      expect(run.subagentCostUsd).toBe(0);
      expect(run.calls).toBe(1);
    }
    writeSubagent('conflict', 'a', 'launch', [writes, writes]);
    const [consistent] = await collect();
    expect(consistent.subagentTtlExclusions).toEqual([]);
    expect(consistent.subagentTokens.cacheWrite1h).toBe(75);
  });

  it('distinguishes an explicit failed spawn from an absent transcript', async () => {
    const launch = toolUse('missing', 'Agent', { subagent_type: 'external' });
    const result = (content: string) => ({
      type: 'user',
      message: {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            is_error: true,
            tool_use_id: 'missing',
            content,
          },
        ],
      },
    });
    writeSubagent('fail', 'a', 'kept', [
      measuredChild(3, 'real', { input_tokens: 5 }),
    ]);
    for (const content of [
      'Agent not found: external',
      'unknown subagent_type: external',
      'Read failed: Agent not found',
    ]) {
      writeSession('fail', [
        command(0, 'review:pr'),
        assistant(1, 'lead', { output_tokens: 1 }, [
          toolUse('kept', 'Agent', {}),
          launch,
        ]),
        result(content),
      ]);
      const [run] = await collect();
      const known = !content.startsWith('Read');
      expect(run.missingSubagentLaunches).toBe(known ? 0 : 1);
      expect(run.failedSubagentLaunches).toBe(known ? 1 : 0);
      expect(run.subagentTtlExclusions).toEqual([
        known ? 'failed-launch' : 'incomplete-attribution',
      ]);
    }
  });

  it('does not let a partial historical copy take the complete response from its owner', async () => {
    for (const name of ['a', 'b']) {
      writeSession(name, [
        command(0, 'review:resolve'),
        assistant(1, name, { output_tokens: 1 }, [
          toolUse('launch', 'Agent', {}),
        ]),
      ]);
      writeSubagent(name, 'child', 'launch', [
        name === 'a'
          ? assistant(2, 'shared', { input_tokens: 5 })
          : measuredChild(2, 'shared', { input_tokens: 15 }),
      ]);
    }
    const [early, full] = await collect();
    expect(early.tokens.input).toBe(0);
    expect(early.subagentTtlExclusions).toEqual(['no-usage']);
    expect(early.sharedSubagentHistory).toBe(true);
    expect(full.tokens.input).toBe(15);
    expect(full.subagentTokens.input).toBe(15);
    expect(full.sharedSubagentHistory).toBe(true);
    expect(full.subagentTtlExclusions).toEqual([]);
  });

  it('does not let an unresolved archive copy claim later attributed usage', async () => {
    const copied = measuredChild(2, 'same', { input_tokens: 50 });
    writeSession('a', [
      command(0, 'review:pr'),
      assistant(1, 'original', { output_tokens: 1 }),
    ]);
    writeSubagent('a', 'orphan', 'lost', [copied]);
    writeSession('b', [
      command(3, 'review:pr'),
      assistant(4, 'later', { output_tokens: 1 }, [
        toolUse('t1', 'Agent', {}),
        toolUse('t2', 'Agent', {}),
      ]),
    ]);
    writeSubagent('b', 'one', 't1', [copied]);
    writeSubagent('b', 'two', 't2', [
      measuredChild(5, 'other', { input_tokens: 9 }),
    ]);
    const [first, later] = await collect();
    expect(first.subagentTtlExclusions).toContain('incomplete-attribution');
    expect(later.subagentTokens.input).toBe(59);
    expect(later.subagentCount).toBe(2);
    expect(later.copiedSubagentCalls).toBe(0);
    expect(later.subagentTtlExclusions).toEqual([]);
  });

  it('keeps partial totals but reports torn and non-object lead and child lines', async () => {
    const session = writeSession('broken', [
      command(0, 'review:pr'),
      assistant(1, 'm', { output_tokens: 1 }, [toolUse('launch', 'Agent', {})]),
      null,
    ]);
    appendFileSync(session, '{"type":');
    writeSubagent('broken', 'child', 'launch', [
      measuredChild(2, 'c', { input_tokens: 3 }),
      [],
    ]);
    const [run] = await collect();
    expect(run.leadTranscriptComplete).toBe(false);
    expect(run.subagentTokens.input).toBe(3);
    expect(run.subagentTtlExclusions).toEqual(['incomplete-lead', 'no-usage']);
  });

  it('isolates a missing transcript with a known owner but preserves unknown gaps', async () => {
    writeSession('separate', [
      command(0, 'review:pr'),
      assistant(1, 'first', { output_tokens: 1 }, [
        toolUse('lost', 'Agent', {}),
      ]),
      command(2, 'review:resolve'),
      assistant(3, 'second', { output_tokens: 1 }, [
        toolUse('ok', 'Agent', {}),
      ]),
    ]);
    writeSubagent('separate', 'good', 'ok', [
      measuredChild(4, 'present', { input_tokens: 7 }),
    ]);
    const sidecar = join(
      dir,
      '-home-user-repo/separate/subagents/agent-lost.meta.json'
    );
    writeFileSync(sidecar, JSON.stringify({ toolUseId: 'lost' }));
    const [first, second] = await collect();
    expect(first.missingSubagentTranscripts).toBe(1);
    expect(first.subagentTtlExclusions).toContain('incomplete-attribution');
    expect(second.missingSubagentTranscripts).toBe(0);
    expect(second.subagentTtlExclusions).toEqual([]);
    writeFileSync(sidecar, JSON.stringify({ toolUseId: 'unmatched' }));
    const [, uncertain] = await collect();
    expect(
      uncertain.subagentAttribution.sessionMetadataErrors.missingTranscripts
    ).toBe(1);
    expect(uncertain.subagentTtlExclusions).toContain('incomplete-attribution');
  });

  it('disregards a lone sidecar proved external to the workflow', async () => {
    writeSession('other', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { output_tokens: 1 }, [
        toolUse('kept', 'Agent', {}),
      ]),
      typed(2, 'another task'),
      assistant(3, 'followup', { input_tokens: 8 }, [
        toolUse('outside', 'Agent', {}),
      ]),
    ]);
    writeSubagent('other', 'a', 'kept', [
      measuredChild(2, 'real', { input_tokens: 5 }),
    ]);
    const folder = join(dir, '-home-user-repo/other/subagents');
    writeFileSync(
      join(folder, 'agent-other.meta.json'),
      JSON.stringify({ toolUseId: 'outside' })
    );
    const [run] = await collect();
    expect(run.subagentTtlExclusions).toEqual([]);
    expect(
      run.subagentAttribution.sessionMetadataErrors.missingTranscripts
    ).toBe(0);
  });

  it('reports unavailable indexes, metadata files and listed transcripts', async () => {
    writeSession('archive', [
      command(0, 'review:pr'),
      assistant(1, 'm', { output_tokens: 1 }),
    ]);
    const folder = join(dir, '-home-user-repo/archive/subagents');
    mkdirSync(join(folder, 'agent-bad.meta.json'), { recursive: true });
    writeFileSync(join(folder, 'agent-bad.jsonl'), '');
    writeFileSync(
      join(folder, 'agent-stale.meta.json'),
      JSON.stringify({ toolUseId: 't' })
    );
    symlinkSync('absent', join(folder, 'agent-stale.jsonl'));
    const [broken] = await collect();
    expect(broken.subagentAttribution.sessionMetadataErrors).toMatchObject({
      unreadable: 1,
      missingTranscripts: 1,
    });
    rmSync(folder, { recursive: true });
    writeFileSync(folder, '');
    const [missingIndex] = await collect();
    expect(
      missingIndex.subagentAttribution.sessionMetadataErrors.unreadable
    ).toBe(1);
    expect(missingIndex.subagentTtlExclusions).toContain(
      'incomplete-attribution'
    );
  });

  it('distinguishes unresolved launch IDs from known external tool launches', async () => {
    writeSession('orphan', [
      command(0, 'review:resolve'),
      assistant(1, 'm1', { output_tokens: 1 }),
      typed(2, 'external work'),
      assistant(3, 'm2', { output_tokens: 1 }, [
        toolUse('ext-launch', 'Agent', {}),
      ]),
    ]);
    writeSubagent('orphan', 'known-external', 'ext-launch', [
      assistant(4, 'e1', { input_tokens: 99 }),
    ]);
    const [knownOnly] = await collect();
    expect(knownOnly.subagentAttribution).toEqual({
      status: 'no-metadata-errors',
      sessionMetadataErrors: {
        missing: 0,
        missingTranscripts: 0,
        invalid: 0,
        unreadable: 0,
        unresolved: 0,
      },
    });

    writeSubagent('orphan', 'lost-launch', 'missing-id', [
      assistant(5, 'u1', { input_tokens: 55 }),
    ]);
    const [withUnresolved] = await collect();
    expect(withUnresolved.subagentAttribution).toEqual({
      status: 'metadata-incomplete',
      sessionMetadataErrors: {
        missing: 0,
        missingTranscripts: 0,
        invalid: 0,
        unreadable: 0,
        unresolved: 1,
      },
    });
  });

  it('propagates external ownership to an earlier-sorting grandchild without claiming its ID', async () => {
    writeSession('a', [
      command(0, 'review:pr'),
      assistant(1, 'lead', { input_tokens: 1 }, [toolUse('mine', 'Agent', {})]),
      typed(2, 'unrelated work'),
      assistant(3, 'outside', { input_tokens: 77 }, [
        toolUse('ext', 'Agent', {}),
      ]),
    ]);
    writeSubagent('a', 'mine', 'mine', [
      measuredChild(2, 'my-child', { input_tokens: 4 }),
    ]);
    writeSubagent('a', 'z', 'ext', [
      measuredChild(4, 'external', { input_tokens: 50 }, [
        toolUse('nested', 'Agent', {}),
      ]),
    ]);
    const grandchild = measuredChild(5, 'nested-child', { input_tokens: 80 });
    writeSubagent('a', 'a', 'nested', [grandchild]);
    writeSession('b', [
      command(6, 'review:resolve'),
      assistant(7, 'second', { input_tokens: 2 }, [
        toolUse('another', 'Agent', {}),
      ]),
    ]);
    writeSubagent('b', 'other', 'another', [grandchild]);
    const [first, second] = await collect();
    expect(first.tokens.input).toBe(5);
    expect(first.subagentAttribution.sessionMetadataErrors.unresolved).toBe(0);
    expect(first.subagentTtlExclusions).toEqual([]);
    expect(second.tokens.input).toBe(82);
    expect(second.sharedSubagentHistory).toBe(false);
    expect(second.subagentTtlExclusions).toEqual([]);
  });

  it('preserves positive remainder as unknown TTL when both TTL counters sum below total', async () => {
    writeSession('split-gap', [
      command(0, 'review:resolve'),
      assistant(1, 'parent', { output_tokens: 1 }, [
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    writeSubagent('split-gap', 'child', 'launch', [
      measuredChild(2, 'gap', {
        cache_creation_input_tokens: 50,
        cache_creation: {
          ephemeral_5m_input_tokens: 10,
          ephemeral_1h_input_tokens: 20,
        },
      }),
      measuredChild(
        3,
        'unpriced',
        { output_tokens: 1 },
        undefined,
        'unknown-subagent-model'
      ),
    ]);
    const [run] = await collect();
    expect(run.subagentTokens).toMatchObject({
      cacheWrite5m: 10,
      cacheWrite1h: 20,
      cacheWriteUnknownTtl: 20,
    });
    expect(run.tokens).toMatchObject({ cacheWrite5m: 30, cacheWrite1h: 20 });
    expect(run.subagentUnpricedCalls).toBe(1);
    expect(run.subagentTtlExclusions).toEqual(['unknown-ttl', 'unpriced']);
  });

  it('does not invent the other duration when one cache counter is missing', async () => {
    writeSession('ttl', [
      command(0, 'review:resolve'),
      assistant(1, 'parent', { output_tokens: 1 }, [
        toolUse('launch', 'Agent', {}),
      ]),
    ]);
    writeSubagent('ttl', 'child', 'launch', [
      measuredChild(2, 'unknown', { cache_creation_input_tokens: 45 }),
      measuredChild(3, 'partial', {
        cache_creation_input_tokens: 30,
        cache_creation: { ephemeral_5m_input_tokens: 10 },
      }),
    ]);
    const [run] = await collect();
    expect(run.subagentTokens).toMatchObject({
      cacheWrite5m: 10,
      cacheWrite1h: 0,
      cacheWriteUnknownTtl: 65,
    });
    // The pre-existing price estimate still puts unknown writes at the default rate.
    expect(run.tokens).toMatchObject({ cacheWrite5m: 75, cacheWrite1h: 0 });
    expect(run.subagentTtlExclusions).toEqual(['unknown-ttl']);
    expect(run.subagentCostUsd).toBeCloseTo((75 * 5) / 1e6, 8);
  });

  it('adds a subagent, and the subagent it spawned, to the run that started it', async () => {
    writeSession('s1', [
      command(0, 'yellow-review:review:review-pr'),
      assistant(1, 'm1', { output_tokens: 1, cache_read_input_tokens: 100 }, [
        toolUse('t1', 'Agent', {}),
      ]),
      typed(9, 'unrelated'),
      assistant(10, 'm2', { output_tokens: 1 }, [toolUse('t9', 'Agent', {})]),
    ]);
    writeSubagent('s1', 'a', 't1', [
      measuredChild(
        2,
        'a1',
        {
          input_tokens: 17,
          output_tokens: 50,
          cache_creation_input_tokens: 15,
          cache_creation: { ephemeral_1h_input_tokens: 10 },
        },
        [toolUse('t2', 'Agent', {})],
        'claude-sonnet-5-5'
      ),
    ]);
    writeSubagent('s1', 'b', 't2', [
      measuredChild(
        3,
        'b1',
        { input_tokens: 6, output_tokens: 7, cache_read_input_tokens: 80 },
        undefined,
        'claude-haiku-5-5'
      ),
    ]);
    writeSubagent('s1', 'c', 't9', [
      measuredChild(11, 'c1', { output_tokens: 999 }),
    ]);

    const [run] = await collect();

    expect(run.subagentCount).toBe(2);
    expect(run.tokens.output).toBe(58);
    expect(run.subagentTokens).toEqual({
      input: 23,
      output: 57,
      cacheWrite1h: 10,
      cacheWrite5m: 0,
      cacheWriteUnknownTtl: 5,
      cacheRead: 80,
    });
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
  it('keeps every headless write at its recorded or historical rate', () => {
    const file = join(dir, 'cache.json');
    writeFileSync(
      file,
      JSON.stringify({
        total_cost_usd: 0.1,
        usage: {
          cache_creation_input_tokens: 30,
          cache_creation: {
            ephemeral_1h_input_tokens: 7,
            ephemeral_5m_input_tokens: 13,
          },
        },
      })
    );
    const [result] = baseline.readHeadless([file]);
    expect(result.tokens).toEqual({
      cacheWrite1h: 7,
      cacheWrite5m: 23,
      input: 0,
      output: 0,
      cacheRead: 0,
    });
  });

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

    const warnings: string[] = [];
    const [row] = baseline.readHeadless([file], (message: string) =>
      warnings.push(message)
    );
    expect(warnings).toEqual([
      'workflow-cost-baseline: headless input #1: skipped 1 non-JSON line(s)',
    ]);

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

  it('warns about unreadable headless files and non-JSON lines without leaking their contents', () => {
    symlinkSync('missing', join(dir, 'broken.json'));
    writeFileSync(
      join(dir, 'good.jsonl'),
      ['private line', ' ', JSON.stringify({ total_cost_usd: 2 }), ''].join(
        '\n'
      )
    );
    const result = run(
      ['--headless', dir, '--json'],
      join(dir, 'no-such-config')
    );
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).headless).toMatchObject([
      { label: 'good', costUsd: 2 },
    ]);
    expect(result.stderr).toContain('skipped unreadable file (ENOENT)');
    expect(result.stderr).toContain('skipped 1 non-JSON line(s)');
    expect(result.stderr).not.toContain('private line');
    expect(result.stderr).not.toContain(dir);
  });

  it('flags missing targets and headless files with no result without leaking paths', () => {
    const target = join(dir, 'empty.json');
    writeFileSync(target, '{"private":"data"}');
    const warnings: string[] = [];
    expect(
      baseline.readHeadless([join(dir, 'gone'), target], (warning: string) =>
        warnings.push(warning)
      )
    ).toEqual([]);
    expect(warnings.join('\n')).toContain('ENOENT');
    expect(warnings.join('\n')).toContain('no priced results');
    expect(warnings.join('\n')).not.toContain(dir);
  });

  it('fails when any explicit headless path is unavailable and reports only its position', () => {
    const input = join(dir, 'ok.json');
    writeFileSync(input, '{"total_cost_usd":1}');
    const result = run(
      ['--headless', input, '--headless', join(dir, 'private.json'), '--json'],
      dir
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('headless path #2');
    expect(result.stderr).toContain('ENOENT');
    expect(result.stderr).not.toContain('private.json');
    expect(result.stderr).not.toContain(dir);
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

describe('research provider calls', () => {
  const { measure } = createRequire(import.meta.url)(
    resolve(ROOT, 'scripts/research-provider-usage.js')
  );
  const launch = (id: string) =>
    toolUse(id, 'Agent', {
      subagent_type: 'yellow-research:research:research-conductor',
    });
  const toolResult = (toolUseId: string, content = 'ok', isError = false) => ({
    type: 'user',
    message: {
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: toolUseId,
          content,
          is_error: isError,
        },
      ],
    },
  });

  const expectedCalls = {
    ceramic: 2,
    parallel: 1,
    exa: 0,
    perplexity: 0,
    tavily: 0,
    deepwiki: 0,
    grep: 0,
  };
  it('joins the launched conductor, counts retries and polls, and deduplicates copied turns', async () => {
    const records = [
      command(0, 'yellow-research:research:deep'),
      assistant(1, 'm1', {}, [launch('t1')]),
      typed(2, 'unrelated'),
      assistant(3, 'm2', {}, [launch('t2')]),
    ];
    const files = [writeSession('s1', records), writeSession('s2', records)];
    for (const session of ['s1', 's2']) {
      const search = toolUse(
        'q1',
        'mcp__plugin_yellow-research_ceramic__ceramic_search',
        {}
      );
      writeSubagent(session, 'child', 't1', [
        assistant(4, 'a1', {}, [
          search,
          search,
          toolUse('q2', search.name, {}),
        ]),
        toolResult('q1'),
        toolResult('q2'),
        assistant(5, 'a2', {}, [
          toolUse('p1', 'mcp__plugin_yellow-research_parallel__getStatus', {}),
        ]),
        toolResult('p1'),
      ]);
      writeSubagent(session, 'other', 't2', [
        assistant(4, 'a3', {}, [
          toolUse('x1', 'mcp__plugin_yellow-research_exa__web_search_exa', {}),
        ]),
      ]);
    }
    expect(await measure(files)).toEqual([
      {
        workflow: '/research:deep',
        conductorLaunches: 1,
        tracedLaunches: 1,
        attemptedProviderCalls: expectedCalls,
        providerCalls: expectedCalls,
      },
    ]);
  });

  it('keeps repeated Skill IDs distinct and tolerates a torn metadata file', async () => {
    const skill = (id: string) =>
      toolUse(id, 'Skill', { skill: 'research:deep' });
    const file = writeSession('s1', [
      command(0, 'research:deep'),
      assistant(1, 'a1', {}, [skill('first'), launch('t1')]),
      assistant(2, 'a2', {}, [skill('second'), launch('t2')]),
    ]);
    writeSubagent('s1', 'complete', 't2', [
      assistant(3, 'a3', {}, [
        toolUse('call', 'mcp__plugin_yellow-research_exa__web_search_exa', {}),
      ]),
      toolResult('call'),
    ]);
    writeFileSync(
      join(
        dir,
        '-home-user-repo',
        's1',
        'subagents',
        'agent-partial.meta.json'
      ),
      '{'
    );
    const rows = await measure([file]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      conductorLaunches: 1,
      tracedLaunches: 0,
      attemptedProviderCalls: null,
      providerCalls: null,
    });
    expect(rows[1]).toMatchObject({
      conductorLaunches: 1,
      tracedLaunches: 1,
      attemptedProviderCalls: { exa: 1 },
      providerCalls: { exa: 1 },
    });
  });

  it('counts both provider namespaces and flags partial traces across a budget extension', async () => {
    const file = writeSession('resumed', [
      command(0, 'research:deep'),
      assistant(1, 'a1', {}, [launch('first')]),
      typed(2, 'How many requests are left?'),
      assistant(2, 'followup', {}, [launch('not-attributed')]),
      typed(
        2,
        'Continue the research workflow using the additional provider requests.'
      ),
      assistant(3, 'a2', {}, [
        toolUse('resumed-skill', 'Skill', { skill: 'research:deep' }),
        launch('second'),
      ]),
      typed(4, 'different work'),
      assistant(5, 'a3', {}, [launch('other')]),
    ]);
    writeSubagent('resumed', 'one', 'first', [
      assistant(1, 'b1', {}, [toolUse('d', 'mcp__deepwiki__ask_question', {})]),
      toolResult('d'),
    ]);
    writeSubagent('resumed', 'two', 'second', [
      assistant(3, 'b2', {}, [
        toolUse('e', 'mcp__exa__web_search_exa', {}),
        toolUse('g', 'mcp__grep__searchGitHub', {}),
      ]),
      toolResult('e'),
      toolResult('g'),
    ]);
    const trace = join(
      dir,
      '-home-user-repo',
      'resumed',
      'subagents',
      'agent-two.jsonl'
    );
    appendFileSync(trace, 'torn record\n');
    expect(await measure([file])).toMatchObject([
      {
        conductorLaunches: 2,
        tracedLaunches: 1,
        damagedLaunches: 1,
        attemptedProviderCalls: { exa: 1, grep: 1, deepwiki: 1 },
        providerCalls: { exa: 1, grep: 1, deepwiki: 1 },
      },
    ]);
  });

  it('separates PreToolUse-denied attempts from confirmed dispatches and flags malformed assistant records', async () => {
    const file = writeSession('budget', [
      command(0, 'research:deep'),
      assistant(1, 'a1', {}, [launch('deniedRun')]),
      assistant(2, 'a2', {}, [launch('malformedRun')]),
    ]);
    writeSubagent('budget', 'denied', 'deniedRun', [
      assistant(1, 'b1', {}, [
        toolUse('e1', 'mcp__plugin_yellow-research_exa__web_search_exa', {}),
        toolUse('e2', 'mcp__plugin_yellow-research_exa__web_search_exa', {}),
        toolUse('e3', 'mcp__plugin_yellow-research_exa__web_search_exa', {}),
        toolUse('e4', 'mcp__plugin_yellow-research_exa__web_search_exa', {}),
      ]),
      toolResult('e1', 'ok', false),
      toolResult('e2', 'ok', false),
      toolResult(
        'e3',
        'PreToolUse: Provider request limit reached. Finish with available results.',
        true
      ),
      toolResult('e4', 'PreToolUse hook denied tool call', true),
    ]);
    writeSubagent('budget', 'bad', 'malformedRun', [
      assistant(3, 'b2', {}, [
        toolUse('t1', 'mcp__plugin_yellow-research_tavily__tavily_search', {}),
      ]),
      { type: 'assistant', message: { id: 'bad-msg', content: 'corrupt' } },
    ]);
    expect(await measure([file])).toMatchObject([
      {
        conductorLaunches: 2,
        tracedLaunches: 1,
        damagedLaunches: 1,
        attemptedProviderCalls: { exa: 4, tavily: 1 },
        deniedProviderCalls: { exa: 2, tavily: 0 },
        pendingProviderCalls: { exa: 0, tavily: 1 },
        providerCalls: { exa: 2, tavily: 0 },
      },
    ]);
  });

  it('separates accepted provider failures from host denials and interrupted calls', async () => {
    const file = writeSession('results', [
      command(0, 'flow:deepen-plan'),
      assistant(1, 'a1', {}, [launch('c')]),
    ]);
    const exa = 'mcp__plugin_yellow-research_exa__web_search_exa';
    writeSubagent('results', 'agent', 'c', [
      assistant(
        1,
        'b1',
        {},
        ['ok', 'error', 'denied', 'pending'].map((id) => toolUse(id, exa, {}))
      ),
      toolResult('ok'),
      {
        ...toolResult('error', '403 permission denied', true),
        permissionDecision: { decision: 'accept', source: 'config' },
      },
      {
        ...toolResult('denied', 'No additional requests.', true),
        toolDenialKind: 'permission-rule',
        permissionDecision: { decision: 'reject', source: 'hook' },
      },
    ]);
    expect(await measure([file])).toMatchObject([
      {
        attemptedProviderCalls: { exa: 4 },
        deniedProviderCalls: { exa: 1 },
        pendingProviderCalls: { exa: 1 },
        failedProviderCalls: { exa: 1 },
        providerCalls: { exa: 2 },
      },
    ]);
  });

  it('uses per-tool host metadata without treating provider text as a denial', async () => {
    const file = writeSession('native', [
      command(0, 'research:deep'),
      assistant(1, 'a1', {}, [
        toolUse('e', 'mcp__claude_ai_Exa__web_search_exa', {}),
        toolUse('t', 'mcp__claude_ai_Tavily__tavily_search', {}),
        toolUse('g', 'mcp__grep__searchGitHub', {}),
      ]),
      {
        type: 'user',
        message: {
          role: 'user',
          content: [
            ...toolResult('e', '403 permission denied', true).message.content,
            ...toolResult('t', 'policy', true).message.content,
          ],
        },
        tool_result_meta: [{ id: 't', non_execution_kind: 'permission-rule' }],
      },
      {
        ...toolResult('g', 'PreToolUse hook denied tool call', true),
        permissionDecision: { decision: 'accept' },
      },
    ]);
    expect(await measure([file])).toMatchObject([
      {
        attemptedProviderCalls: { exa: 1, tavily: 1, grep: 1 },
        deniedProviderCalls: { exa: 0, tavily: 1, grep: 0 },
        failedProviderCalls: { exa: 1, tavily: 0, grep: 1 },
        providerCalls: { exa: 1, tavily: 0, grep: 1 },
      },
    ]);
  });

  it('flags malformed assistant blocks and never counts conflicting results as dispatches', async () => {
    const file = writeSession('conflict', [
      command(0, 'research:deep'),
      assistant(1, 'a1', {}, [launch('c')]),
    ]);
    writeSubagent('conflict', 'agent', 'c', [
      assistant(1, 'b1', {}, [toolUse('e', 'mcp__exa__web_search_exa', {})]),
      toolResult('e'),
      toolResult('e', 'PreToolUse hook denied tool call', true),
      assistant(2, 'b2', {}, [{ type: 'tool_use' }]),
    ]);
    expect(await measure([file])).toMatchObject([
      {
        tracedLaunches: 0,
        damagedLaunches: 1,
        attemptedProviderCalls: { exa: 1 },
        pendingProviderCalls: { exa: 1 },
        providerCalls: { exa: 0 },
      },
    ]);
  });

  it('marks a missing conductor trace as unmeasured for a skill invocation', async () => {
    const file = writeSession('s1', [
      assistant(1, 'a1', {}, [
        toolUse('s1', 'Skill', { skill: 'flow:deepen-plan' }),
        launch('t1'),
      ]),
    ]);
    expect(await measure([file])).toEqual([
      {
        workflow: '/flow:deepen-plan',
        conductorLaunches: 1,
        tracedLaunches: 0,
        attemptedProviderCalls: null,
        providerCalls: null,
      },
    ]);
  });
});
