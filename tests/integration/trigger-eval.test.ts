/**
 * Trigger eval suite (CLAUDE-315): the free half. Checks the committed eval
 * sets, the case files the runner stages for `claude plugin eval`, and the
 * scoring of its JSON output. No model call.
 */
import { spawnSync, type SpawnSyncReturns } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { delimiter, join } from 'path';

import { afterAll, describe, it, expect } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const debuggingGate = require('../../scripts/eval/trigger/compare-debugging.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const trigger = require('../../scripts/eval/trigger/run-trigger-eval.js');
const { compareDebugging } = debuggingGate;

const ROOT = join(__dirname, '..', '..');

describe('trigger eval sets', () => {
  const sets = trigger.loadSets(ROOT, []);

  it('has seed sets', () => {
    expect(sets.length).toBeGreaterThanOrEqual(3);
  });

  it.each(sets.map((s: { id: string }) => [s.id, s]))(
    '%s passes the set check',
    (_id, set) => {
      expect(trigger.checkSet(ROOT, set)).toEqual([]);
    }
  );

  it('a near-miss query in one set is not reused as a positive in the same set', () => {
    for (const set of sets) {
      const pos = new Set(
        set.data.queries
          .filter((q: { trigger: boolean }) => q.trigger)
          .map((q: { q: string }) => q.q)
      );
      for (const q of set.data.queries)
        if (!q.trigger) expect(pos.has(q.q)).toBe(false);
    }
  });
});

describe('componentInfo', () => {
  it('names a command by file path and frontmatter name', () => {
    const info = trigger.componentInfo(
      ROOT,
      'plugins/yellow-review/commands/review/review-pr.md'
    );
    expect(info.kind).toBe('command');
    expect(info.names).toEqual(['review:review-pr', 'review:pr']);
    const re = new RegExp(info.inputMatch);
    expect(
      re.test('{"skill":"yellow-review:review:review-pr","args":"42"}')
    ).toBe(true);
    expect(re.test('{"skill": "review:pr"}')).toBe(true);
    // A sibling whose name starts with the target's must not match.
    expect(re.test('{"skill":"yellow-review:review:review-pr-x"}')).toBe(false);
    expect(re.test('{"skill":"code-review","args":"42"}')).toBe(false);
  });

  it('names a skill by directory', () => {
    const info = trigger.componentInfo(
      ROOT,
      'plugins/yellow-core/skills/debugging/SKILL.md'
    );
    expect(info.kind).toBe('skill');
    expect(info.names).toEqual(['debugging']);
    expect(
      new RegExp(info.inputMatch).test('{"skill":"yellow-core:debugging"}')
    ).toBe(true);
    expect(new RegExp(info.inputMatch).test('{"skill":"debug"}')).toBe(false);
  });

  it('accepts an internal user-invocable: false skill as a target', () => {
    const set = {
      id: 'yellow-core:brainstorming',
      plugin: 'yellow-core',
      data: {
        source: 'plugins/yellow-core/skills/brainstorming/SKILL.md',
        queries: [],
      },
    };
    const errors = trigger.checkSet(ROOT, set).join('\n');
    expect(errors).not.toMatch(/user-invocable/);
    expect(errors).not.toMatch(/cannot trigger/);
  });
});

describe('debugging description acceptance', () => {
  const set = 'yellow-core:debugging';

  function results() {
    const baseline = JSON.parse(
      readFileSync(join(ROOT, 'evals', 'baseline.json'), 'utf8')
    );
    baseline.unscoredCases = [];
    // Pin the pre-change state so the test does not depend on the committed
    // baseline, which now records the accepted description (both fire).
    const isNewPositive = (row: { name: string }) =>
      row.name.endsWith('--p17') || row.name.endsWith('--p19');
    for (const row of baseline.sets[set].queries) {
      if (isNewPositive(row)) {
        row.fired = 0;
        row.rate = 0;
        row.pass = false;
      }
    }
    const candidate = structuredClone(baseline);
    for (const row of candidate.sets[set].queries) {
      if (isNewPositive(row)) {
        row.fired = 3;
        row.rate = 1;
        row.pass = true;
      }
    }
    return { baseline, candidate };
  }

  it('requires both new positives to fire', () => {
    const { baseline, candidate } = results();
    expect(compareDebugging(baseline, candidate).accepted).toBe(true);
    expect(compareDebugging(baseline, baseline)).toEqual({
      accepted: false,
      missedPositives: [
        'yellow-core--debugging--p17',
        'yellow-core--debugging--p19',
      ],
      regressions: [],
    });
  });

  it('rejects a new false positive even when both target cases improve', () => {
    const { baseline, candidate } = results();
    const nearMiss = candidate.sets[set].queries.find(
      (row: { trigger: boolean }) => !row.trigger
    );
    Object.assign(nearMiss, { fired: 3, rate: 1, pass: false });
    expect(compareDebugging(baseline, candidate)).toEqual({
      accepted: false,
      missedPositives: [],
      regressions: [nearMiss.name],
    });
  });

  it.each([
    { partial: true },
    { failedRuns: 1 },
    { unscoredCases: ['yellow-core--debugging--p17'] },
  ])('rejects incomplete results with %j before grading', (overrides) => {
    const { baseline, candidate } = results();
    expect(() =>
      compareDebugging(baseline, { ...candidate, ...overrides })
    ).toThrow('complete run');
  });

  it.each([
    ['model', 'different'],
    ['claudeVersion', 'different'],
    ['maxTurns', 3],
  ])('requires paired runs with the same %s', (key, value) => {
    const { baseline, candidate } = results();
    expect(() =>
      compareDebugging(baseline, { ...candidate, [key]: value })
    ).toThrow(`matching ${key}`);
  });

  it('rejects slices and changed inputs before grading', () => {
    const { baseline, candidate } = results();
    candidate.sets[set].queries[0].q = 'different prompt';
    expect(() => compareDebugging(baseline, candidate)).toThrow(
      'current corpus'
    );
    candidate.sets[set].queries.pop();
    expect(() => compareDebugging(baseline, candidate)).toThrow('full');
  });

  it('rejects a pass value that disagrees with the observed trigger count', () => {
    const { baseline, candidate } = results();
    const row = candidate.sets[set].queries[0];
    row.pass = !row.pass;
    expect(() => compareDebugging(baseline, candidate)).toThrow(
      'invalid scoring data'
    );
  });
});

describe('checkSet failure paths', () => {
  it('reports duplicate prompts, missing coverage, and a source plugin mismatch', () => {
    const errors = trigger.checkSet(ROOT, {
      id: 'yellow-review:example',
      plugin: 'yellow-review',
      data: {
        source: 'plugins/yellow-core/skills/debugging/SKILL.md',
        queries: [
          { q: 'Same prompt', trigger: true, split: 'train' },
          { q: ' same PROMPT ', trigger: true, split: 'train' },
        ],
      },
    });
    expect(errors).toEqual([
      'yellow-review:example: source plugin yellow-core != directory yellow-review',
      'yellow-review:example query 2: duplicate query',
      'yellow-review:example: 2 should-trigger queries (minimum 8)',
      'yellow-review:example: should-trigger queries need both train and heldout entries',
      'yellow-review:example: 0 should-not-trigger queries (minimum 8)',
      'yellow-review:example: should-not-trigger queries need both train and heldout entries',
    ]);
  });

  it('rejects a typed-only entry point', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trigger-typed-only-'));
    try {
      const source = 'plugins/example/skills/manual/SKILL.md';
      mkdirSync(join(dir, 'plugins/example/skills/manual'), {
        recursive: true,
      });
      writeFileSync(
        join(dir, source),
        '---\nname: manual\ndisable-model-invocation: true\n---\n'
      );
      expect(
        trigger.checkSet(dir, {
          id: 'example:manual',
          plugin: 'example',
          data: { source, queries: [] },
        })
      ).toContain(
        'example:manual: target sets disable-model-invocation; it cannot trigger'
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(process.platform === 'win32')('trigger eval CLI', () => {
  const script = join(ROOT, 'scripts/eval/trigger/run-trigger-eval.js');
  const set = 'yellow-review:review-pr';
  const caseId = 'yellow-review--review-pr--p06';

  function withCli(
    fake: string,
    args: string[],
    assertResult: (result: SpawnSyncReturns<string>, dir: string) => void
  ) {
    const dir = mkdtempSync(join(tmpdir(), 'trigger-cli-test-'));
    try {
      const out = join(dir, 'out');
      mkdirSync(out);
      for (const name of ['aggregate.json', 'summary.json', 'report.html']) {
        writeFileSync(join(out, name), '{"old":true}');
      }
      writeFileSync(join(dir, 'claude'), `#!/usr/bin/env node\n${fake}\n`, {
        mode: 0o755,
      });
      const result = spawnSync(
        process.execPath,
        [script, '--out', out, ...args],
        {
          env: {
            ...process.env,
            PATH: [dir, process.env.PATH].join(delimiter),
            TMPDIR: dir,
          },
          encoding: 'utf8',
        }
      );
      assertResult(result, dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('rejects an unmatched selector alongside a valid selector', () => {
    withCli('', ['--check', set, 'yellow-core:debbugging'], (result, dir) => {
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('yellow-core:debbugging');
      expect(readdirSync(join(dir, 'out')).sort()).toEqual([
        'aggregate.json',
        'report.html',
        'summary.json',
      ]);
    });
  });

  it('clears old results even when a rerun rejects a selector', () => {
    withCli('', [set, 'yellow-core:debbugging'], (result, dir) => {
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('yellow-core:debbugging');
      expect(readdirSync(join(dir, 'out'))).toEqual([]);
    });
  });

  it('requires an explicit cap when the default estimate exceeds the spending limit', () => {
    withCli('throw new Error("claude should not run");', [], (result) => {
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('pass --max-cost-usd');
      expect(result.stderr).not.toContain('claude should not run');
    });
  });

  it.each(['{"cases":', '{"cases":{}}'])(
    'rejects a malformed aggregate %s and cleans the stage',
    (payload) => {
      withCli(
        `require('fs').writeFileSync(process.argv[process.argv.indexOf('--json') + 1], ${JSON.stringify(payload)});`,
        [set],
        (result, dir) => {
          expect(result.status).toBe(2);
          expect(result.stderr).toContain('invalid aggregate.json');
          expect(existsSync(join(dir, 'out', 'summary.json'))).toBe(false);
          expect(
            readdirSync(dir).filter((name) => name.startsWith('trigger-eval-'))
          ).toEqual([]);
        }
      );
    }
  );

  it('removes stale eval outputs before a child that produces no results', () => {
    withCli('process.exitCode = 2;', [set], (result, dir) => {
      expect(result.status).toBe(2);
      expect(readdirSync(join(dir, 'out'))).toEqual([]);
    });
  });

  it('rejects duplicate case records before emitting a summary', () => {
    const aggregate = {
      cases: [
        { name: caseId, arms: { with: [{ error: 'failed' }] } },
        { name: caseId, arms: { with: [{ graders: [{ passed: true }] }] } },
      ],
    };
    withCli(
      `require('fs').writeFileSync(process.argv[process.argv.indexOf('--json') + 1], ${JSON.stringify(JSON.stringify(aggregate))});`,
      [set, '--case', caseId, '--runs', '1'],
      (result, dir) => {
        expect(result.status).toBe(2);
        expect(result.stderr).toContain(`duplicate case name: ${caseId}`);
        expect(existsSync(join(dir, 'out', 'summary.json'))).toBe(false);
      }
    );
  });

  it('validates with a zero ceiling and leaves no summary', () => {
    withCli(
      `const args = process.argv;
       if (args[args.indexOf('--max-cost-usd') + 1] !== '0') process.exit(3);
       require('fs').writeFileSync(args[args.indexOf('--json') + 1], '{"partialReason":"cost_ceiling"}');
       process.exitCode = 2;`,
      ['--validate', set],
      (result, dir) => {
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('claude plugin eval loaded all');
        expect(existsSync(join(dir, 'out', 'summary.json'))).toBe(false);
      }
    );
  });

  it.each([
    { runs: 3, graders: [{ passed: true }] },
    { runs: 1, graders: [{}] },
    { runs: 1, graders: [{ passed: 'true' }] },
  ])(
    'blocks a summary for runs=$runs and graders=$graders',
    ({ runs, graders }) => {
      const aggregate = {
        partial: false,
        cases: [{ name: caseId, arms: { with: [{ graders }] } }],
      };
      withCli(
        `require('fs').writeFileSync(process.argv[process.argv.indexOf('--json') + 1], ${JSON.stringify(JSON.stringify(aggregate))});`,
        [set, '--case', caseId, '--runs', String(runs)],
        (result, dir) => {
          expect(result.status).toBe(2);
          const summary = JSON.parse(
            readFileSync(join(dir, 'out', 'summary.json'), 'utf8')
          );
          expect(summary.unscoredCases).toEqual([caseId]);
        }
      );
    }
  );

  it.each([
    { passed: true, partial: false, childExit: 0, expected: 0 },
    { passed: false, partial: false, childExit: 0, expected: 1 },
    { passed: true, partial: true, childExit: 2, expected: 2 },
    { passed: true, partial: false, childExit: 2, expected: 2 },
  ])(
    'reports exit $expected for $passed / $partial / $childExit',
    ({ passed, partial, childExit, expected }) => {
      const aggregate = {
        partial,
        cases: [{ name: caseId, arms: { with: [{ graders: [{ passed }] }] } }],
      };
      withCli(
        `require('fs').writeFileSync(process.argv[process.argv.indexOf('--json') + 1], ${JSON.stringify(JSON.stringify(aggregate))}); process.exitCode = ${childExit};`,
        [set, '--case', caseId, '--runs', '1'],
        (result) => expect(result.status).toBe(expected)
      );
    }
  );
});

describe('stage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trigger-stage-test-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('writes one case per query with dependency plugins and the free grader', () => {
    const sets = trigger.loadSets(ROOT, ['yellow-review:review-pr']);
    const cases = trigger.stage(ROOT, sets, dir, { runs: 3, maxTurns: 2 });
    expect(cases).toHaveLength(sets[0].data.queries.length);
    expect(readdirSync(join(dir, 'plugins')).sort()).toEqual([
      'yellow-core',
      'yellow-linear',
      'yellow-review',
    ]);
    const pos = JSON.parse(
      readFileSync(
        join(dir, 'evals', 'yellow-review--review-pr--p01', 'case.yaml'),
        'utf8'
      )
    );
    expect(pos.graders).toEqual([
      expect.objectContaining({ type: 'tool_used', tool: 'Skill', min: 1 }),
    ]);
    expect(pos.plugins).toContain('../../plugins/yellow-review');
    const negName = cases.find((c: { trigger: boolean }) => !c.trigger).name;
    const neg = JSON.parse(
      readFileSync(join(dir, 'evals', negName, 'case.yaml'), 'utf8')
    );
    // tool_used defaults min to 1; a near miss needs min 0 or it can never pass.
    expect(neg.graders[0]).toEqual(expect.objectContaining({ min: 0, max: 0 }));
  });
});

describe('score', () => {
  const cases = [
    { name: 'a--p01', set: 'p:c', trigger: true, split: 'train', q: 'x' },
    { name: 'a--p02', set: 'p:c', trigger: true, split: 'heldout', q: 'y' },
    { name: 'a--n01', set: 'p:c', trigger: false, split: 'heldout', q: 'z' },
  ];
  const run = (passed: boolean, error?: string) => ({
    error,
    graders: [{ passed }],
  });

  it('turns grader verdicts into trigger rates and set metrics', () => {
    const agg = {
      cases: [
        {
          name: 'a--p01',
          arms: {
            with: [
              run(true, 'exit 1: Reached maximum number of turns (2)'),
              run(true),
              run(false),
            ],
          },
        },
        { name: 'a--p02', arms: { with: [run(false), run(false), run(true)] } },
        // Near miss: grader passes when the target stays quiet.
        { name: 'a--n01', arms: { with: [run(true), run(true), run(false)] } },
      ],
    };
    const { sets, failedRuns } = trigger.score(agg, cases);
    expect(failedRuns).toBe(0);
    const s = sets['p:c'];
    expect(s.queries.map((q: { fired: number }) => q.fired)).toEqual([2, 1, 1]);
    expect(s.recall).toBe(0.5);
    expect(s.specificity).toBe(1);
    expect(s.precision).toBe(1);
    expect(s.heldoutAccuracy).toBe(0.5);
  });

  it('counts a run that errored for another reason as failed', () => {
    const agg = {
      cases: [
        { name: 'a--p01', arms: { with: [run(false, 'exit 1: auth failed')] } },
      ],
    };
    expect(trigger.score(agg, cases.slice(0, 1)).failedRuns).toBe(1);
  });
});

describe('score fails closed', () => {
  const cases = [
    { name: 'a--p01', set: 'p:a', trigger: true, split: 'heldout', q: 'x' },
    { name: 'b--p01', set: 'p:b', trigger: true, split: 'heldout', q: 'y' },
  ];

  it('reports a selected case the aggregate lacks as unscored', () => {
    const agg = {
      cases: [
        { name: 'a--p01', arms: { with: [{ graders: [{ passed: true }] }] } },
      ],
    };
    const { sets, unscored } = trigger.score(agg, cases);
    expect(Object.keys(sets)).toEqual(['p:a']);
    expect(sets['p:a'].heldoutAccuracy).toBe(1);
    expect(unscored).toEqual(['b--p01']);
  });

  it('reports a case whose every run errored as unscored', () => {
    const agg = {
      cases: [
        { name: 'a--p01', arms: { with: [{ error: 'exit 1: auth failed' }] } },
      ],
    };
    const res = trigger.score(agg, cases.slice(0, 1));
    expect(res.unscored).toEqual(['a--p01']);
    expect(res.failedRuns).toBe(1);
    expect(res.sets).toEqual({});
  });

  it('scores nothing from an empty aggregate', () => {
    const res = trigger.score({ cases: [] }, cases);
    expect(res.sets).toEqual({});
    expect(res.unscored).toEqual(['a--p01', 'b--p01']);
  });
});

describe('caseMatches', () => {
  it('matches the CLI --case glob: * and ? only', () => {
    const name = 'yellow-core--flow-plan--p03';
    expect(trigger.caseMatches(undefined, name)).toBe(true);
    expect(trigger.caseMatches('yellow-core--flow-plan--p*', name)).toBe(true);
    expect(trigger.caseMatches('*--p0?', name)).toBe(true);
    expect(trigger.caseMatches('yellow-core--flow-plan--n*', name)).toBe(false);
    expect(trigger.caseMatches('yellow-core', name)).toBe(false);
    // Regex metacharacters in a glob are literal.
    expect(trigger.caseMatches('yellow.core*', name)).toBe(false);
  });
});
