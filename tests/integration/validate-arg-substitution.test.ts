/**
 * Integration test for `scripts/validate-arg-substitution.js` (CLAUDE-418).
 *
 * Fixture roots hold small plugins; VALIDATE_ARG_SUBSTITUTION_ROOT points the
 * validator at them so the real repo is never touched. One test also runs it
 * against the repo itself.
 */

import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const REPO_ROOT = resolve(__dirname, '..', '..');
const VALIDATOR = join(REPO_ROOT, 'scripts', 'validate-arg-substitution.js');

interface Run {
  status: number;
  stdout: string;
  stderr: string;
}

function run(root?: string): Run {
  const env = { ...process.env };
  if (root) env.VALIDATE_ARG_SUBSTITUTION_ROOT = root;
  else delete env.VALIDATE_ARG_SUBSTITUTION_ROOT;
  try {
    const stdout = execFileSync('node', [VALIDATOR], {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    const e = err as { status: number; stdout?: string; stderr?: string };
    return { status: e.status, stdout: e.stdout ?? '', stderr: e.stderr ?? '' };
  }
}

const FENCE = '```';

function doc(body: string): string {
  return `---\ndescription: fixture with $1 in frontmatter\n---\n\n${body}\n`;
}

describe('validate-arg-substitution', () => {
  let root: string;

  function write(rel: string, text: string): void {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'arg-subst-'));
    mkdirSync(join(root, 'scripts'), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('passes the repository as committed', () => {
    const r = run();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it.each([
    ['a quoted value', 'X="$ARGUMENTS"', 'bash'],
    ['a comment', '# never put $ARGUMENTS here', 'sh'],
    ['an indexed value', 'echo $ARGUMENTS[0]', 'zsh'],
    ['a braced value, which is never replaced', 'X="${ARGUMENTS:-}"', 'shell'],
    ['a longer name', 'echo "$ARGUMENTS_COUNT"', 'bash'],
    ['a value in an untagged fence', 'gh pr view $ARGUMENTS', ''],
    ['a console session', '$ gh pr view $ARGUMENTS', 'console'],
    ['a shellscript fence', 'x $ARGUMENTS', 'shellscript'],
    ['a ksh fence', 'x $ARGUMENTS', 'ksh'],
    ['a dash fence', 'x $ARGUMENTS', 'dash'],
    ['another language that runs', 'x = "$ARGUMENTS"', 'python'],
    ['a here-document', "cat <<'E'\n$ARGUMENTS\nE", 'bash title="x"'],
  ])('rejects %s in a shell block', (_, line, lang) => {
    write(
      'plugins/p/commands/p/raw.md',
      doc(`1. Run:\n\n   ${FENCE}${lang}\n${line}\n   ${FENCE}`)
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('plugins/p/commands/p/raw.md: 1 line(s) with');
  });

  it('rejects a raw argument in a tilde fence', () => {
    write('plugins/p/commands/p/t.md', doc('~~~bash\nX="$ARGUMENTS"\n~~~'));
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('plugins/p/commands/p/t.md:6 X=');
  });

  it('reports a file that breaks both rules under both', () => {
    write(
      'plugins/p/commands/p/both.md',
      doc(`${FENCE}bash\nX="$ARGUMENTS" Y="$1"\n${FENCE}`)
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('both.md: 1 line(s) with the raw argument');
    expect(r.stderr).toContain('both.md: 1 bare positional');
    expect(r.stderr).toContain('pastes $ARGUMENTS');
    expect(r.stderr).toContain('replaces bare $0-$9');
  });

  it('rejects a shell block after an unclosed fence in a block quote', () => {
    write(
      'plugins/p/commands/p/quoted.md',
      doc(`> ${FENCE}text\n> example\n\n${FENCE}bash\nX="$ARGUMENTS"\n${FENCE}`)
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('plugins/p/commands/p/quoted.md:9 X=');
  });

  it.each(['- ', '1. ', '  * ', '> - ', '- 2) '])(
    'rejects a raw argument in a fence that opens after "%s"',
    (marker) => {
      const rest = marker.startsWith('>') ? '>   ' : '  ';
      write(
        'plugins/p/commands/p/f.md',
        doc(`${marker}${FENCE}bash\n${rest}run $ARGUMENTS\n${rest}${FENCE}`)
      );
      const r = run(root);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('plugins/p/commands/p/f.md:6 run $ARGUMENTS');
    }
  );

  it('still sees the end of a quoted list fence', () => {
    write(
      'plugins/p/commands/p/f.md',
      doc(
        `> - ${FENCE}text\n>   a\n>   ${FENCE}\n\n${FENCE}bash\nrun $ARGUMENTS\n${FENCE}`
      )
    );
    expect(run(root).status).toBe(1);
  });

  it('accepts $ARGUMENTS outside shell blocks', () => {
    write(
      'plugins/p/skills/s/SKILL.md',
      doc(
        [
          'Read `$ARGUMENTS` yourself.',
          `${FENCE}bash`,
          'echo "${ARGUMENTS_COUNT}"',
          FENCE,
          '#$ARGUMENTS',
          `${FENCE}text`,
          '$ARGUMENTS',
          FENCE,
        ].join('\n')
      )
    );
    const r = run(root);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it('accepts ${N}, awk $(N), $NF, $$, $10, $20.00 and word-adjacent $1x', () => {
    write(
      'plugins/p/commands/p/ok.md',
      doc(
        [
          `${FENCE}bash`,
          'f() { printf "%s %s\\n" "${1}" "${0}"; }',
          "awk '{ print $(1), $NF }' file",
          'echo "$$" "$10" "$1x" "$1_a"',
          '# costs $20.00',
          FENCE,
        ].join('\n')
      )
    );
    const r = run(root);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it('flags bare $N in a command fence, with file and line', () => {
    write(
      'plugins/p/commands/p/bad.md',
      doc([`${FENCE}bash`, 'f() { printf "%s" "$1"; }', FENCE].join('\n'))
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('plugins/p/commands/p/bad.md:6:');
    expect(r.stderr).toContain('${1}');
  });

  it('flags awk fields, prose, $1. and backslash-escaped \\$1 in a SKILL.md', () => {
    write(
      'plugins/p/skills/s/SKILL.md',
      doc(
        [
          "awk '{ print $2 }'",
          'Costs $0 a month.',
          'path is $1.txt',
          'escaped \\$3',
        ].join('\n')
      )
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('4 bare positional reference(s)');
  });

  it('ignores frontmatter and Read-loaded references', () => {
    write('plugins/p/commands/p/clean.md', doc('No positionals here.'));
    write('plugins/p/skills/s/references/step.md', 'printf "%s" "$1"\n');
    write('plugins/p/skills/s/SKILL.md', doc('Read references/step.md.'));
    const r = run(root);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it('flags $$1, where Claude Code still replaces the $1', () => {
    write('plugins/p/commands/p/pid.md', doc('echo "$$1"'));
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('pid.md:5:8 $1');
  });

  it.each([
    ['CRLF line endings', '---\r\ndescription: $1\r\n---\r\nok\r\n'],
    [
      'spaces after the closing line',
      '---\ndescription: $1\n---  \nok\n\n---\n',
    ],
  ])('skips frontmatter with %s', (_, text) => {
    write('plugins/p/commands/p/f.md', text);
    expect(run(root).stderr).toBe('');
    write('plugins/p/commands/p/f.md', text.replace('ok', 'bad $2'));
    expect(run(root).stderr).toContain('f.md:4:5 $2');
  });

  it('reads a file with unclosed frontmatter from the top, as Claude Code does', () => {
    write('plugins/p/commands/p/f.md', '---\ndescription: $1\n\nbody $2\n');
    expect(run(root).stderr).toContain('2 bare positional reference(s)');
  });

  it.each([
    ['a string', './extra'],
    ['an array', ['./other', './extra/']],
  ])('reads command and skill roots a manifest names as %s', (_, value) => {
    write(
      'plugins/p/.claude-plugin/plugin.json',
      JSON.stringify({ name: 'p', commands: value, skills: value })
    );
    write('plugins/p/extra/cmd.md', doc('command $1'));
    write('plugins/p/extra/s/SKILL.md', doc('skill $1'));
    write('plugins/p/skills/d/SKILL.md', doc('default $1'));
    const r = run(root);
    expect(r.status).toBe(1);
    for (const file of [
      'extra/cmd.md',
      'extra/s/SKILL.md',
      'skills/d/SKILL.md',
    ])
      expect(r.stderr).toContain(`plugins/p/${file}: 1 bare`);
  });

  // The local schema refuses a single command file. The check reads one anyway,
  // because it can run without the schema check.
  it('reads a skill folder and a command file a manifest names directly', () => {
    write(
      'plugins/p/.claude-plugin/plugin.json',
      JSON.stringify({ name: 'p', commands: ['./one.md'], skills: ['./solo'] })
    );
    write('plugins/p/one.md', doc('command $1'));
    write('plugins/p/solo/SKILL.md', doc('skill $1'));
    const r = run(root);
    expect(r.stderr).toContain('plugins/p/one.md: 1 bare');
    expect(r.stderr).toContain('plugins/p/solo/SKILL.md: 1 bare');
  });

  it('walks a declared command folder whose name ends in .md', () => {
    write(
      'plugins/p/.claude-plugin/plugin.json',
      JSON.stringify({ name: 'p', commands: './extra.md/' })
    );
    write('plugins/p/extra.md/cmd.md', doc('command $1'));
    expect(run(root).stderr).toContain('plugins/p/extra.md/cmd.md: 1 bare');
  });

  it.each(['commands', 'skills'])(
    'refuses a declared %s path outside the plugin, without printing it',
    (key) => {
      write(
        'plugins/p/.claude-plugin/plugin.json',
        JSON.stringify({ name: 'p', [key]: '../../outside' })
      );
      write('outside/cmd.md', doc('private $1'));
      write('outside/SKILL.md', doc('private $1'));
      const r = run(root);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('leads out of its plugin');
      expect(r.stderr).not.toContain('private');
    }
  );

  it.each([
    ['commands', 'plugins/p/commands', 'outside'],
    ['a skill file', 'plugins/p/skills/s/SKILL.md', 'outside/SKILL.md'],
  ])('refuses a link out of the plugin at %s', (_, link, target) => {
    write('outside/cmd.md', doc('private $1'));
    write('outside/SKILL.md', doc('private $1'));
    mkdirSync(dirname(join(root, link)), { recursive: true });
    symlinkSync(join(root, target), join(root, link));
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('leads out of its plugin');
    expect(r.stderr).not.toContain('private');
  });
});
