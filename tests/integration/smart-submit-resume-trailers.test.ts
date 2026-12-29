/**
 * smart-submit replaces the last commit's message, and /flow:work resumes from
 * the `Flow-Work-Step` trailers in it (CLAUDE-511). This runs the shell blocks
 * as shipped in the skill, with a stub `gt`, and reads the result back with the
 * helper that a resumed run uses.
 */

import { execFileSync, spawnSync } from 'child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { delimiter, dirname, join, resolve } from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const RESUME = join(ROOT, 'plugins/yellow-core/lib/flow-work-resume.js');
const PLAN = 'plans/feature.md';
// zsh may be missing locally, but CI must run both.
const SHELLS = ['bash', 'zsh'].filter(
  (s) => process.env['CI'] || spawnSync(s, ['-c', 'exit 0']).status === 0
);
const SKILLS = [
  'plugins/gt-workflow/skills/smart-submit/SKILL.md',
  'plugins/gt-workflow/codex/skills/smart-submit/SKILL.md',
];

let tmp: string;
let repo: string;
let msgFile: string;
let env: NodeJS.ProcessEnv;

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', env });
}

function commit(message: string): void {
  git('commit', '-q', '--allow-empty', '-m', message);
}

// The one shell block of the skill that holds `marker`, with the message path
// filled in the way the skill tells the model to.
function block(skill: string, marker: string): string {
  const text = readFileSync(join(ROOT, skill), 'utf8');
  const found = [...text.matchAll(/```bash\n([\s\S]*?)```/g)]
    .map((m) => m[1] as string)
    .filter((b) => b.includes(marker));
  expect(found, marker).toHaveLength(1);
  return (found[0] as string).replace("'<msgfile>'", `'${msgFile}'`);
}

function run(shell: string, script: string): string {
  // noclobber: the user's shell often sets it.
  const r = spawnSync(shell, ['-c', `set -C\n${script}`], {
    cwd: repo,
    encoding: 'utf8',
    env,
  });
  return `${r.stdout}${r.stderr}`;
}

// A command can change the commit and still exit with a failure.
function runCommit(shell: string, script: string): void {
  execFileSync(shell, ['-c', `set -Ce\n${script}`], { cwd: repo, env });
}

function resumeSteps(): unknown {
  const out = execFileSync(
    process.execPath,
    [RESUME, 'committed-steps', '--plan', PLAN, '--base', 'main'],
    { cwd: repo, encoding: 'utf8', env }
  );
  return JSON.parse(out).steps;
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'smart-submit-trailers-'));
  repo = join(tmp, 'repo');
  msgFile = join(tmp, 'msg.txt');
  const bin = join(tmp, 'bin');
  mkdirSync(join(repo, 'plans'), { recursive: true });
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'gt'),
    `#!/bin/sh
case "$1" in
  trunk) [ -z "$GT_TRUNK_FAILS" ] || exit 1; echo main ;;
  create) git switch -q -c "$2" || exit 1; shift 2; exec git commit -q --allow-empty "$@" ;;
  modify) shift; exec git commit -q --allow-empty --amend "$@" ;;
  commit) [ "$2" = amend ] || exit 9; shift 2; exec git commit -q --amend "$@" ;;
  *) exit 9 ;;
esac
`
  );
  chmodSync(join(bin, 'gt'), 0o755);
  env = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}`,
    HOME: tmp,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.invalid',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.invalid',
  };
  git('init', '-q', '-b', 'main');
  writeFileSync(join(repo, PLAN), '- [ ] one\n- [ ] two\n');
  git('add', '--', PLAN);
  // An earlier run of the same plan that already landed on trunk.
  commit(`feat: old run\n\nFlow-Work-Step: ${PLAN}#9`);
  git('checkout', '-q', '-b', 'feat/x');
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe.each(SHELLS)('gt-amend message choices under %s', (shell) => {
  it.each([
    'plugins/gt-workflow/skills/gt-amend/SKILL.md',
    'plugins/gt-workflow/codex/skills/gt-amend/SKILL.md',
  ])('distinguishes the default from a replacement in %s', (skill) => {
    const trailer = `Flow-Work-Step: ${PLAN}#1`;
    const link = 'Closes TEAM-42';
    const original = `feat: first\n\n${link}\n\n${trailer}`;
    commit(original);
    // An unchanged message alone would also pass if the command did nothing.
    writeFileSync(join(repo, 'change.txt'), 'fix\n');
    git('add', '--', 'change.txt');
    const staged = git('write-tree');
    runCommit(shell, block(skill, 'gt commit amend --no-edit'));
    expect(git('rev-parse', 'HEAD^{tree}')).toBe(staged);
    expect(git('log', '-1', '--format=%B').trim()).toBe(original);
    expect(resumeSteps()).toEqual([1]);

    // Supply a replacement just as an operator would. The command itself
    // cannot restore a trailer left out of the supplied message.
    const replace = block(skill, '<new message>');
    const revised = `feat: revised\n\n${link}`;
    runCommit(shell, replace.replace('<new message>', revised));
    expect(git('log', '-1', '--format=%B').trim()).toBe(revised);
    expect(resumeSteps()).toEqual([]);
    runCommit(
      shell,
      replace.replace('<new message>', revised + '\n\n' + trailer)
    );
    expect(resumeSteps()).toEqual([1]);
  });
});

describe.each(SHELLS)('smart-submit resume trailers under %s', (shell) => {
  describe.each(SKILLS)('%s', (skill) => {
    const carry = (): string => run(shell, block(skill, 'interpret-trailers'));

    it('carries only the amended tip and recovers earlier steps from history', () => {
      commit(`feat: one\n\nFlow-Work-Step: ${PLAN}#1`);
      const first = git('rev-parse', 'HEAD');
      commit(`feat: two\n\nFlow-Work-Step: ${PLAN}#2`);
      writeFileSync(msgFile, 'feat: revised\n\nCloses TEAM-42\n');
      expect(carry()).toContain('resume lines: ok');
      runCommit(shell, block(skill, 'gt modify -m'));
      expect(git('rev-parse', 'HEAD^')).toBe(first);
      expect(git('log', '-1', '--format=%B').trim()).toBe(
        `feat: revised\n\nCloses TEAM-42\n\nFlow-Work-Step: ${PLAN}#2`
      );
      expect(resumeSteps()).toEqual([1, 2]);
    });

    it('creates a branch on the trunk tip with the supplied message', () => {
      git('switch', '-q', 'main');
      const trunk = git('rev-parse', 'main');
      writeFileSync(msgFile, 'feat: first change\n');
      const name = '<GW_BRANCH_PREFIX><branch-name>';
      runCommit(shell, block(skill, name).replace(name, 'feat/new'));
      expect(git('branch', '--show-current').trim()).toBe('feat/new');
      expect(git('rev-parse', 'HEAD^')).toBe(trunk);
      expect(git('log', '-1', '--format=%B').trim()).toBe('feat: first change');
      expect(resumeSteps()).toEqual([]);
    });

    it.each(['gt modify -m', 'gt commit amend -m'])(
      'keeps every step through `%s`, after the Linear line',
      (command) => {
        commit(
          `feat: work\n\nPart of CLAUDE-1\n\nFlow-Work-Step: ${PLAN}#1\nFlow-Work-Step: ${PLAN}#2`
        );
        writeFileSync(join(repo, 'change.txt'), 'fix\n');
        git('add', '--', 'change.txt');
        // CRLF, as the Write tool can emit on WSL2.
        writeFileSync(
          msgFile,
          'feat: final\r\n\r\n- body\r\n\r\n## New concepts\r\n\r\nA term.\r\n\r\n---\r\n\r\nPart of CLAUDE-1\r\n'
        );
        expect(carry()).toContain('resume lines: ok');
        runCommit(shell, block(skill, command));
        expect(git('log', '-1', '--format=%B').trim()).toBe(
          `feat: final\n\n- body\n\n## New concepts\n\nA term.\n\n---\n\nPart of CLAUDE-1\n\nFlow-Work-Step: ${PLAN}#1\nFlow-Work-Step: ${PLAN}#2`
        );
        expect(resumeSteps()).toEqual([1, 2]);
      }
    );

    it('joins other trailers and never repeats a line', () => {
      commit(`feat: work\n\nFlow-Work-Step: ${PLAN}#1`);
      writeFileSync(
        msgFile,
        'feat: final\n\nCloses CLAUDE-1\n\nCo-Authored-By: A <a@example.invalid>\n'
      );
      expect(carry()).toContain('resume lines: ok');
      expect(carry()).toContain('resume lines: ok');
      expect(readFileSync(msgFile, 'utf8')).toBe(
        `feat: final\n\nCloses CLAUDE-1\n\nCo-Authored-By: A <a@example.invalid>\nFlow-Work-Step: ${PLAN}#1\n`
      );
    });

    it('keeps the line readable when the message has no final newline', () => {
      commit(`feat: work\n\nFlow-Work-Step: ${PLAN}#1`);
      writeFileSync(msgFile, 'feat: final\n\nPart of CLAUDE-1');
      expect(carry()).toContain('resume lines: ok');
      runCommit(shell, block(skill, 'gt modify -m'));
      expect(resumeSteps()).toEqual([1]);
    });

    it('ignores the signature output Git prints with log.showSignature', () => {
      const gpg = join(tmp, 'bin', 'gpg'); // first on PATH
      writeFileSync(
        gpg,
        `#!/bin/sh
case "$*" in
  *--verify*) echo 'gpg: Good signature from "T"' >&2; echo '[GNUPG:] GOODSIG 1 T' ;;
  *) cat >/dev/null; echo '[GNUPG:] SIG_CREATED ' >&2
     printf -- '-----BEGIN PGP SIGNATURE-----\\n\\nx\\n-----END PGP SIGNATURE-----\\n' ;;
esac
`
      );
      chmodSync(gpg, 0o755);
      git('config', 'log.showSignature', 'true');
      const message = `feat: work\n\nFlow-Work-Step: ${PLAN}#1`;
      git('commit', '-q', '-S', '--allow-empty', '-m', message);
      expect(git('log', '-1', '--format=%s')).toContain('Good signature');
      writeFileSync(msgFile, 'feat: final\n');
      expect(carry()).toContain('resume lines: ok');
      expect(readFileSync(msgFile, 'utf8')).toBe(
        `feat: final\n\nFlow-Work-Step: ${PLAN}#1\n`
      );
      expect(resumeSteps()).toEqual([1]);
    });

    it('copies parsed trailers, not lookalikes in the message body', () => {
      commit(
        `feat: work\n\nFlow-Work-Step: ${PLAN}#2 is an example, and\nthis is prose.\n\nFlow-Work-Step: ${PLAN}#1`
      );
      writeFileSync(msgFile, 'feat: final\n');
      expect(carry()).toContain('resume lines: ok');
      expect(readFileSync(msgFile, 'utf8')).toBe(
        `feat: final\n\nFlow-Work-Step: ${PLAN}#1\n`
      );
    });

    it('adds the lines even when Git is configured to skip missing trailers', () => {
      git('config', 'trailer.ifMissing', 'doNothing');
      commit(`feat: work\n\nFlow-Work-Step: ${PLAN}#1`);
      writeFileSync(msgFile, 'feat: final\n');
      expect(carry()).toContain('resume lines: ok');
      expect(readFileSync(msgFile, 'utf8')).toBe(
        `feat: final\n\nFlow-Work-Step: ${PLAN}#1\n`
      );
    });

    it('mints the message path inside a private directory', () => {
      const path = run(shell, block(skill, 'smart-submit-msg-')).trim();
      const dir = dirname(path);
      try {
        expect(statSync(dir).mode & 0o777).toBe(0o700);
        expect(existsSync(path)).toBe(false);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it('adds nothing from a commit that is already on trunk', () => {
      expect(git('rev-parse', 'HEAD')).toBe(git('rev-parse', 'main'));
      expect(
        git('log', '-1', '--format=%(trailers:key=Flow-Work-Step)').trim()
      ).toBe(`Flow-Work-Step: ${PLAN}#9`);
      writeFileSync(msgFile, 'feat: final\n');
      expect(carry()).toContain('resume lines: ok');
      expect(readFileSync(msgFile, 'utf8')).toBe('feat: final\n');
    });

    it('reports failure when the trunk is unknown', () => {
      commit(`feat: work\n\nFlow-Work-Step: ${PLAN}#1`);
      writeFileSync(msgFile, 'feat: final\n');
      env['GT_TRUNK_FAILS'] = '1';
      expect(carry()).toContain('resume lines: FAILED');
    });
  });
});
