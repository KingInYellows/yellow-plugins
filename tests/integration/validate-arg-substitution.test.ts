/**
 * Integration test for `scripts/validate-arg-substitution.js` (CLAUDE-418).
 *
 * Fixture roots hold small plugins; VALIDATE_ARG_SUBSTITUTION_ROOT points the
 * validator at them so the real repo is never touched. One test also runs it
 * against the repo itself.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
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
    ['a here-document', "cat <<'E'\n$ARGUMENTS\nE", 'bash title="x"'],
  ])('rejects %s in a shell block', (_, line, lang) => {
    write(
      'plugins/p/commands/p/raw.md',
      doc(`1. Run:\n\n   ${FENCE}${lang}\n${line}\n   ${FENCE}`)
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('plugins/p/commands/p/raw.md: 1 shell line(s)');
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

  it('accepts $ARGUMENTS outside shell blocks', () => {
    write(
      'plugins/p/skills/s/SKILL.md',
      doc(
        [
          'Read `$ARGUMENTS` yourself.',
          `${FENCE}bash`,
          'echo "$ARGUMENTS_COUNT"',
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

  it('accepts ${N}, awk $(N), $NF, $$, $10 and word-adjacent $1x', () => {
    write(
      'plugins/p/commands/p/ok.md',
      doc(
        [
          `${FENCE}bash`,
          'f() { printf "%s %s\\n" "${1}" "${0}"; }',
          "awk '{ print $(1), $NF }' file",
          'echo "$$" "$10" "$1x" "$1_a"',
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

  it('caps an allowlisted file at its recorded count', () => {
    write('plugins/p/commands/p/legacy.md', doc('"$1" "$2"'));
    write(
      'scripts/arg-substitution-allowlist.json',
      JSON.stringify({ 'plugins/p/commands/p/legacy.md': 2 })
    );
    expect(run(root).status).toBe(0);

    write('plugins/p/commands/p/legacy.md', doc('"$1" "$2" "$3"'));
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('allowlist caps it at 2');
  });

  it('fails when an allowlisted file drops below its count (ratchet)', () => {
    write('plugins/p/commands/p/legacy.md', doc('"$1"'));
    write(
      'scripts/arg-substitution-allowlist.json',
      JSON.stringify({ 'plugins/p/commands/p/legacy.md': 2 })
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('lower the entry to 1');

    write('plugins/p/commands/p/legacy.md', doc('clean'));
    expect(run(root).stderr).toContain('remove the entry');
  });

  it('fails on an allowlist entry for a missing file', () => {
    write(
      'scripts/arg-substitution-allowlist.json',
      JSON.stringify({ 'plugins/p/commands/p/gone.md': 3 })
    );
    const r = run(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('names a missing file');
  });
});
