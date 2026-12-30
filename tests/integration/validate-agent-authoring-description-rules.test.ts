/**
 * Integration test for the two description rules in
 * scripts/validate-agent-authoring.js that reach beyond SKILL.md:
 *
 *   RULE 15d on agents and commands: a multi-line `description:` is an
 *     advisory (stdout, exit 0), as it already is for SKILL.md.
 *   RULE 23: per-plugin description totals against a committed baseline.
 *     Growth is an error; a drop or a stale entry is a notice.
 *
 * RULE 23 runs in a fixture tree only when VALIDATE_DESCRIPTION_BASELINE
 * names a baseline, so the other validator tests never see it.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { runValidator, writeAgent } from './helpers/validator-harness';

const VALIDATOR = resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'validate-agent-authoring.js'
);

const TEN = 'abcdefghij';

function command(descriptionLines: string, extra = ''): string {
  return `---\nname: demo:cmd\n${descriptionLines}\n${extra}allowed-tools:\n  - Read\n---\n\nBody.\n`;
}

function agent(descriptionLines: string): string {
  return `---\nname: demo-agent\n${descriptionLines}\ntools:\n  - Read\n---\n\nBody.\n`;
}

function skill(descriptionLines: string): string {
  return `---\nname: demo-skill\n${descriptionLines}\n---\n\n## What It Does\n\nX.\n\n## When to Use\n\nX.\n\n## Usage\n\nX.\n`;
}

describe('validate-agent-authoring description rules', () => {
  let root: string;
  let plugins: string;
  let baselineFile: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'description-rules-'));
    plugins = join(root, 'plugins');
    baselineFile = join(root, 'baseline.json');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function writeBaseline(entries: Record<string, number>, unit = 'chars') {
    writeFileSync(baselineFile, JSON.stringify({ unit, plugins: entries }));
  }

  // stdout and stderr together: errors go to stderr, the rest to stdout.
  function runBudget(args: string[] = [], nodeArgs: string[] = []) {
    const result = spawnSync('node', [...nodeArgs, VALIDATOR, ...args], {
      env: {
        ...process.env,
        VALIDATE_PLUGINS_DIR: plugins,
        VALIDATE_DESCRIPTION_BASELINE: baselineFile,
      },
      encoding: 'utf8',
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  // alpha: command 10 + agent 10 + skill 10 and when_to_use 5 = 35 chars.
  function writeAlpha() {
    writeAgent(
      plugins,
      'alpha/commands/demo/cmd.md',
      command(`description: ${TEN}`)
    );
    writeAgent(
      plugins,
      'alpha/agents/demo-agent.md',
      agent(`description: ${TEN}`)
    );
    writeAgent(
      plugins,
      'alpha/skills/demo-skill/SKILL.md',
      skill(`description: ${TEN}\nwhen_to_use: abcde`)
    );
  }

  describe('RULE 15d on agents and commands', () => {
    it('warns on a block-scalar description in an agent', () => {
      writeAgent(
        plugins,
        'alpha/agents/demo-agent.md',
        agent('description: >\n  Folded fixture. Use when testing.')
      );
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).toContain('[RULE 15d advisory]');
      expect(stdout).toContain('agents/demo-agent.md');
    });

    it('warns on a wrapped quoted description in a command', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command("description:\n  'Wrapped fixture. Use when\n  testing.'")
      );
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).toContain('[RULE 15d advisory]');
      expect(stdout).toContain('commands/demo/cmd.md');
    });

    it('stays silent on single-line descriptions', () => {
      writeAlpha();
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).not.toContain('RULE 15d');
    });

    it('stays silent on a long description kept on one line by prettier-ignore', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(
          `# prettier-ignore\ndescription: ${'Long fixture text. '.repeat(10)}`
        )
      );
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).not.toContain('RULE 15d');
    });

    it('fails on a command whose frontmatter is not valid YAML', () => {
      // A duplicate key: the budget cannot count this file, so it must not pass.
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(`description: ${TEN}\ndescription: ${TEN}`)
      );
      const { status, stderr } = runValidator(plugins);
      expect(status).toBe(1);
      expect(stderr).toContain(
        'commands/demo/cmd.md: malformed YAML frontmatter'
      );
    });

    it('reports a SKILL.md violation once', () => {
      writeAgent(
        plugins,
        'alpha/skills/demo-skill/SKILL.md',
        skill('description: >\n  Folded fixture. Use when testing.')
      );
      const { stdout } = runValidator(plugins);
      expect(stdout.match(/RULE 15d/g)).toHaveLength(1);
    });

    it.each([
      [
        'double-quoted key with folded block scalar in command',
        'alpha/commands/demo/cmd.md',
        command('"description": >-\n  Folded under double-quoted key.'),
      ],
      [
        'double-quoted key with folded block scalar in agent',
        'alpha/agents/demo-agent.md',
        agent('"description": >\n  Folded under double-quoted key.'),
      ],
      [
        'single-quoted key with literal block scalar in skill',
        'alpha/skills/demo-skill/SKILL.md',
        skill(
          "'description': |\n  Literal under single-quoted key. Use when testing."
        ),
      ],
      [
        'double-quoted key with wrapped quoted description in command',
        'alpha/commands/demo/cmd.md',
        command('"description": \'Wrapped\n  under double-quoted key.\''),
      ],
      [
        'single-quoted key with value pushed onto the next line in command',
        'alpha/commands/demo/cmd.md',
        command(
          "'description':\n  'Pushed to next line under single-quoted key.'"
        ),
      ],
      [
        'unquoted key with single-line value pushed onto the next line',
        'alpha/commands/demo/cmd.md',
        command("description:\n  'Single line on next line.'"),
      ],
    ])('warns on %s', (_label, relPath, body) => {
      writeAgent(plugins, relPath, body);
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).toContain('[RULE 15d advisory]');
      expect(stdout).toContain(relPath);
    });

    it('stays silent on single-line descriptions under quoted keys', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(`"description": "${TEN}"`)
      );
      writeAgent(
        plugins,
        'alpha/agents/demo-agent.md',
        agent(`'description': '${TEN}'`)
      );
      writeAgent(
        plugins,
        'alpha/skills/demo-skill/SKILL.md',
        skill(`"description": "${TEN} Use when testing."`)
      );
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).not.toContain('RULE 15d');
    });

    it('stays silent on a single-line description followed by an indented comment', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(`description: ${TEN}\n  # indented YAML comment`)
      );
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).not.toContain('RULE 15d');
    });

    it('stays silent on a nested metadata.description block when top-level description is single-line', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(
          `description: ${TEN}\nmetadata:\n  description: >\n    nested block`
        )
      );
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).not.toContain('RULE 15d');
    });

    it.each([
      [
        'command',
        'alpha/commands/demo/cmd.md',
        command('description: >\n  Folded fixture. Use when testing.'),
      ],
      [
        'agent',
        'alpha/agents/demo-agent.md',
        agent('description: |\n  Literal fixture. Use when testing.'),
      ],
      [
        'skill',
        'alpha/skills/demo-skill/SKILL.md',
        skill('description: >\n  Folded fixture. Use when testing.'),
      ],
    ])('warns on a CRLF %s frontmatter with a block-scalar description', (_kind, relPath, body) => {
      writeAgent(plugins, relPath, body.replaceAll('\n', '\r\n'));
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).toContain('[RULE 15d advisory]');
      expect(stdout).toContain(relPath);
    });

    it.each([
      [
        'command',
        'alpha/commands/demo/cmd.md',
        command('description: Wrapped fixture text\nallowed-for: something else'),
      ],
      [
        'agent',
        'alpha/agents/demo-agent.md',
        agent('description: Wrapped fixture text\nallowed-for: something else'),
      ],
      [
        'skill',
        'alpha/skills/demo-skill/SKILL.md',
        skill(
          'description: Wrapped fixture text\nallowed-for: something else\n'
        ),
      ],
    ])(
      'does not warn 15d or fail RULE 23 when an unindented colon continuation in a %s becomes a new YAML key',
      (kind, relPath, body) => {
        writeAgent(plugins, relPath, body);
        const withoutBaseline = runValidator(plugins);
        expect(withoutBaseline.stdout).not.toContain('RULE 15d');
        expect(withoutBaseline.stderr).not.toContain('malformed YAML');
        // description is truncated to the first line, which is still a string,
        // so RULE 23 has nothing to count as missing. Documented, not warned:
        // the same valid-YAML shape exists in plugin frontmatter.
        writeBaseline({ alpha: 1000 });
        const withBaseline = runBudget();
        expect(withBaseline.status).toBe(0);
        expect(withBaseline.output).not.toContain('RULE 15d');
        expect(withBaseline.output).not.toContain('malformed YAML');
        expect(withBaseline.output).not.toContain('no string `description:`');
        // "Wrapped fixture text" is 20 chars; assert the count so a skipped
        // entry cannot pass these negative assertions alone.
        const kindCounts = {
          command: 'commands 20, agents 0, skills 0',
          agent: 'commands 0, agents 20, skills 0',
          skill: 'commands 0, agents 0, skills 20',
        };
        expect(withBaseline.output).toContain(
          `Description budget: 20 chars (${kindCounts[kind]})`
        );
      }
    );
  });

  describe('RULE 23 description budget', () => {
    it('reads each Markdown path once across the budget and per-file rules', () => {
      writeAlpha();
      const overlap = 'alpha/commands/demo/agents/both.md';
      writeAgent(plugins, overlap, '\uFEFF' + command(`description: ${TEN}`));
      writeBaseline({ alpha: 35 });

      // Observe disk reads in the validator process, below the shared cache.
      const hook = join(root, 'reads.cjs');
      writeFileSync(
        hook,
        `const fs = require('node:fs');
         const read = fs.readFileSync;
         fs.readFileSync = (file, ...args) => {
           if (typeof file === 'string' && file.endsWith('.md')) {
             fs.appendFileSync(__dirname + '/reads.log', file + '\\n');
           }
           return read(file, ...args);
         };`
      );
      const { status, output } = runBudget([], ['--require', hook]);
      expect(status).toBe(1);
      expect(output.match(/leading UTF-8 BOM/g)).toHaveLength(1);
      expect(output).toContain('Description budget: 35 chars');
      const reads = readFileSync(join(root, 'reads.log'), 'utf8');
      expect(reads.trimEnd().split('\n').sort()).toEqual([
        join(plugins, 'alpha/agents/demo-agent.md'),
        join(plugins, overlap),
        join(plugins, 'alpha/commands/demo/cmd.md'),
        join(plugins, 'alpha/skills/demo-skill/SKILL.md'),
      ]);
    });

    it('is skipped in a fixture run that names no baseline', () => {
      writeAlpha();
      const { status, stdout } = runValidator(plugins);
      expect(status).toBe(0);
      expect(stdout).not.toContain('Description budget');
    });

    it('passes at the baseline and prints the split by kind', () => {
      writeAlpha();
      writeBaseline({ alpha: 35 });
      const { status, output } = runBudget();
      expect(status).toBe(0);
      expect(output).toContain(
        'Description budget: 35 chars (commands 10, agents 10, skills 15)'
      );
      expect(output).not.toContain('RULE 23');
    });

    it('fails above the baseline, naming the plugin, numbers and command', () => {
      writeAlpha();
      writeBaseline({ alpha: 34 });
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain(
        'RULE 23 — alpha: description total 35 chars is over its baseline 34 (+1)'
      );
      expect(output).toContain('pnpm update:description-baseline');
    });

    it('passes below the baseline with a notice', () => {
      writeAlpha();
      writeBaseline({ alpha: 40 });
      const { status, output } = runBudget();
      expect(status).toBe(0);
      expect(output).toContain(
        '[RULE 23 notice] alpha: description total 35 chars is under its baseline 40 (-5)'
      );
    });

    it('treats a plugin with no baseline entry as baseline 0', () => {
      writeAlpha();
      writeBaseline({});
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain('is over its baseline 0 (+35)');
    });

    it('notes a baseline entry whose plugin directory is gone', () => {
      writeAlpha();
      writeBaseline({ alpha: 35, gone: 9 });
      const { status, output } = runBudget();
      expect(status).toBe(0);
      expect(output).toContain(
        '[RULE 23 notice] baseline entry "gone" has no plugin directory'
      );
    });

    it('does not count generated codex and cursor skill copies', () => {
      writeAlpha();
      for (const target of ['codex', 'cursor']) {
        writeAgent(
          plugins,
          `alpha/${target}/skills/demo-skill/SKILL.md`,
          skill(`description: ${TEN}`)
        );
      }
      writeBaseline({ alpha: 35 });
      expect(runBudget().status).toBe(0);
    });

    it('skips commands with a boolean disable-model-invocation: true only', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/hidden.md',
        command(`description: ${TEN}`, 'disable-model-invocation: true\n')
      );
      writeAgent(
        plugins,
        'alpha/commands/demo/quoted.md',
        command(`description: ${TEN}`, 'disable-model-invocation: "true"\n')
      );
      writeAgent(
        plugins,
        'alpha/commands/demo/plain.md',
        command(`description: ${TEN}`)
      );
      writeBaseline({ alpha: 20 });
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain('Description budget: 20 chars');
      expect(output).toContain(
        'commands/demo/quoted.md: RULE 25 — `disable-model-invocation` must be the boolean'
      );
    });

    it.each([
      ['a non-string description', command('description: 12345')],
      ['no description key', command('argument-hint: x')],
      ['an empty description', command("description: ''")],
      ['no frontmatter', '# Command\n\nBody.\n'],
    ])('fails on a command with %s, which it cannot count', (_label, body) => {
      writeAgent(plugins, 'alpha/commands/demo/cmd.md', body);
      writeBaseline({ alpha: 0 });
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain(
        'commands/demo/cmd.md: no string `description:`'
      );
    });

    it.each([
      [
        'command',
        'alpha/commands/demo/cmd.md',
        '\uFEFF' + command(`description: ${TEN}`),
      ],
      [
        'agent',
        'alpha/agents/demo-agent.md',
        '\uFEFF' + agent(`description: ${TEN}`),
      ],
      [
        'skill',
        'alpha/skills/demo-skill/SKILL.md',
        '\uFEFF' + skill(`description: ${TEN} Use when testing.`),
      ],
    ])(
      'distinguishes a leading UTF-8 BOM in a %s from missing frontmatter or description',
      (_kind, relPath, body) => {
        writeAgent(plugins, relPath, body);
        const withoutBaseline = runValidator(plugins);
        expect(withoutBaseline.status).toBe(1);
        expect(withoutBaseline.stderr).toContain('leading UTF-8 BOM');
        expect(withoutBaseline.stderr).not.toContain('missing frontmatter');
        expect(withoutBaseline.stderr).not.toContain('RULE 18');
        expect(withoutBaseline.stdout).not.toContain('RULE 15c');

        writeBaseline({ alpha: 0 });
        const withBaseline = runBudget();
        expect(withBaseline.status).toBe(1);
        expect(withBaseline.output.match(/leading UTF-8 BOM/g)).toHaveLength(1);
        expect(withBaseline.output).toContain(relPath);
        expect(withBaseline.output).not.toContain('no string `description:`');
        expect(withBaseline.output).not.toContain('missing frontmatter');
        expect(withBaseline.output).not.toContain('RULE 15c');
        expect(withBaseline.output).not.toContain('RULE 18');
      }
    );

    it('reports a leading UTF-8 BOM once when the path matches both command and agent walks', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/agents/both.md',
        '\uFEFF' + command(`description: ${TEN}`)
      );
      const withoutBaseline = runValidator(plugins);
      expect(withoutBaseline.status).toBe(1);
      expect((withoutBaseline.stderr.match(/leading UTF-8 BOM/g) || []).length).toBe(1);
      expect(withoutBaseline.stderr).toContain('commands/demo/agents/both.md');

      writeBaseline({ alpha: 0 });
      const withBaseline = runBudget();
      expect(withBaseline.status).toBe(1);
      expect((withBaseline.output.match(/leading UTF-8 BOM/g) || []).length).toBe(1);
      expect(withBaseline.output).toContain('commands/demo/agents/both.md');
      expect(withBaseline.output).not.toContain('no string `description:`');
    });

    it('fails on a skill with no description', () => {
      writeAgent(
        plugins,
        'alpha/skills/demo-skill/SKILL.md',
        skill('user-invocable: true')
      );
      writeBaseline({ alpha: 0 });
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain('SKILL.md: no string `description:`');
    });

    it('counts each file once, and only skills/<name>/SKILL.md as a skill', () => {
      writeAlpha();
      // In both the command and the agent file lists.
      writeAgent(
        plugins,
        'alpha/commands/demo/agents/both.md',
        command(`description: ${TEN}`)
      );
      // Under skills/ but not skill manifests.
      writeAgent(
        plugins,
        'alpha/skills/demo-skill/agents/helper.md',
        agent(`description: ${TEN}`)
      );
      writeAgent(
        plugins,
        'alpha/skills/demo-skill/nested/SKILL.md',
        skill(`description: ${TEN}`)
      );
      writeBaseline({ alpha: 45 });
      const { output } = runBudget();
      expect(output).toContain(
        'Description budget: 45 chars (commands 20, agents 10, skills 15)'
      );
    });

    it('gives a plugin with no counted files a total of 0', () => {
      writeAgent(plugins, 'empty/README.md', '# Empty\n');
      writeBaseline({ empty: 5 });
      const { status, output } = runBudget();
      expect(status).toBe(0);
      expect(output).toContain(
        '[RULE 23 notice] empty: description total 0 chars is under its baseline 5 (-5)'
      );
    });

    it.each([
      ['a string', '35'],
      ['negative', -1],
      ['fractional', 35.5],
    ])('fails on a baseline entry that is %s', (_label, entry) => {
      writeAlpha();
      writeFileSync(
        baselineFile,
        JSON.stringify({ unit: 'chars', plugins: { alpha: entry } })
      );
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain(
        'RULE 23 — alpha: baseline entry must be a non-negative integer'
      );
    });

    it.each([
      ['an array', [35]],
      ['null', null],
    ])('fails when the baseline plugins value is %s', (_label, value) => {
      writeAlpha();
      writeFileSync(
        baselineFile,
        JSON.stringify({ unit: 'chars', plugins: value })
      );
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain('a `plugins` object');
    });

    it('fails when the baseline file is not valid JSON', () => {
      writeAlpha();
      writeFileSync(baselineFile, '{ "unit": "chars", ');
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain(
        'RULE 23 — cannot read the description baseline'
      );
    });

    it('counts a CRLF file the same as its LF twin', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(`description: ${TEN}`).replace(/\n/g, '\r\n')
      );
      writeBaseline({ alpha: 10 });
      const { status, output } = runBudget();
      expect(status).toBe(0);
      expect(output).not.toContain('RULE 23');
    });

    it('fails when the baseline unit is not chars', () => {
      writeAlpha();
      writeBaseline({ alpha: 35 }, 'tokens');
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain('must have `"unit": "chars"`');
    });

    it('fails when the baseline file is missing', () => {
      writeAlpha();
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain(
        'RULE 23 — cannot read the description baseline'
      );
    });

    it('--update-description-baseline writes sorted entries and drops stale ones', () => {
      writeAgent(
        plugins,
        'beta/commands/demo/cmd.md',
        command(`description: ${TEN}`)
      );
      writeAlpha();
      writeBaseline({ gone: 9, beta: 99 });
      const { status } = runBudget(['--update-description-baseline']);
      expect(status).toBe(0);
      expect(readFileSync(baselineFile, 'utf8')).toBe(
        '{\n  "unit": "chars",\n  "plugins": {\n    "alpha": 35,\n    "beta": 10\n  }\n}\n'
      );
    });

    it('names the largest descriptions when a plugin is over its baseline', () => {
      writeAlpha();
      writeBaseline({ alpha: 34 });
      const { output } = runBudget();
      expect(output).toContain('Largest: ');
      expect(output).toContain('skills/demo-skill/SKILL.md (15)');
    });

    it.each([
      ['no description', agent('model: sonnet')],
      ['a non-string description', agent('description: 12345')],
    ])('fails on an agent with %s', (_label, body) => {
      writeAgent(plugins, 'alpha/agents/demo-agent.md', body);
      writeBaseline({ alpha: 0 });
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output).toContain(
        'agents/demo-agent.md: no string `description:`'
      );
    });

    it('does not count or flag a skill with disable-model-invocation: true', () => {
      writeAgent(
        plugins,
        'alpha/skills/demo-skill/SKILL.md',
        skill('disable-model-invocation: true')
      );
      // RULE 25 needs a visible description naming the typed form.
      const notice = 'Typed-only - /alpha:demo-skill.';
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command(`description: ${notice}`)
      );
      writeBaseline({ alpha: notice.length });
      const { status, output } = runBudget();
      expect(status).toBe(0);
      expect(output).not.toContain('RULE 23');
    });

    it('reports a command with malformed YAML once, as malformed', () => {
      writeAgent(
        plugins,
        'alpha/commands/demo/cmd.md',
        command('description: "unclosed')
      );
      writeBaseline({ alpha: 0 });
      const { status, output } = runBudget();
      expect(status).toBe(1);
      expect(output.match(/malformed YAML frontmatter/g)).toHaveLength(1);
      expect(output).not.toContain('no string `description:`');
    });

    describe('--update-description-baseline refuses to write', () => {
      const updateFlag = ['--update-description-baseline'];

      it.each([
        ['an undescribed command', command('argument-hint: x'), 'no string'],
        [
          'a command with malformed YAML',
          command('description: "unclosed'),
          'malformed YAML frontmatter',
        ],
      ])('over %s', (_label, body, message) => {
        writeAlpha();
        writeAgent(plugins, 'alpha/commands/demo/broken.md', body);
        writeBaseline({ alpha: 35 });
        const before = readFileSync(baselineFile, 'utf8');
        const { status, output } = runBudget(updateFlag);
        expect(status).toBe(1);
        expect(output).toContain(message);
        expect(output).toContain('Baseline not written');
        expect(readFileSync(baselineFile, 'utf8')).toBe(before);
      });

      it('over an agent with no frontmatter', () => {
        writeAlpha();
        writeAgent(plugins, 'alpha/agents/bare.md', '# Agent\n\nBody.\n');
        writeBaseline({ alpha: 35 });
        const before = readFileSync(baselineFile, 'utf8');
        const { status, output } = runBudget(updateFlag);
        expect(status).toBe(1);
        expect(output).toContain('agents/bare.md: no YAML frontmatter');
        expect(output).toContain('Baseline not written');
        expect(readFileSync(baselineFile, 'utf8')).toBe(before);
      });

      it.each([
        [
          'command',
          'alpha/commands/demo/bom.md',
          '\uFEFF' + command(`description: ${TEN}`),
          'commands/demo/bom.md',
        ],
        [
          'agent',
          'alpha/agents/bom-agent.md',
          '\uFEFF' + agent(`description: ${TEN}`),
          'agents/bom-agent.md',
        ],
        [
          'skill',
          'alpha/skills/bom-skill/SKILL.md',
          '\uFEFF' + skill(`description: ${TEN} Use when testing.`),
          'skills/bom-skill/SKILL.md',
        ],
      ])('over a %s with a leading UTF-8 BOM', (_kind, relPath, body, listed) => {
        writeAlpha();
        writeAgent(plugins, relPath, body);
        writeBaseline({ alpha: 35 });
        const before = readFileSync(baselineFile, 'utf8');
        const { status, output } = runBudget(updateFlag);
        expect(status).toBe(1);
        expect(output).toContain(`${listed}: leading UTF-8 BOM`);
        expect(output).toContain('Baseline not written');
        expect(output).not.toContain('no string `description:`');
        expect(output).not.toContain('no YAML frontmatter');
        expect(readFileSync(baselineFile, 'utf8')).toBe(before);
      });

      it('in a fixture run that names no baseline', () => {
        writeAlpha();
        const result = spawnSync('node', [VALIDATOR, ...updateFlag], {
          env: { ...process.env, VALIDATE_PLUGINS_DIR: plugins },
          encoding: 'utf8',
        });
        expect(result.status).toBe(1);
        expect(result.stderr).toContain('needs VALIDATE_DESCRIPTION_BASELINE');
      });
    });

    describe('CLI flag validation', () => {
      it.each([
        ['--unknown'],
        ['--update-description-baselines'],
        ['unexpected'],
      ])('rejects unknown argument %s with usage', (arg) => {
        writeAlpha();
        writeBaseline({ alpha: 35 });
        const { status, output } = runBudget([arg]);
        expect(status).toBe(1);
        expect(output).toContain(`Unknown argument(s): ${arg}`);
        expect(output).toContain(
          'Usage: node scripts/validate-agent-authoring.js [--update-description-baseline]'
        );
      });

      it('rejects an unknown flag combined with --update-description-baseline without writing', () => {
        writeAlpha();
        writeBaseline({ alpha: 99 });
        const before = readFileSync(baselineFile, 'utf8');
        const { status, output } = runBudget([
          '--update-description-baseline',
          '--bogus',
        ]);
        expect(status).toBe(1);
        expect(output).toContain('Unknown argument(s): --bogus');
        expect(output).toContain(
          'Usage: node scripts/validate-agent-authoring.js [--update-description-baseline]'
        );
        expect(readFileSync(baselineFile, 'utf8')).toBe(before);
      });
    });
  });
});
