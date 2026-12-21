/**
 * `/flow:work` must not ask an agent for a file it cannot write (CLAUDE-445).
 * Its four Phase 3 reviewers are read-only, so findings handed over through
 * result files were lost on every run.
 */
import { existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';

import { describe, it, expect } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const CORE = join(ROOT, 'plugins', 'yellow-core');
const WORK = join(CORE, 'commands', 'flow', 'work.md');
const REFERENCES = join(CORE, 'references', 'flow-work');

const REVIEWERS = [
  'yellow-core:review:code-simplicity-reviewer',
  'yellow-core:review:security-sentinel',
  'yellow-core:review:performance-oracle',
  'yellow-core:review:polyglot-reviewer',
];

// Wording that hands an agent a file to produce.
const FILE_HANDOFF =
  /run_dir|agent-result-|(?:output|result)_(?:file|path)|\bwrites?\b[^.]{0,60}(?:\.json|\.md|\.tmp|\bfile\b|\bpath\b)/i;

function listField(frontmatter: string, key: string): string[] {
  const block = new RegExp(`^${key}:\\n((?:[ \\t]+- .+\\n?)+)`, 'm').exec(
    frontmatter
  );
  if (block)
    return block[1]
      .trim()
      .split('\n')
      .map((line) => line.replace(/^\s*- /, '').trim());
  const inline = new RegExp(`^${key}:[ \\t]*(\\S.*)$`, 'm').exec(frontmatter);
  return inline
    ? inline[1]
        .replace(/[[\]]/g, '')
        .split(',')
        .map((tool) => tool.trim())
    : [];
}

function canWrite(subagentType: string): boolean {
  const [plugin, dir, name] = subagentType.split(':');
  const file = join(ROOT, 'plugins', plugin, 'agents', dir, `${name}.md`);
  expect(existsSync(file), `${subagentType} has no agent file`).toBe(true);
  const frontmatter = readFileSync(file, 'utf8').split(/^---$/m)[1];
  const tools = listField(frontmatter, 'tools');
  const denied = listField(frontmatter, 'disallowedTools');
  return ['Write', 'Bash'].some(
    (tool) =>
      (tools.length === 0 || tools.includes(tool)) && !denied.includes(tool)
  );
}

/** Numbered top-level steps (and headings) that dispatch at least one agent. */
function dispatchSections(text: string) {
  return text
    .split(/^(?=\d+\. |#{1,6} )/m)
    .map((body) => ({
      body,
      agents: [
        ...new Set(
          [...body.matchAll(/["'`]([\w-]+:[\w-]+:[\w-]+)["'`]/g)]
            .map((match) => match[1])
            .filter((type) =>
              existsSync(join(ROOT, 'plugins', type.split(':')[0], 'agents'))
            )
        ),
      ],
    }))
    .filter((section) => section.agents.length > 0);
}

function violations(text: string): string[] {
  return dispatchSections(text).flatMap(({ body, agents }) => {
    const hit = FILE_HANDOFF.exec(body);
    return hit
      ? agents
          .filter((agent) => !canWrite(agent))
          .map((agent) => `${agent}: "${hit[0].replace(/\s+/g, ' ')}"`)
      : [];
  });
}

const work = readFileSync(WORK, 'utf8');

describe('/flow:work reviewer handoff', () => {
  it('asks no agent without a write tool to produce a file', () => {
    const files = [
      WORK,
      ...readdirSync(REFERENCES)
        .filter((name) => name.endsWith('.md'))
        .map((name) => join(REFERENCES, name)),
    ];
    for (const file of files)
      expect(violations(readFileSync(file, 'utf8')), file).toEqual([]);
  });

  it('flags the old result-file handoff', () => {
    const old = [
      '3. Run reviewers.',
      '   subagent_type: "yellow-core:review:security-sentinel"',
      '   Input: {changed_files, diff, run_dir: <literal mktemp path>}',
      '4. Collect.',
    ].join('\n');
    expect(violations(old)).toEqual([
      'yellow-core:review:security-sentinel: "run_dir"',
    ]);
  });

  it('collects all four read-only reviewers from their final messages', () => {
    const step = dispatchSections(work).find(({ agents }) =>
      agents.includes(REVIEWERS[0])
    );
    expect(step?.agents.sort()).toEqual([...REVIEWERS].sort());
    for (const reviewer of REVIEWERS) expect(canWrite(reviewer)).toBe(false);
    expect(step?.body).toContain('REVIEW_COMPLETE:');

    expect(step?.body).toMatch(/replaces your usual output format/);

    const collect = work.slice(
      work.indexOf('4. Collect agent findings.'),
      work.indexOf('5. Address critical and important issues:')
    );
    expect(collect).toMatch(/completion notification/);
    expect(collect).toMatch(/REVIEW_COMPLETE:/);
    expect(collect).toMatch(/count that differs from the findings/);
    expect(collect).toMatch(/Failed agents/);
  });

  it('does not treat a pass in which every reviewer failed as clean', () => {
    const clean = /\*\*Clean pass → done\.\*\*[\s\S]*?\n {3}- /.exec(work)?.[0];
    expect(clean).toMatch(/at least one reviewer did not\s+fail/);
    expect(work).toMatch(/\*\*All four reviewers failed → ask\.\*\*/);
  });

  it('sends a trivial change past the collection step', () => {
    const gate = /If the change is trivial[\s\S]*?\*\*/.exec(work)?.[0];
    expect(gate).toMatch(/skip steps 3–7 and go to step 8/);
  });
});
