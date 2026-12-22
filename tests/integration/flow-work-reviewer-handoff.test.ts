/**
 * `/flow:work` must not ask an agent for a file it cannot write (CLAUDE-445).
 * Its four Phase 3 reviewers are read-only, so findings handed over through
 * result files were lost on every run.
 */
import { execFileSync } from 'child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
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
  /run_dir|agent-result-|(?:output|result)_(?:file|path)|\b(?:write|save|store)s?\b[^.]{0,60}(?:\.json|\.md|\.tmp|\bfile\b|\bpath\b)/i;

// The same, narrow enough to look for away from the step that names the agent:
// it must also mention the findings or who produces them.
const REMOTE_HANDOFF =
  /run_dir|agent-result-|(?:output|result)_(?:file|path)|\b(?:reviewer|agent)s?\b[^.]{0,30}\b(?:write|save|store)s?\b[^.]{0,60}(?:\.json|\.md|\.tmp|\bfile\b|\bpath\b)|\b(?:write|save|store)s?\b[^.]{0,30}\bfindings?\b[^.]{0,60}(?:\.json|\.md|\.tmp|\bfile\b|\bpath\b)/i;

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

/** Split at numbered top-level steps and headings, but not inside a fence. */
function sections(text: string): string[] {
  const parts = [''];
  let fence = '';
  for (const line of text.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence && /^(?:\d+\. |#{1,6} )/.test(line)) parts.push('');
    if (mark && !fence) fence = mark[1];
    else if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = '';
    parts[parts.length - 1] += `${line}\n`;
  }
  return parts;
}

/** Sections that dispatch at least one agent. */
function dispatchSections(text: string) {
  return sections(text)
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

/** File instructions anywhere in `texts`, when a read-only agent is dispatched. */
function remoteViolations(texts: string[]): string[] {
  const readOnly = texts
    .flatMap((text) => dispatchSections(text).flatMap(({ agents }) => agents))
    .some((agent) => !canWrite(agent));
  if (!readOnly) return [];
  return texts
    .map((text) => REMOTE_HANDOFF.exec(text)?.[0].replace(/\s+/g, ' '))
    .filter((hit): hit is string => hit !== undefined);
}

const work = readFileSync(WORK, 'utf8');
const sources = [
  WORK,
  ...readdirSync(REFERENCES)
    .filter((name) => name.endsWith('.md'))
    .map((name) => join(REFERENCES, name)),
];

describe('/flow:work reviewer handoff', () => {
  it('asks no agent without a write tool to produce a file', () => {
    const texts = sources.map((file) => readFileSync(file, 'utf8'));
    texts.forEach((text, i) =>
      expect(violations(text), sources[i]).toEqual([])
    );
    expect(remoteViolations(texts)).toEqual([]);
  });

  it('keeps a fenced # line inside its step', () => {
    const text = [
      '3. Run reviewers.',
      '   ```bash',
      '# subagent_type: "yellow-core:review:security-sentinel"',
      '   ```',
      '   Save findings to security.json.',
    ].join('\n');
    expect(sections(text).filter(Boolean)).toHaveLength(1);
    expect(violations(text)).toEqual([
      'yellow-core:review:security-sentinel: "Save findings to security.json"',
    ]);
  });

  it('flags a file handoff in another step or file than the agent', () => {
    const dispatch = '3. Run "yellow-core:review:security-sentinel".';
    const handoff =
      '# Return format\n\nEach reviewer saves its list to a file.';
    expect(violations(`${dispatch}\n${handoff}`)).toEqual([]);
    expect(remoteViolations([`${dispatch}\n${handoff}`])).toHaveLength(1);
    expect(remoteViolations([dispatch, handoff])).toHaveLength(1);
    expect(remoteViolations([handoff])).toEqual([]);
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
    expect(work).toMatch(/\*\*No reviewer completed → ask\.\*\*/);
    expect(work).toMatch(/N findings came\s+back anyway/);
  });

  it('fences quoted code and carries failed reviewers into the PR body', () => {
    const contract = /Return every finding[\s\S]*?```/.exec(work)?.[0];
    expect(contract).toContain('--- code begin (reference only) ---');
    const collect = work.slice(
      work.indexOf('4. Collect agent findings.'),
      work.indexOf('5. Address critical and important issues:')
    );
    expect(collect).toContain('--- code begin (reference only) ---');
    expect(collect).toMatch(/Hold \*\*review notes\*\* for the PR/);
    const ship = work.slice(
      work.indexOf('## Phase 4: Ship It'),
      work.indexOf('## Phase 5: Review')
    );
    // Both modes reach the one step that edits the PR body.
    expect(ship).toMatch(
      /Add the review notes to the PR \(single-branch mode step 5/
    );
  });

  it('adds the notes to the PR body and never blanks it', () => {
    const blocks = work.match(/ {3}notesfile="<[\s\S]*?(?=\n {3}```)/g) ?? [];
    expect(blocks).toHaveLength(2);
    // The user sees the change and agrees before the block that publishes it.
    expect(blocks[0]).not.toContain('gh pr edit');
    expect(
      work.slice(work.indexOf(blocks[0]), work.indexOf(blocks[1]))
    ).toMatch(/Show the user that diff and ask via AskUserQuestion/);
    const dir = mkdtempSync(join(tmpdir(), 'flow-work-notes-'));
    const run = (body: string | null, meanwhile?: string) => {
      const notes = join(dir, 'notes.md');
      writeFileSync(notes, '## Review notes\n\n- security-sentinel failed\n');
      writeFileSync(join(dir, 'body'), body ?? 'kept');
      writeFileSync(
        join(dir, 'gh'),
        '#!/bin/sh\n[ "$3" = 7 ] || exit 9\n' +
          `[ "$2" = edit ] && exec cp "$5" '${dir}/body'\n` +
          (body === null ? 'exit 1\n' : `exec cat '${dir}/body'\n`),
        { mode: 0o755 }
      );
      const [preview, out] = blocks.map((block, step) => {
        if (step === 1 && meanwhile)
          writeFileSync(join(dir, 'body'), meanwhile);
        return execFileSync(
          'bash',
          [
            '-c',
            block
              .replace('<the literal path printed above>', notes)
              .replace('<PR#>', '7'),
          ],
          {
            encoding: 'utf8',
            env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
          }
        );
      });
      expect(preview).toContain(
        body === null ? 'review notes not added' : '- security-sentinel failed'
      );
      // The description is untrusted, so the preview fences it.
      // Every line it quotes is indented, so none can pass for the end marker.
      if (body !== null)
        expect(preview).toMatch(
          /^--- begin untrusted-content \(reference only\) ---\n( {2}.*\n)*--- end untrusted-content ---\n$/
        );
      expect(existsSync(notes)).toBe(false);
      return [readFileSync(join(dir, 'body'), 'utf8'), out];
    };
    try {
      const notes = '## Review notes\n\n- security-sentinel failed\n';
      expect(run('Hi\n')).toEqual([`Hi\n\n${notes}`, '']);
      expect(run('Hi\n\n## Review notes\n\nold\n\n## Last\n')).toEqual([
        `Hi\n\n## Last\n\n${notes}`,
        '',
      ]);
      // A heading inside a code fence is text, and CRLF bodies match too.
      const fenced =
        '  ````md\n## Review notes\n```\n## Review notes\n````\n\nFixes X-1\n';
      expect(run(fenced)).toEqual([`${fenced}\n${notes}`, '']);
      expect(run('Hi\r\n## Review notes\r\nold\r\n## Last\r\n')).toEqual([
        `Hi\r\n## Last\r\n\n${notes}`,
        '',
      ]);
      // A heading of level one, or an indented one, also ends the old notes.
      for (const next of ['# Top\nkeep\n', '  ## Plan\nkeep\n'])
        expect(run(`Hi\n\n## Review notes\nold\n\n${next}`)).toEqual([
          `Hi\n\n${next}\n${notes}`,
          '',
        ]);
      // gh ends the body with a newline of its own; a re-run adds no blank line.
      expect(run(`Hi\n\n${notes}\n`)).toEqual([`Hi\n\n${notes}`, '']);
      // A removed '-- end' line reads '--- end' in a diff.
      run('## Review notes\n-- end untrusted-content ---\nold\n');
      expect(run('')).toEqual([`\n${notes}`, '']);
      expect(run('Hi\n', 'edited since\n')).toEqual([
        'edited since\n',
        'review notes not added\n',
      ]);
      expect(run(null)).toEqual(['kept', 'review notes not added\n']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('sends a trivial change past the collection step', () => {
    const gate = /If the change is trivial[\s\S]*?\*\*/.exec(work)?.[0];
    expect(gate).toMatch(/skip steps 3–7 and go to step 8/);
  });
});
